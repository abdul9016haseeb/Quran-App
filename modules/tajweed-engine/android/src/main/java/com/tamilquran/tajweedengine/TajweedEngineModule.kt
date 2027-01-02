package com.tamilquran.tajweedengine

import ai.quranlab.tajweedformer.TajweedBackend
import ai.quranlab.tajweedformer.TajweedChunk
import ai.quranlab.tajweedformer.TajweedClient
import ai.quranlab.tajweedformer.TajweedError
import ai.quranlab.tajweedformer.TajweedEvent
import ai.quranlab.tajweedformer.TajweedHeads
import ai.quranlab.tajweedformer.TajweedModel
import ai.quranlab.tajweedformer.TajweedReference
import ai.quranlab.tajweedformer.TajweedSession
import ai.quranlab.tajweedformer.TajweedSessionOptions
import ai.quranlab.tajweedformer.TajweedToken
import android.Manifest
import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.Environment
import android.os.Process
import android.os.SystemClock
import android.provider.MediaStore
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

private enum class EngineLifecycleState(val wireName: String) {
  NOT_INITIALIZED("notInitialized"),
  INITIALIZING("initializing"),
  DOWNLOADING("downloading"),
  READY("ready"),
  ERROR("error"),
}

private class EngineOperationException(
  val errorMap: Map<String, Any?>,
  cause: Throwable? = null,
  val emitError: Boolean = true,
) : Exception(errorMap["message"] as? String ?: "engine_error", cause)

private fun isSdkCancellationError(err: Throwable): Boolean =
  err is TajweedError && err.code == "cancelled"

private fun buildNotFinishedSnapshotReport(reason: String): Map<String, Any?> = mapOf(
  "retained" to false,
  "reason" to reason,
  "bytes" to 0L,
  "copyDurationMs" to 0L,
  "frameCount" to 0,
  "heads" to emptyList<Map<String, Any?>>(),
  "missingHeads" to emptyList<String>(),
)

private const val MANAGED_MIC_SAMPLE_RATE = 16_000
private const val MANAGED_MIC_RING_SECONDS = 30
private const val MANAGED_MIC_FRAME_SAMPLES = 1_600 // 100 ms @ 16 kHz

/**
 * Owns a single continuous `AudioRecord` + [PcmRingBuffer] across seamless per-ayah
 * `TajweedSession` rotations so `TajweedFormer 4.1.2` starts each ayah with a clean
 * encoder state without stopping the microphone or losing a millisecond of audio.
 */
private class ManagedMicState {
  val ringBuffer = PcmRingBuffer(MANAGED_MIC_SAMPLE_RATE * MANAGED_MIC_RING_SECONDS)
  val recording = AtomicBoolean(false)
  val rotating = AtomicBoolean(false)

  @Volatile var active: Boolean = false
  @Volatile var takeToken: Long = 0L
  @Volatile var segmentIndex: Int = 0
  @Volatile var segmentStartSample: Long = 0L
  @Volatile var readCursorSample: Long = 0L
  @Volatile var sessionOptions: TajweedSessionOptions? = null
  @Volatile var audioRecord: AudioRecord? = null
  @Volatile var recordThread: Thread? = null
  @Volatile var pushJob: Job? = null
  @Volatile var chunksJob: Job? = null
  @Volatile var eventsJob: Job? = null
}

private object TajweedProcessRuntime {
  val processSessionId: String = UUID.randomUUID().toString()
  val engineMutex = Mutex()
  val sessionCounter = AtomicLong(0L)
  val coordinator = TakeLifecycleCoordinator<TajweedSession, TajweedHeads, TajweedBackend>(
    sessionMutex = Mutex(),
    notFinishedSnapshotReport = ::buildNotFinishedSnapshotReport,
    isCancellationError = ::isSdkCancellationError,
  )
  val managedMic = ManagedMicState()

  val sessionMutex: Mutex
    get() = coordinator.sessionMutex

  @Volatile var client: TajweedClient? = null
  @Volatile var model: TajweedModel? = null
  @Volatile var state: EngineLifecycleState = EngineLifecycleState.NOT_INITIALIZED
  @Volatile var lastError: Map<String, Any?>? = null
  @Volatile var referenceFetchInProgress: Boolean = false
}

private val NATURAL_CAPTURE_REASONS = setOf(
  TajweedEvent.Ended.Reason.SOURCE_END,
  TajweedEvent.Ended.Reason.SILENCE,
  TajweedEvent.Ended.Reason.LIMIT,
)

class TajweedEngineModule : Module() {
  private val moduleScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
  private val compassActiveRequested = AtomicBoolean(false)
  @Volatile private var compassHeadingSensor: CompassHeadingSensor? = null

  private val appContextSafe: Context
    get() = appContext.reactContext?.applicationContext
      ?: throw IllegalStateException("React application context is unavailable")

  override fun definition() = ModuleDefinition {
    Name("TajweedEngine")

    Events(
      "onEngineState",
      "onRecognitionChunk",
      "onTakeCompleted",
      "onEngineError",
      "onCompassHeading",
    )

    AsyncFunction("prepareModelAsync") { options: Map<String, Any?>?, promise: Promise ->
      moduleScope.launch {
        try {
          val status = prepareModelInternal(options)
          promise.resolve(status)
        } catch (err: Throwable) {
          handleOperationFailure(
            promise = promise,
            err = err,
            fallbackCode = "prepare_failed",
            updateEngineStateToError = true,
          )
        }
      }
    }

    AsyncFunction("getStatusAsync") { promise: Promise ->
      moduleScope.launch {
        promise.resolve(buildStatusMap())
      }
    }

    AsyncFunction("startCompassHeadingAsync") { promise: Promise ->
      try {
        promise.resolve(startCompassHeadingInternal())
      } catch (err: Throwable) {
        compassActiveRequested.set(false)
        promise.resolve(
          mapOf(
            "started" to false,
            "sensor" to null,
            "reason" to (err.message ?: "compass_start_failed"),
          ),
        )
      }
    }

    AsyncFunction("stopCompassHeadingAsync") { promise: Promise ->
      try {
        stopCompassHeadingInternal()
      } catch (_: Throwable) {
      }
      promise.resolve(null)
    }

    AsyncFunction("diagnoseAsync") { promise: Promise ->
      moduleScope.launch {
        try {
          val client = TajweedProcessRuntime.client ?: TajweedClient.current
          if (client == null) {
            promise.resolve(
              mapOf(
                "initialized" to false,
                "keyConfigured" to hasConfiguredKey(),
                "state" to TajweedProcessRuntime.state.wireName,
              ),
            )
            return@launch
          }
          val diagnosis = client.diagnose()
          val map = HashMap<String, Any?>(diagnosis.toMap())
          map["initialized"] = true
          map["keyConfigured"] = hasConfiguredKey()
          map["state"] = TajweedProcessRuntime.state.wireName
          promise.resolve(map)
        } catch (err: Throwable) {
          promise.reject("diagnose_failed", err.message ?: "Diagnosis failed", err)
        }
      }
    }

    /**
     * M0 diagnostics: the reference data's availability, read-only. It never downloads the pack; a build whose pack is
     * not on the device reports `isDownloaded = false` and `names` stays empty. Reading `names()` opens the pack (a few
     * megabytes) and runs off the main thread here.
     */
    AsyncFunction("getReferenceInfoAsync") { promise: Promise ->
      moduleScope.launch {
        val model = TajweedProcessRuntime.model
        if (model == null) {
          promise.resolve(referenceInfoNotReady("model_not_ready", null))
          return@launch
        }
        val reference = model.reference
        if (reference == null) {
          promise.resolve(referenceInfoNotReady("build_has_no_reference", model.calibration?.tokensSha256))
          return@launch
        }
        var readError: String? = null
        val downloaded = try {
          reference.isDownloaded
        } catch (err: Throwable) {
          readError = err.message ?: err.javaClass.simpleName
          false
        }
        val names = if (downloaded) {
          try {
            reference.names()
          } catch (err: Throwable) {
            readError = err.message ?: err.javaClass.simpleName
            emptyList()
          }
        } else {
          emptyList()
        }
        promise.resolve(
          mapOf(
            "available" to true,
            "reason" to null,
            "isDownloaded" to downloaded,
            "names" to names,
            "tokensSha256" to model.calibration?.tokensSha256,
            "readError" to readError,
          ),
        )
      }
    }

    /**
     * M1.1b: explicit, user-triggered reference-pack acquisition. Never called automatically by prepare, startup or
     * harness mounting. The SDK verifies the pack's SHA-256 against its signed configuration and caches it on-device;
     * only one fetch runs at a time and no fetch is allowed while a microphone session is active.
     */
    AsyncFunction("fetchReferencePackAsync") { promise: Promise ->
      moduleScope.launch {
        try {
          val result = fetchReferencePackInternal()
          emitEngineState()
          promise.resolve(result)
        } catch (err: CancellationException) {
          TajweedProcessRuntime.referenceFetchInProgress = false
          promise.reject("reference_fetch_cancelled", "Reference pack fetch cancelled.", err)
        } catch (err: Throwable) {
          handleOperationFailure(
            promise = promise,
            err = err,
            fallbackCode = "reference_fetch_failed",
            updateEngineStateToError = false,
          )
          emitEngineState()
        }
      }
    }

    /**
     * M0 diagnostics: the shape of one ayah's reference record. Counts by default; `includeUnits` adds the expected
     * unit ids and each word's units for development verification. It reads a pack that is already stored and never
     * fetches one.
     */
    AsyncFunction("inspectReferenceAyahAsync") { options: Map<String, Any?>?, promise: Promise ->
      moduleScope.launch {
        val surah = (options?.get("surah") as? Number)?.toInt()
        val ayah = (options?.get("ayah") as? Number)?.toInt()
        if (surah == null || ayah == null) {
          promise.reject("invalid_arguments", "surah and ayah are required", null)
          return@launch
        }
        if (surah !in 1..114) {
          promise.reject("invalid_arguments", "surah must be between 1 and 114 (got $surah)", null)
          return@launch
        }
        if (ayah < 1) {
          promise.reject("invalid_arguments", "ayah must be at least 1 (got $ayah)", null)
          return@launch
        }
        val includeUnits = options?.get("includeUnits") == true
        val model = TajweedProcessRuntime.model
        if (model == null) {
          promise.reject("model_not_ready", "Prepare the model first.", null)
          return@launch
        }
        val reference = model.reference
        if (reference == null) {
          promise.reject("reference_unavailable", "This model build carries no reference data.", null)
          return@launch
        }
        if (!reference.isDownloaded) {
          promise.reject("reference_missing", "The reference pack is not on this device.", null)
          return@launch
        }
        try {
          // The SDK validates surah/ayah bounds (`Quran.check`) before reading, so an out-of-range ayah is a
          // TajweedError with the SDK's own ayah table, not a guessed count.
          val units = reference.units(surah, ayah)
          val words = reference.words(surah, ayah)
          val crossAyah = reference.crossAyah(surah, ayah)
          val result = HashMap<String, Any?>()
          result["surah"] = surah
          result["ayah"] = ayah
          result["unitCount"] = units.size
          result["wordCount"] = words.size
          if (includeUnits) {
            result["units"] = units.toList()
          }
          result["words"] = words.map { word ->
            val wordMap = HashMap<String, Any?>()
            wordMap["index"] = word.index
            wordMap["offset"] = word.offset
            wordMap["unitCount"] = word.units.size
            wordMap["stoppableAfter"] = word.stoppableAfter
            wordMap["flagCount"] = word.flags.size
            wordMap["maddCount"] = word.madd.size
            wordMap["formCount"] = word.forms.size
            if (includeUnits) {
              wordMap["units"] = word.units.toList()
            }
            wordMap
          }
          result["crossAyahPreviousForms"] = crossAyah.previous.size
          result["crossAyahNextForms"] = crossAyah.next.size
          promise.resolve(result)
        } catch (err: TajweedError) {
          val mapped = mapTajweedError(err)
          promise.reject(
            (mapped["code"] as? String) ?: "reference_read_failed",
            (mapped["message"] as? String) ?: "Reference read failed",
            err,
          )
        } catch (err: Throwable) {
          promise.reject("reference_read_failed", err.message ?: "Reference read failed", err)
        }
      }
    }

    /** M0 diagnostics: what the last take kept, in bytes and frames. Null before the first finished take. */
    AsyncFunction("getTakeSnapshotInfoAsync") { promise: Promise ->
      promise.resolve(TakeSnapshotStore.peek()?.toWireMap())
    }

    /** Frees the retained take snapshot (explicit cleanup). A mismatched [takeId] is a no-op. */
    AsyncFunction("releaseTakeSnapshotAsync") { options: Map<String, Any?>?, promise: Promise ->
      val takeId = (options?.get("takeId") as? Number)?.toLong()
      promise.resolve(mapOf("released" to TakeSnapshotStore.release(takeId)))
    }

    /**
     * M1.2b: Runs pure-Kotlin CTC/Viterbi alignment of the retained `timing_log_probs` snapshot against
     * the cached reference for `(surah, ayah)`. Never emits `onEngineError` for validation or impossible paths.
     */
    AsyncFunction("alignTakeSnapshotAsync") { options: Map<String, Any?>?, promise: Promise ->
      moduleScope.launch {
        try {
          val result = alignTakeSnapshotInternal(options)
          promise.resolve(result)
        } catch (err: EngineOperationException) {
          val code = (err.errorMap["code"] as? String) ?: "alignment_failed"
          val message = (err.errorMap["message"] as? String) ?: code
          promise.reject(code, message, err)
        } catch (err: TajweedError) {
          val mapped = mapTajweedError(err)
          val code = (mapped["code"] as? String) ?: "alignment_failed"
          val message = (mapped["message"] as? String) ?: "Reference alignment failed"
          promise.reject(code, message, err)
        } catch (err: Throwable) {
          promise.reject("alignment_failed", err.message ?: "Take alignment failed", err)
        }
      }
    }

    /**
     * M1.3a Stage 2: Evaluates fixed candidate banks against retained `timing_log_probs` via
     * [WholeTakeDetectionAnalyzer] and optionally appends compact JSONL to app-private storage.
     * Bank-search substitution and wrong-ayah candidates are derived from authoritative SDK
     * reference neighbors by default; explicit options remain available for selected/oracle controls.
     */
    AsyncFunction("analyzeWholeTakeAsync") { options: Map<String, Any?>?, promise: Promise ->
      moduleScope.launch {
        try {
          val result = analyzeWholeTakeInternal(options)
          promise.resolve(result)
        } catch (err: CancellationException) {
          throw err
        } catch (err: EngineOperationException) {
          val code = (err.errorMap["code"] as? String) ?: "analysis_failed"
          val message = (err.errorMap["message"] as? String) ?: code
          promise.reject(code, message, err)
        } catch (err: TajweedError) {
          val mapped = mapTajweedError(err)
          val code = (mapped["code"] as? String) ?: "analysis_failed"
          val message = (mapped["message"] as? String) ?: "Whole-take analysis failed"
          promise.reject(code, message, err)
        } catch (err: Throwable) {
          promise.reject("analysis_failed", err.message ?: "Whole-take analysis failed", err)
        }
      }
    }

    AsyncFunction("exportWholeTakeResultsAsync") { promise: Promise ->
      moduleScope.launch {
        try {
          val exported = experimentStore().exportAll()
          promise.resolve(
            mapOf(
              "path" to exported.path,
              "lineCount" to exported.lineCount,
              "bytes" to exported.bytes,
              "sha256" to exported.sha256,
              "content" to exported.content,
            ),
          )
        } catch (err: CancellationException) {
          throw err
        } catch (err: Throwable) {
          promise.reject("export_failed", err.message ?: "Failed to export experiment results", err)
        }
      }
    }

    AsyncFunction("shareWholeTakeResultsAsync") { promise: Promise ->
      moduleScope.launch {
        try {
          val snapshot = experimentStore().inspectFile()
          if (!snapshot.exists || snapshot.bytes <= 0L) {
            promise.reject(
              "export_empty",
              "No experiment JSONL records exist to share yet.",
              null,
            )
            return@launch
          }
          val context = appContextSafe
          val authority = "${context.packageName}.tajweed_experiments.fileprovider"
          val uri = FileProvider.getUriForFile(context, authority, snapshot.file)
          val sendIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, snapshot.file.name)
            clipData = ClipData.newUri(context.contentResolver, snapshot.file.name, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
          }
          val chooser = Intent.createChooser(sendIntent, "Share experiment JSONL").apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
          }
          val activity = appContext.currentActivity
          if (activity != null) {
            activity.runOnUiThread {
              try {
                activity.startActivity(Intent.createChooser(sendIntent, "Share experiment JSONL"))
                promise.resolve(
                  mapOf(
                    "shared" to true,
                    "fileName" to snapshot.file.name,
                    "uri" to uri.toString(),
                    "lineCount" to snapshot.lineCount,
                    "bytes" to snapshot.bytes,
                    "sha256" to snapshot.sha256,
                    "path" to snapshot.path,
                  ),
                )
              } catch (err: Throwable) {
                promise.reject("share_failed", err.message ?: "Failed to open share sheet", err)
              }
            }
          } else {
            context.startActivity(chooser)
            promise.resolve(
              mapOf(
                "shared" to true,
                "fileName" to snapshot.file.name,
                "uri" to uri.toString(),
                "lineCount" to snapshot.lineCount,
                "bytes" to snapshot.bytes,
                "sha256" to snapshot.sha256,
                "path" to snapshot.path,
              ),
            )
          }
        } catch (err: CancellationException) {
          throw err
        } catch (err: Throwable) {
          promise.reject("share_failed", err.message ?: "Failed to share experiment results", err)
        }
      }
    }

    AsyncFunction("saveWholeTakeResultsToDownloadsAsync") { promise: Promise ->
      moduleScope.launch {
        try {
          if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            promise.reject(
              "save_unsupported",
              "Saving directly to Downloads without storage permission requires Android 10 (API 29) or newer.",
              null,
            )
            return@launch
          }
          val snapshot = experimentStore().inspectFile()
          if (!snapshot.exists || snapshot.bytes <= 0L) {
            promise.reject(
              "export_empty",
              "No experiment JSONL records exist to save yet.",
              null,
            )
            return@launch
          }
          val rawBytes = snapshot.file.readBytes()
          val actualSha = WholeTakeExperimentStore.sha256Hex(rawBytes)
          val formatter = SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
          }
          val exportFileName = WholeTakeExperimentStore.buildExportFileName(
            timestampUtc = formatter.format(Date()),
            sha256 = actualSha,
          )
          val relativeDir = "${Environment.DIRECTORY_DOWNLOADS}/TamilQuranExperiments"
          val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, exportFileName)
            put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream")
            put(MediaStore.Downloads.RELATIVE_PATH, relativeDir)
            put(MediaStore.Downloads.IS_PENDING, 1)
          }
          val resolver = appContextSafe.contentResolver
          val collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
          val itemUri = resolver.insert(collection, values)
            ?: throw IllegalStateException("MediaStore failed to allocate a Downloads entry.")
          try {
            resolver.openOutputStream(itemUri, "w")?.use { output ->
              output.write(rawBytes)
              output.flush()
            } ?: throw IllegalStateException("MediaStore returned a null output stream.")
            val finalized = ContentValues().apply {
              put(MediaStore.Downloads.IS_PENDING, 0)
            }
            resolver.update(itemUri, finalized, null, null)
          } catch (err: Throwable) {
            resolver.delete(itemUri, null, null)
            throw err
          }
          promise.resolve(
            mapOf(
              "saved" to true,
              "fileName" to exportFileName,
              "relativePath" to "$relativeDir/$exportFileName",
              "uri" to itemUri.toString(),
              "lineCount" to snapshot.lineCount,
              "bytes" to rawBytes.size.toLong(),
              "sha256" to actualSha,
              "sourcePath" to snapshot.path,
            ),
          )
        } catch (err: CancellationException) {
          throw err
        } catch (err: Throwable) {
          promise.reject("save_failed", err.message ?: "Failed to save experiment results to Downloads", err)
        }
      }
    }

    AsyncFunction("saveSurahSessionLogAsync") { options: Map<String, Any?>?, promise: Promise ->
      moduleScope.launch {
        try {
          if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            promise.reject(
              "save_unsupported",
              "Saving directly to Downloads without storage permission requires Android 10 (API 29) or newer.",
              null,
            )
            return@launch
          }
          val rawLines = (options?.get("lines") as? List<*>)
            ?.mapNotNull { it as? String }
            ?.filter { it.isNotBlank() }
            ?: emptyList()
          if (rawLines.isEmpty()) {
            promise.reject("export_empty", "No surah session records exist to save yet.", null)
            return@launch
          }
          val payload = rawLines.joinToString(separator = "\n", postfix = "\n")
          val rawBytes = payload.toByteArray(Charsets.UTF_8)
          val actualSha = WholeTakeExperimentStore.sha256Hex(rawBytes)
          val formatter = SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
          }
          val shortSha = actualSha.take(8)
          val exportFileName = "surah_session_${formatter.format(Date())}_${shortSha}.jsonl"
          val relativeDir = "${Environment.DIRECTORY_DOWNLOADS}/TamilQuranExperiments"
          val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, exportFileName)
            put(MediaStore.Downloads.MIME_TYPE, "application/octet-stream")
            put(MediaStore.Downloads.RELATIVE_PATH, relativeDir)
            put(MediaStore.Downloads.IS_PENDING, 1)
          }
          val resolver = appContextSafe.contentResolver
          val collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
          val itemUri = resolver.insert(collection, values)
            ?: throw IllegalStateException("MediaStore failed to allocate a Downloads entry.")
          try {
            resolver.openOutputStream(itemUri, "w")?.use { output ->
              output.write(rawBytes)
              output.flush()
            } ?: throw IllegalStateException("MediaStore returned a null output stream.")
            val finalized = ContentValues().apply {
              put(MediaStore.Downloads.IS_PENDING, 0)
            }
            resolver.update(itemUri, finalized, null, null)
          } catch (err: Throwable) {
            resolver.delete(itemUri, null, null)
            throw err
          }
          promise.resolve(
            mapOf(
              "saved" to true,
              "fileName" to exportFileName,
              "relativePath" to "$relativeDir/$exportFileName",
              "uri" to itemUri.toString(),
              "lineCount" to rawLines.size,
              "bytes" to rawBytes.size.toLong(),
              "sha256" to actualSha,
            ),
          )
        } catch (err: CancellationException) {
          throw err
        } catch (err: Throwable) {
          promise.reject("save_failed", err.message ?: "Failed to save surah session JSONL", err)
        }
      }
    }

    AsyncFunction("clearWholeTakeResultsAsync") { promise: Promise ->
      moduleScope.launch {
        try {
          val cleared = experimentStore().clear()
          promise.resolve(
            mapOf(
              "cleared" to true,
              "path" to cleared.path,
              "lineCount" to cleared.lineCount,
              "bytes" to cleared.bytes,
            ),
          )
        } catch (err: Throwable) {
          promise.reject("clear_failed", err.message ?: "Failed to clear experiment results", err)
        }
      }
    }

    AsyncFunction("startListeningAsync") { options: Map<String, Any?>?, promise: Promise ->
      moduleScope.launch {
        try {
          val result = startListeningInternal(options)
          promise.resolve(result)
        } catch (err: Throwable) {
          handleOperationFailure(
            promise = promise,
            err = err,
            fallbackCode = "listen_failed",
            updateEngineStateToError = false,
          )
        }
      }
    }

    AsyncFunction("stopListeningAsync") { promise: Promise ->
      moduleScope.launch {
        try {
          val result = stopListeningInternal()
          promise.resolve(result)
        } catch (err: Throwable) {
          handleOperationFailure(
            promise = promise,
            err = err,
            fallbackCode = "stop_failed",
            updateEngineStateToError = false,
          )
        }
      }
    }

    AsyncFunction("rotateSessionAsync") { options: Map<String, Any?>?, promise: Promise ->
      moduleScope.launch {
        try {
          val result = rotateSessionInternal(options)
          promise.resolve(result)
        } catch (err: Throwable) {
          // Rotation is best-effort optimization; never emit onEngineError or crash a live take.
          val code = if (err is EngineOperationException) {
            (err.errorMap["code"] as? String) ?: "rotate_failed"
          } else {
            "rotate_failed"
          }
          promise.resolve(
            mapOf(
              "rotated" to false,
              "segmentIndex" to TajweedProcessRuntime.managedMic.segmentIndex,
              "bufferedReplayMs" to 0L,
              "reason" to code,
            ),
          )
        }
      }
    }

    AsyncFunction("cancelListeningAsync") { promise: Promise ->
      moduleScope.launch {
        try {
          cancelListeningInternal(reason = "CANCELLED")
          promise.resolve(null)
        } catch (err: Throwable) {
          promise.reject("cancel_failed", err.message ?: "Failed to cancel session", err)
        }
      }
    }

    AsyncFunction("removeModelsAsync") { promise: Promise ->
      moduleScope.launch {
        try {
          TajweedProcessRuntime.coordinator.cancelActiveTake(
            reason = "CANCELLED",
            resolveBackend = { session ->
              try {
                session.backend
              } catch (_: Throwable) {
                null
              }
            },
            cancelSession = { session -> session.cancel() },
            emitCompleted = ::emitTakeCompletedPayload,
          )
          TakeSnapshotStore.clear()
          TajweedProcessRuntime.engineMutex.withLock {
            TakeSnapshotStore.clear()
            TajweedProcessRuntime.model?.close()
            TajweedProcessRuntime.model = null
            val client = TajweedProcessRuntime.client ?: TajweedClient.current
            client?.removeModels()
            TajweedProcessRuntime.lastError = null
            TajweedProcessRuntime.state = EngineLifecycleState.NOT_INITIALIZED
            emitEngineState()
          }
          promise.resolve(null)
        } catch (err: Throwable) {
          promise.reject("remove_models_failed", err.message ?: "Failed to remove models", err)
        }
      }
    }

    OnActivityEntersBackground {
      val handleSnapshot = TajweedProcessRuntime.coordinator.activeTake
      if (handleSnapshot != null && !handleSnapshot.isSampleAudio && handleSnapshot.token != 0L) {
        val backend = try {
          handleSnapshot.session.backend
        } catch (_: Throwable) {
          null
        }
        TajweedProcessRuntime.coordinator.recordExpectedCancellation(
          token = handleSnapshot.token,
          reason = "BACKGROUND",
          finalText = handleSnapshot.latestText,
          settledCount = handleSnapshot.latestSettled,
          durationMs = handleSnapshot.latestEndMs,
          audioDurationMs = handleSnapshot.sampleAudioDurationMs,
          modelDurationMs = handleSnapshot.latestEndMs,
          lastTokenMs = handleSnapshot.latestTokenEndMs,
          backend = backend,
        )
      }
      if (compassActiveRequested.get()) {
        try {
          compassHeadingSensor?.stop()
        } catch (_: Throwable) {
        }
      }
      val client = TajweedProcessRuntime.client ?: TajweedClient.current
      client?.background()
      // SDK stops an active microphone listen() session on background; ensure cleanup and
      // never auto-restart when returning to foreground.
      if (handleSnapshot != null && !handleSnapshot.isSampleAudio) {
        stopManagedAudioRecordOnly()
        moduleScope.launch {
          TajweedProcessRuntime.sessionMutex.withLock {
            val current = TajweedProcessRuntime.coordinator.activeTake
            if (current != null && !current.isSampleAudio) {
              stopManagedMicJobsAndClear()
              TajweedProcessRuntime.coordinator.cancelActiveTakeLocked(
                reason = "BACKGROUND",
                resolveBackend = { session ->
                  try {
                    session.backend
                  } catch (_: Throwable) {
                    null
                  }
                },
                cancelSession = { session -> session.cancel() },
                emitCompleted = ::emitTakeCompletedPayload,
              )
            }
          }
        }
      }
    }

    OnActivityEntersForeground {
      val client = TajweedProcessRuntime.client ?: TajweedClient.current
      client?.foreground()
      if (compassActiveRequested.get()) {
        try {
          ensureCompassHeadingSensor().start()
        } catch (_: Throwable) {
        }
      }
    }

    OnDestroy {
      compassActiveRequested.set(false)
      try {
        compassHeadingSensor?.stop()
      } catch (_: Throwable) {
      }
      stopManagedAudioRecordOnly()
      stopManagedMicJobsAndClear()
      val handle = TajweedProcessRuntime.coordinator.activeTake
      if (handle != null) {
        TajweedProcessRuntime.coordinator.handleForceDestroy()
        try {
          handle.session.cancel()
        } catch (_: Throwable) {
        }
      }
      TakeSnapshotStore.clear()
      moduleScope.cancel()
    }
  }

  @Synchronized
  private fun ensureCompassHeadingSensor(): CompassHeadingSensor {
    val existing = compassHeadingSensor
    if (existing != null) return existing
    val created = CompassHeadingSensor(appContextSafe) { azimuth, accuracy ->
      emitCompassHeading(azimuth, accuracy)
    }
    compassHeadingSensor = created
    return created
  }

  private fun startCompassHeadingInternal(): Map<String, Any?> {
    compassActiveRequested.set(true)
    return try {
      val outcome = ensureCompassHeadingSensor().start()
      if (!outcome.started) {
        compassActiveRequested.set(false)
      }
      mapOf(
        "started" to outcome.started,
        "sensor" to outcome.sensor,
        "reason" to outcome.reason,
      )
    } catch (err: Throwable) {
      compassActiveRequested.set(false)
      mapOf(
        "started" to false,
        "sensor" to null,
        "reason" to (err.message ?: "compass_start_failed"),
      )
    }
  }

  private fun stopCompassHeadingInternal() {
    compassActiveRequested.set(false)
    try {
      compassHeadingSensor?.stop()
    } catch (_: Throwable) {
    }
  }

  private fun emitCompassHeading(azimuth: Float, accuracy: Int) {
    val payload = LinkedHashMap<String, Any?>(2)
    payload["azimuth"] = azimuth.toDouble()
    payload["accuracy"] = accuracy
    sendEvent("onCompassHeading", payload)
  }

  private fun hasConfiguredKey(): Boolean = BuildConfig.QURANLAB_KEY.trim().isNotEmpty()

  private fun handleOperationFailure(
    promise: Promise,
    err: Throwable,
    fallbackCode: String,
    updateEngineStateToError: Boolean,
  ) {
    if (err is CancellationException) {
      throw err
    }
    val shouldEmit = err !is EngineOperationException || err.emitError
    val mapped = when (err) {
      is EngineOperationException -> err.errorMap
      is TajweedError -> mapTajweedError(err)
      else -> mapUnexpectedError(fallbackCode, err)
    }
    val code = (mapped["code"] as? String) ?: fallbackCode
    val message = (mapped["message"] as? String) ?: code

    if (shouldEmit) {
      TajweedProcessRuntime.lastError = mapped
      if (updateEngineStateToError) {
        TajweedProcessRuntime.state = EngineLifecycleState.ERROR
        emitEngineState(message = message)
      }
      emitEngineError(mapped)
    }
    promise.reject(code, message, err)
  }

  private suspend fun prepareModelInternal(options: Map<String, Any?>?): Map<String, Any?> {
    return TajweedProcessRuntime.engineMutex.withLock {
      val existingModel = TajweedProcessRuntime.model
      if (existingModel != null) {
        TajweedProcessRuntime.state = EngineLifecycleState.READY
        TajweedProcessRuntime.lastError = null
        return@withLock buildStatusMap()
      }

      val key = BuildConfig.QURANLAB_KEY.trim()
      if (key.isEmpty()) {
        throw EngineOperationException(
          mapOf(
            "code" to "missing_key",
            "message" to "QURANLAB_KEY is not configured in android/local.properties.",
            "fix" to "Obtain an Android key at https://sdk.quranlab.ai and add QURANLAB_KEY=qlk_v1_... to android/local.properties.",
            "docs" to "https://sdk.quranlab.ai/docs/quickstart/android",
            "cause" to null,
          ),
        )
      }

      TajweedProcessRuntime.lastError = null
      TajweedProcessRuntime.state = EngineLifecycleState.INITIALIZING
      emitEngineState()

      val client = TajweedProcessRuntime.client
        ?: TajweedClient.current?.also { TajweedProcessRuntime.client = it }
        ?: TajweedClient(appContextSafe, key).also { TajweedProcessRuntime.client = it }

      var lastProgressEmitMs = 0L
      client.prefetch { done, total ->
        if (done <= 0L) return@prefetch
        val now = SystemClock.elapsedRealtime()
        val isComplete = total > 0L && done >= total
        if (isComplete || now - lastProgressEmitMs >= 150L) {
          lastProgressEmitMs = now
          TajweedProcessRuntime.state = EngineLifecycleState.DOWNLOADING
          emitEngineState(progressDoneBytes = done, progressTotalBytes = total)
        }
      }

      TajweedProcessRuntime.state = EngineLifecycleState.INITIALIZING
      emitEngineState()

      val requestedVersion = (options?.get("modelVersion") as? String)?.trim()?.takeIf { it.isNotEmpty() }
      val openedModel = client.model(requestedVersion)
      TakeSnapshotStore.clearIfIncompatible(
        modelId = openedModel.id,
        modelBuild = openedModel.build,
        calibrationSha256 = openedModel.calibration?.sha256,
      )
      TajweedProcessRuntime.model = openedModel
      TajweedProcessRuntime.state = EngineLifecycleState.READY
      TajweedProcessRuntime.lastError = null

      val status = buildStatusMap()
      emitEngineState()
      status
    }
  }

  private suspend fun fetchReferencePackInternal(): Map<String, Any?> {
    // Serialize the active-session check and the in-progress flag with session start/stop, so a fetch can never
    // overlap a microphone session (and a listen can never start while the pack is downloading).
    TajweedProcessRuntime.sessionMutex.withLock {
      if (TajweedProcessRuntime.referenceFetchInProgress) {
        throw EngineOperationException(
          mapOf(
            "code" to "reference_fetch_in_progress",
            "message" to "A Quran reference pack download is already running.",
            "fix" to "Wait for the current download to finish.",
            "docs" to "https://sdk.quranlab.ai/docs/engine",
            "cause" to null,
          ),
        )
      }
      if (TajweedProcessRuntime.coordinator.activeTake != null) {
        throw EngineOperationException(
          mapOf(
            "code" to "session_open",
            "message" to "A recognition session is active. Downloading the reference pack would interrupt it.",
            "fix" to "Stop or cancel the active session, then press Download Quran Reference Pack.",
            "docs" to "https://sdk.quranlab.ai/docs/engine",
            "cause" to null,
          ),
        )
      }
      TajweedProcessRuntime.referenceFetchInProgress = true
    }

    try {
      emitEngineState()
      // Prepare and removeModels also hold engineMutex, so the model cannot be closed or replaced mid-fetch.
      return TajweedProcessRuntime.engineMutex.withLock {
        val model = TajweedProcessRuntime.model
          ?: throw EngineOperationException(
            mapOf(
              "code" to "model_not_ready",
              "message" to "TajweedFormer model is not ready. Call prepareModel() first.",
              "fix" to "Prepare the model, then press Download Quran Reference Pack.",
              "docs" to "https://sdk.quranlab.ai/docs/quickstart/android",
              "cause" to null,
            ),
          )
        val reference = model.reference
          ?: throw EngineOperationException(
            mapOf(
              "code" to "reference_unavailable",
              "message" to "This model build carries no reference data.",
              "fix" to "Use a model build that includes Quran reference data.",
              "docs" to "https://sdk.quranlab.ai/docs/engine",
              "cause" to null,
            ),
          )

        val alreadyDownloaded = try {
          reference.isDownloaded
        } catch (err: Throwable) {
          throw EngineOperationException(
            mapOf(
              "code" to "reference_state_failed",
              "message" to "Could not read the reference pack state: ${err.message ?: err.javaClass.simpleName}",
              "fix" to "Retry, or re-prepare the model if the problem persists.",
              "docs" to "https://sdk.quranlab.ai/docs/engine",
              "cause" to null,
            ),
            err,
          )
        }

        if (alreadyDownloaded) {
          TajweedProcessRuntime.lastError = null
          return@withLock mapOf(
            "status" to "already_downloaded",
            "downloaded" to true,
            "alreadyDownloaded" to true,
            "message" to "The Quran reference pack is already cached on this device.",
            "durationMs" to 0L,
            "referenceNames" to referenceNames(reference),
          )
        }

        val startedAt = SystemClock.elapsedRealtime()
        // The SDK verifies the pack's SHA-256 against its signed configuration before caching it. No learner audio
        // is used or transmitted by this call.
        reference.fetch()
        val durationMs = SystemClock.elapsedRealtime() - startedAt

        val downloaded = try {
          reference.isDownloaded
        } catch (_: Throwable) {
          false
        }
        if (!downloaded) {
          throw EngineOperationException(
            mapOf(
              "code" to "reference_fetch_incomplete",
              "message" to "The reference download finished but no readable pack is cached on this device.",
              "fix" to "Check free storage and network access, then press Download Quran Reference Pack again.",
              "docs" to "https://sdk.quranlab.ai/docs/engine",
              "cause" to null,
            ),
          )
        }

        TajweedProcessRuntime.lastError = null
        mapOf(
          "status" to "downloaded",
          "downloaded" to true,
          "alreadyDownloaded" to false,
          "message" to "Quran reference pack downloaded and verified.",
          "durationMs" to durationMs,
          "referenceNames" to referenceNames(reference),
        )
      }
    } finally {
      TajweedProcessRuntime.referenceFetchInProgress = false
    }
  }

  /** Names of the reference variants inside the pack (e.g. recitation-form annotations), not surahs. */
  private fun referenceNames(reference: TajweedReference): List<String>? = try {
    reference.names()
  } catch (_: Throwable) {
    null
  }

  private suspend fun startListeningInternal(options: Map<String, Any?>?): Map<String, Any?> {
    val model = TajweedProcessRuntime.model
      ?: throw EngineOperationException(
        mapOf(
          "code" to "model_not_ready",
          "message" to "TajweedFormer model is not ready. Call prepareModel() first.",
          "fix" to "Call prepareModel() and wait for ready state before starting recognition.",
          "docs" to "https://sdk.quranlab.ai/docs/quickstart/android",
          "cause" to null,
        ),
      )

    return TajweedProcessRuntime.sessionMutex.withLock {
      if (TajweedProcessRuntime.referenceFetchInProgress) {
        throw EngineOperationException(
          mapOf(
            "code" to "reference_fetch_in_progress",
            "message" to "A Quran reference pack download is in progress.",
            "fix" to "Wait for the reference download to finish, then start recognition.",
            "docs" to "https://sdk.quranlab.ai/docs/engine",
            "cause" to null,
          ),
        )
      }

      if (TajweedProcessRuntime.coordinator.activeTake != null) {
        throw EngineOperationException(
          mapOf(
            "code" to "session_open",
            "message" to "A recognition session is already active.",
            "fix" to "Stop or cancel the active session before starting a new one.",
            "docs" to "https://sdk.quranlab.ai/docs/errors#session_open",
            "cause" to null,
          ),
        )
      }

      val contextName = (options?.get("context") as? String)?.trim()?.takeIf { it.isNotEmpty() }
      val endOnSilenceMs = (options?.get("endOnSilenceMs") as? Number)?.toInt()
      val sampleClipName = (options?.get("sampleClipName") as? String)?.trim()?.takeIf { it.isNotEmpty() }
      val useManagedMic = options?.get("useManagedMic") == true && sampleClipName == null

      val sessionOptions = when {
        contextName != null && endOnSilenceMs != null ->
          TajweedSessionOptions(context = contextName, endOnSilenceMs = endOnSilenceMs)
        contextName != null ->
          TajweedSessionOptions(context = contextName)
        endOnSilenceMs != null ->
          TajweedSessionOptions(endOnSilenceMs = endOnSilenceMs)
        else ->
          TajweedSessionOptions()
      }

      val sampleClip = if (sampleClipName != null) {
        model.sampleClips.firstOrNull { it.name == sampleClipName }
          ?: throw EngineOperationException(
            mapOf(
              "code" to "invalid_sample_clip",
              "message" to "Unknown sample clip: $sampleClipName",
              "fix" to "Choose a clip listed in status.sampleClips.",
              "docs" to "https://sdk.quranlab.ai/docs/quickstart/android",
              "cause" to null,
            ),
          )
      } else {
        null
      }

      val managed = TajweedProcessRuntime.managedMic
      val session: TajweedSession
      val token = TajweedProcessRuntime.sessionCounter.incrementAndGet()
      val initialSegmentIndex = 0

      if (useManagedMic) {
        startManagedAudioRecordOrThrow()
        try {
          session = model.session(sessionOptions)
        } catch (err: Throwable) {
          stopManagedAudioRecordOnly()
          managed.ringBuffer.clear()
          throw err
        }
        managed.active = true
        managed.takeToken = token
        managed.segmentIndex = initialSegmentIndex
        managed.segmentStartSample = 0L
        managed.readCursorSample = 0L
        managed.sessionOptions = sessionOptions
        managed.rotating.set(false)
      } else {
        managed.active = false
        managed.takeToken = 0L
        managed.segmentIndex = 0
        managed.sessionOptions = null
        session = if (sampleClip != null) {
          model.listen(sampleClip, sessionOptions)
        } else {
          model.listen(sessionOptions)
        }
      }

      val handle = ActiveTakeHandle<TajweedSession, TajweedBackend>(
        token = token,
        session = session,
        isSampleAudio = sampleClip != null,
        sampleAudioDurationMs = sampleClip?.durationMs,
        sessionContext = contextName,
      )
      // Safe inside already-held sessionMutex: install the active handle before launching collectors.
      TajweedProcessRuntime.coordinator.setActiveTakeLocked(handle)
      val segJobs = launchSegmentJobs(
        handle = handle,
        session = session,
        token = token,
        isManagedMic = useManagedMic,
        segIndex = initialSegmentIndex,
        startSample = 0L,
      )
      if (useManagedMic) {
        managed.chunksJob = segJobs.chunksJob
        managed.eventsJob = segJobs.eventsJob
        managed.pushJob = segJobs.pushJob
      }
      installActiveHandleLocked(handle, segJobs.chunksJob, segJobs.eventsJob)

      mapOf(
        "started" to true,
        "takeId" to token,
        "usingSampleClip" to (sampleClip != null),
        "sampleClipName" to sampleClip?.name,
        "backend" to mapBackend(session.backend),
      )
    }
  }

  private data class SegmentJobs(
    val chunksJob: Job,
    val eventsJob: Job,
    val pushJob: Job?,
  )

  private fun launchSegmentJobs(
    handle: ActiveTakeHandle<TajweedSession, TajweedBackend>,
    session: TajweedSession,
    token: Long,
    isManagedMic: Boolean,
    segIndex: Int,
    startSample: Long,
  ): SegmentJobs {
    val managed = TajweedProcessRuntime.managedMic
    val chunksJob = moduleScope.launch {
      var lastSettledCount = 0
      var lastTailSignature = ""
      var lastSpeech = false

      session.chunks
        .catch { err -> handleSessionFlowFailure(handle, err, if (isManagedMic) segIndex else null) }
        .collect { chunk ->
          if (TajweedProcessRuntime.coordinator.activeTake?.token != token) return@collect
          if (isManagedMic && (managed.rotating.get() || managed.segmentIndex != segIndex)) {
            return@collect
          }

          val decoded = chunk.decoded
          val tokens = decoded.tokens
          val settledCount = decoded.settled.coerceIn(0, tokens.size)

          handle.latestText = decoded.text
          handle.latestSettled = settledCount
          handle.latestEndMs = chunk.endMs
          handle.latestTokenEndMs = tokens.lastOrNull()?.let { it.lastMs + 40L }

          val tailTokens = if (settledCount < tokens.size) {
            tokens.subList(settledCount, tokens.size)
          } else {
            emptyList()
          }
          val tailSignature = buildTailSignature(tailTokens)

          val changed =
            decoded.isFinal ||
              settledCount != lastSettledCount ||
              tailSignature != lastTailSignature ||
              chunk.speech != lastSpeech

          if (!changed) {
            return@collect
          }

          val deltaStart = lastSettledCount.coerceIn(0, settledCount)
          val newlySettled = if (deltaStart < settledCount) {
            tokens.subList(deltaStart, settledCount)
          } else {
            emptyList()
          }

          lastSettledCount = settledCount
          lastTailSignature = tailSignature
          lastSpeech = chunk.speech

          emitRecognitionChunk(
            takeId = token,
            segmentIndex = segIndex,
            chunk = chunk,
            settledCount = settledCount,
            newlySettledTokens = newlySettled,
            tentativeTokens = tailTokens,
          )
        }
    }

    val eventsJob = moduleScope.launch {
      session.events
        .catch { err -> handleSessionFlowFailure(handle, err, if (isManagedMic) segIndex else null) }
        .collect { event ->
          if (event !is TajweedEvent.Ended) return@collect
          if (isManagedMic && (managed.rotating.get() || managed.segmentIndex != segIndex)) {
            return@collect
          }

          val shouldFinalizeNatural = TajweedProcessRuntime.sessionMutex.withLock {
            if (TajweedProcessRuntime.coordinator.activeTake?.token != token) {
              return@withLock false
            }
            if (isManagedMic && (managed.rotating.get() || managed.segmentIndex != segIndex)) {
              return@withLock false
            }
            val expected = TajweedProcessRuntime.coordinator.getExpectedCancellation(token)
            val eventError = event.error
            if (
              event.reason == TajweedEvent.Ended.Reason.ERROR &&
                ((expected != null && (eventError == null || isSdkCancellationError(eventError))) ||
                  (eventError != null && isSdkCancellationError(eventError)))
            ) {
              val outcome = TakeFinishOutcome(
                takeId = token,
                reason = expected?.reason ?: "CANCELLED",
                finalText = expected?.finalText ?: handle.latestText,
                settledCount = expected?.settledCount ?: handle.latestSettled,
                durationMs = expected?.durationMs ?: handle.latestEndMs,
                audioDurationMs = expected?.audioDurationMs ?: handle.sampleAudioDurationMs,
                modelDurationMs = expected?.modelDurationMs ?: handle.latestEndMs,
                lastTokenMs = expected?.lastTokenMs ?: handle.latestTokenEndMs,
                backend = expected?.backend ?: session.backend,
                snapshotReport = buildNotFinishedSnapshotReport("take_not_finished"),
              )
              handle.finishDeferred.complete(outcome)
              if (isManagedMic) {
                stopManagedAudioRecordOnly()
                stopManagedMicJobsAndClear()
              }
              TajweedProcessRuntime.coordinator.clearActiveTakeLocked(token)
              if (handle.completionSent.compareAndSet(false, true)) {
                emitTakeCompletedPayload(outcome)
              }
              return@withLock false
            }

            if (expected != null || event.reason !in NATURAL_CAPTURE_REASONS) {
              val reasonName = expected?.reason ?: event.reason.name
              val resolvedBackend = expected?.backend ?: try {
                session.backend
              } catch (_: Throwable) {
                null
              }
              if (expected == null && event.reason != TajweedEvent.Ended.Reason.ERROR) {
                TajweedProcessRuntime.coordinator.recordExpectedCancellation(
                  token = token,
                  reason = reasonName,
                  finalText = handle.latestText,
                  settledCount = handle.latestSettled,
                  durationMs = handle.latestEndMs,
                  audioDurationMs = handle.sampleAudioDurationMs,
                  modelDurationMs = handle.latestEndMs,
                  lastTokenMs = handle.latestTokenEndMs,
                  backend = resolvedBackend,
                )
              }
              if (expected == null && event.reason == TajweedEvent.Ended.Reason.ERROR && eventError != null) {
                if (handle.errorEmitted.compareAndSet(false, true)) {
                  val mapped = mapTajweedError(eventError)
                  TajweedProcessRuntime.lastError = mapped
                  emitEngineError(mapped)
                }
              }
              val streamDur = expected?.durationMs ?: handle.latestEndMs
              val outcome = TakeFinishOutcome(
                takeId = token,
                reason = reasonName,
                finalText = expected?.finalText ?: handle.latestText,
                settledCount = expected?.settledCount ?: handle.latestSettled,
                durationMs = streamDur,
                audioDurationMs = expected?.audioDurationMs ?: handle.sampleAudioDurationMs,
                modelDurationMs = expected?.modelDurationMs ?: streamDur,
                lastTokenMs = expected?.lastTokenMs ?: handle.latestTokenEndMs,
                backend = resolvedBackend,
                snapshotReport = buildNotFinishedSnapshotReport("take_not_finished"),
              )
              handle.finishDeferred.complete(outcome)
              if (isManagedMic) {
                stopManagedAudioRecordOnly()
                stopManagedMicJobsAndClear()
              }
              TajweedProcessRuntime.coordinator.clearActiveTakeLocked(token)
              if (handle.completionSent.compareAndSet(false, true)) {
                emitTakeCompletedPayload(outcome)
              }
              return@withLock false
            }

            true
          }

          if (shouldFinalizeNatural) {
            if (isManagedMic) {
              stopManagedAudioRecordOnly()
              stopManagedMicJobsAndClear()
            }
            finalizeTakeWithCoordinator(
              handle = handle,
              requestedReason = event.reason.name,
              rethrowFinishError = false,
            )
          }
        }
    }

    val pushJob = if (isManagedMic) {
      moduleScope.launch(Dispatchers.IO) {
        var cursor = startSample
        managed.readCursorSample = cursor
        val frameBuffer = FloatArray(MANAGED_MIC_FRAME_SAMPLES)
        while (isActive && managed.active && managed.takeToken == token && managed.segmentIndex == segIndex && !managed.rotating.get()) {
          val read = managed.ringBuffer.readInto(cursor, MANAGED_MIC_FRAME_SAMPLES, frameBuffer)
          if (read.samplesRead > 0) {
            cursor = read.nextSample
            managed.readCursorSample = cursor
            val frame = if (read.samplesRead == frameBuffer.size) {
              frameBuffer
            } else {
              frameBuffer.copyOf(read.samplesRead)
            }
            try {
              session.push(frame)
            } catch (_: CancellationException) {
              break
            } catch (_: Throwable) {
              // Session closed/cancelled concurrently during rotation or stop.
              break
            }
          } else {
            delay(15L)
          }
        }
      }
    } else {
      null
    }

    return SegmentJobs(chunksJob = chunksJob, eventsJob = eventsJob, pushJob = pushJob)
  }

  @SuppressLint("MissingPermission")
  private fun startManagedAudioRecordOrThrow() {
    val granted = ContextCompat.checkSelfPermission(
      appContextSafe,
      Manifest.permission.RECORD_AUDIO,
    ) == PackageManager.PERMISSION_GRANTED
    if (!granted) {
      throw EngineOperationException(
        mapOf(
          "code" to "mic_denied",
          "message" to "Microphone permission is required for live recitation.",
          "fix" to "Grant microphone permission in Android Settings and try again.",
          "docs" to "https://sdk.quranlab.ai/docs/errors#mic_denied",
          "cause" to null,
        ),
      )
    }

    val managed = TajweedProcessRuntime.managedMic
    stopManagedAudioRecordOnly()
    managed.ringBuffer.clear()

    val minBufferBytes = AudioRecord.getMinBufferSize(
      MANAGED_MIC_SAMPLE_RATE,
      AudioFormat.CHANNEL_IN_MONO,
      AudioFormat.ENCODING_PCM_16BIT,
    )
    if (minBufferBytes <= 0) {
      throw EngineOperationException(
        mapOf(
          "code" to "audio_record_failed",
          "message" to "Device rejected 16 kHz mono PCM AudioRecord configuration.",
          "fix" to "Close other audio apps and try again.",
          "docs" to "https://sdk.quranlab.ai/docs/engine",
          "cause" to null,
        ),
      )
    }
    val bufferBytes = maxOf(minBufferBytes * 2, MANAGED_MIC_SAMPLE_RATE * 2)
    val sources = intArrayOf(
      MediaRecorder.AudioSource.VOICE_RECOGNITION,
      MediaRecorder.AudioSource.MIC,
    )
    var opened: AudioRecord? = null
    for (src in sources) {
      val candidate = try {
        AudioRecord(
          src,
          MANAGED_MIC_SAMPLE_RATE,
          AudioFormat.CHANNEL_IN_MONO,
          AudioFormat.ENCODING_PCM_16BIT,
          bufferBytes,
        )
      } catch (_: Throwable) {
        null
      }
      if (candidate != null && candidate.state == AudioRecord.STATE_INITIALIZED) {
        opened = candidate
        break
      }
      try {
        candidate?.release()
      } catch (_: Throwable) {
      }
    }
    if (opened == null) {
      throw EngineOperationException(
        mapOf(
          "code" to "audio_record_failed",
          "message" to "Could not initialize Android AudioRecord for live recitation.",
          "fix" to "Close other apps using the microphone and try again.",
          "docs" to "https://sdk.quranlab.ai/docs/engine",
          "cause" to null,
        ),
      )
    }

    managed.audioRecord = opened
    managed.recording.set(true)
    opened.startRecording()

    val thread = Thread(
      {
        Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO)
        val pcm = ShortArray(MANAGED_MIC_FRAME_SAMPLES)
        val floats = FloatArray(MANAGED_MIC_FRAME_SAMPLES)
        while (managed.recording.get()) {
          val read = try {
            opened.read(pcm, 0, pcm.size)
          } catch (_: Throwable) {
            break
          }
          if (read > 0) {
            for (i in 0 until read) {
              floats[i] = pcm[i] / 32768f
            }
            managed.ringBuffer.append(floats, 0, read)
          }
        }
      },
      "TajweedManagedAudioRecord",
    )
    thread.isDaemon = true
    managed.recordThread = thread
    thread.start()
  }

  private fun stopManagedAudioRecordOnly() {
    val managed = TajweedProcessRuntime.managedMic
    managed.recording.set(false)
    val record = managed.audioRecord
    managed.audioRecord = null
    if (record != null) {
      try {
        if (record.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
          record.stop()
        }
      } catch (_: Throwable) {
      }
      try {
        record.release()
      } catch (_: Throwable) {
      }
    }
    val thread = managed.recordThread
    managed.recordThread = null
    if (thread != null && thread !== Thread.currentThread()) {
      try {
        thread.join(250L)
      } catch (_: InterruptedException) {
      }
    }
  }

  private fun stopManagedMicJobsAndClear() {
    val managed = TajweedProcessRuntime.managedMic
    managed.active = false
    managed.rotating.set(false)
    managed.pushJob?.cancel()
    managed.pushJob = null
    managed.chunksJob?.cancel()
    managed.chunksJob = null
    managed.eventsJob?.cancel()
    managed.eventsJob = null
    managed.sessionOptions = null
    managed.ringBuffer.clear()
  }

  private suspend fun rotateSessionInternal(options: Map<String, Any?>?): Map<String, Any?> {
    val model = TajweedProcessRuntime.model
      ?: return mapOf(
        "rotated" to false,
        "segmentIndex" to TajweedProcessRuntime.managedMic.segmentIndex,
        "bufferedReplayMs" to 0L,
        "reason" to "model_not_ready",
      )
    val cutAfterSessionMs = (options?.get("cutAfterSessionMs") as? Number)?.toLong() ?: 0L
    val expectedSegmentIndex = (options?.get("expectedSegmentIndex") as? Number)?.toInt()

    return TajweedProcessRuntime.sessionMutex.withLock {
      val managed = TajweedProcessRuntime.managedMic
      val handle = TajweedProcessRuntime.coordinator.activeTake
      if (!managed.active || handle == null || managed.takeToken != handle.token) {
        return@withLock mapOf(
          "rotated" to false,
          "segmentIndex" to managed.segmentIndex,
          "bufferedReplayMs" to 0L,
          "reason" to "no_managed_session",
        )
      }
      if (expectedSegmentIndex != null && expectedSegmentIndex != managed.segmentIndex) {
        return@withLock mapOf(
          "rotated" to false,
          "segmentIndex" to managed.segmentIndex,
          "bufferedReplayMs" to 0L,
          "reason" to "stale_segment",
        )
      }
      val sessionOptions = managed.sessionOptions ?: TajweedSessionOptions()
      val oldest = managed.ringBuffer.oldestAvailableSample()
      val latest = managed.ringBuffer.totalSamplesWritten()
      val requestedGlobal = managed.segmentStartSample + (maxOf(0L, cutAfterSessionMs) * (MANAGED_MIC_SAMPLE_RATE / 1000L))
      val globalCutSample = requestedGlobal.coerceIn(oldest, latest)
      val nextSegIndex = managed.segmentIndex + 1

      // Suppress cancellation completion/error while swapping sessions seamlessly;
      // AudioRecord continues writing into ringBuffer without interruption.
      managed.rotating.set(true)
      val oldSession = handle.session
      val oldPush = managed.pushJob
      val oldChunks = managed.chunksJob
      val oldEvents = managed.eventsJob
      oldPush?.cancel()
      oldChunks?.cancel()
      oldEvents?.cancel()
      try {
        oldSession.cancel()
      } catch (_: Throwable) {
      }

      val newSession = try {
        model.session(sessionOptions)
      } catch (err: Throwable) {
        managed.rotating.set(false)
        stopManagedAudioRecordOnly()
        stopManagedMicJobsAndClear()
        throw err
      }

      handle.session = newSession
      handle.latestText = ""
      handle.latestSettled = 0
      handle.latestEndMs = 0L
      handle.latestTokenEndMs = null

      managed.segmentIndex = nextSegIndex
      managed.segmentStartSample = globalCutSample
      managed.readCursorSample = globalCutSample
      managed.rotating.set(false)

      val newJobs = launchSegmentJobs(
        handle = handle,
        session = newSession,
        token = handle.token,
        isManagedMic = true,
        segIndex = nextSegIndex,
        startSample = globalCutSample,
      )
      managed.chunksJob = newJobs.chunksJob
      managed.eventsJob = newJobs.eventsJob
      managed.pushJob = newJobs.pushJob
      TajweedProcessRuntime.coordinator.replaceActiveJobsLocked(
        handle.token,
        newJobs.chunksJob,
        newJobs.eventsJob,
      )

      val bufferedReplayMs = ((latest - globalCutSample) * 1000L) / MANAGED_MIC_SAMPLE_RATE.toLong()
      mapOf(
        "rotated" to true,
        "segmentIndex" to nextSegIndex,
        "bufferedReplayMs" to maxOf(0L, bufferedReplayMs),
      )
    }
  }

  private fun installActiveHandleLocked(
    handle: ActiveTakeHandle<TajweedSession, TajweedBackend>,
    chunksJob: kotlinx.coroutines.Job,
    eventsJob: kotlinx.coroutines.Job,
  ) {
    // sessionMutex is already held by startListeningInternal; set activeTake via coordinator field helper.
    TajweedProcessRuntime.coordinator.setActiveTakeLocked(handle, chunksJob, eventsJob)
  }

  private suspend fun stopListeningInternal(): Map<String, Any?> {
    val activeHandle = TajweedProcessRuntime.sessionMutex.withLock {
      TajweedProcessRuntime.coordinator.activeTake
    }
    if (activeHandle == null) {
      return mapOf(
        "takeId" to 0L,
        "reason" to "NO_ACTIVE_SESSION",
        "finalText" to "",
        "settledCount" to 0,
        "durationMs" to 0L,
        "audioDurationMs" to null,
        "modelDurationMs" to 0L,
        "lastTokenMs" to null,
        "backend" to null,
        "snapshot" to buildNotFinishedSnapshotReport("no_active_session"),
      )
    }

    val managed = TajweedProcessRuntime.managedMic
    val wasManaged = TajweedProcessRuntime.sessionMutex.withLock {
      managed.active && managed.takeToken == activeHandle.token
    }
    if (wasManaged) {
      stopManagedAudioRecordOnly()
      TajweedProcessRuntime.sessionMutex.withLock {
        if (managed.active && managed.takeToken == activeHandle.token) {
          managed.pushJob?.cancel()
          managed.pushJob = null
          // Drain remaining buffered samples before finish() so trailing syllables are never cut off.
          var cursor = managed.readCursorSample
          val tailBuffer = FloatArray(MANAGED_MIC_FRAME_SAMPLES)
          while (true) {
            val tail = managed.ringBuffer.readInto(cursor, MANAGED_MIC_FRAME_SAMPLES, tailBuffer)
            if (tail.samplesRead <= 0) break
            cursor = tail.nextSample
            val frame = if (tail.samplesRead == tailBuffer.size) {
              tailBuffer
            } else {
              tailBuffer.copyOf(tail.samplesRead)
            }
            try {
              activeHandle.session.push(frame)
            } catch (_: Throwable) {
              break
            }
          }
          stopManagedMicJobsAndClear()
        }
      }
    }

    val outcome = try {
      finalizeTakeWithCoordinator(
        handle = activeHandle,
        requestedReason = "FINISHED",
        rethrowFinishError = true,
      )
    } catch (err: Throwable) {
      if (err is CancellationException) {
        throw err
      }
      val mapped = when (err) {
        is EngineOperationException -> err.errorMap
        is TajweedError -> mapTajweedError(err)
        else -> mapUnexpectedError("stop_failed", err)
      }
      val wonError = activeHandle.errorEmitted.compareAndSet(false, true)
      throw EngineOperationException(mapped, err, emitError = wonError)
    }
    return mapOf(
      "takeId" to outcome.takeId,
      "reason" to outcome.reason,
      "finalText" to outcome.finalText,
      "settledCount" to outcome.settledCount,
      "durationMs" to outcome.durationMs,
      "audioDurationMs" to outcome.audioDurationMs,
      "modelDurationMs" to outcome.modelDurationMs,
      "lastTokenMs" to outcome.lastTokenMs,
      "backend" to outcome.backend?.let(::mapBackend),
      "snapshot" to outcome.snapshotReport,
    )
  }

  private suspend fun finalizeTakeWithCoordinator(
    handle: ActiveTakeHandle<TajweedSession, TajweedBackend>,
    requestedReason: String,
    rethrowFinishError: Boolean,
  ): TakeFinishOutcome<TajweedBackend> {
    return TajweedProcessRuntime.coordinator.finalizeTakeOnce(
      handle = handle,
      requestedReason = requestedReason,
      rethrowFinishError = rethrowFinishError,
      runSessionFinish = { session ->
        val heads = session.finish()
        val decoded = heads.decoded()
        val lastTokenEndMs = decoded.tokens.lastOrNull()?.let { it.lastMs + 40L }
        val timingHead = heads[TakeSnapshotAligner.TIMING_HEAD_NAME]
        val ctcHead = heads["log_probs"]
        val modelDurationMs = timingHead?.let { it.frames.toLong() * it.frameMs.toLong() }
          ?: ctcHead?.let { it.frames.toLong() * it.frameMs.toLong() }
          ?: handle.latestEndMs
        SessionFinishOutput(
          heads = heads,
          finalText = decoded.text,
          settledCount = decoded.settled,
          lastTokenEndMs = lastTokenEndMs,
          modelDurationMs = modelDurationMs,
          backend = session.backend,
        )
      },
      captureSnapshot = { heads, h, audioDurationMs, modelDurationMs ->
        val decodedTokens = try {
          heads.decoded().tokens.map { tok ->
            SnapshotDecodedToken(
              id = tok.id,
              firstMs = tok.firstMs,
              peakMs = tok.peakMs,
              lastMs = tok.lastMs,
              confidence = tok.confidence,
            )
          }
        } catch (err: TajweedError) {
          emptyList()
        }
        captureTakeSnapshot(
          heads = heads,
          takeId = h.token,
          sessionId = TajweedProcessRuntime.processSessionId,
          sessionContext = h.sessionContext,
          audioDurationMs = audioDurationMs,
          modelDurationMs = modelDurationMs,
          decodedTokens = decodedTokens,
        )
      },
      resolveFallbackBackend = { session ->
        try {
          session.backend
        } catch (_: Throwable) {
          null
        }
      },
      onFinishFailure = { err ->
        if (handle.errorEmitted.compareAndSet(false, true)) {
          val mapped = when (err) {
            is TajweedError -> mapTajweedError(err)
            else -> mapUnexpectedError("finish_failed", err)
          }
          TajweedProcessRuntime.lastError = mapped
          emitEngineError(mapped)
        }
      },
      emitCompleted = ::emitTakeCompletedPayload,
    )
  }

  private suspend fun cancelListeningInternal(reason: String) {
    stopManagedAudioRecordOnly()
    stopManagedMicJobsAndClear()
    TajweedProcessRuntime.coordinator.cancelActiveTake(
      reason = reason,
      resolveBackend = { session ->
        try {
          session.backend
        } catch (_: Throwable) {
          null
        }
      },
      cancelSession = { session -> session.cancel() },
      emitCompleted = ::emitTakeCompletedPayload,
    )
  }

  private suspend fun handleSessionFlowFailure(
    handle: ActiveTakeHandle<TajweedSession, TajweedBackend>,
    err: Throwable,
    segIndex: Int? = null,
  ) {
    if (err is CancellationException) return
    val managed = TajweedProcessRuntime.managedMic
    if (segIndex != null && (managed.rotating.get() || managed.segmentIndex != segIndex || managed.takeToken != handle.token)) {
      return
    }
    val token = handle.token
    val expected = TajweedProcessRuntime.coordinator.getExpectedCancellation(token)
    if (isSdkCancellationError(err)) {
      TajweedProcessRuntime.sessionMutex.withLock {
        val latestExpected = TajweedProcessRuntime.coordinator.getExpectedCancellation(token) ?: expected
        val outcome = TakeFinishOutcome(
          takeId = token,
          reason = latestExpected?.reason ?: "CANCELLED",
          finalText = latestExpected?.finalText ?: handle.latestText,
          settledCount = latestExpected?.settledCount ?: handle.latestSettled,
          durationMs = latestExpected?.durationMs ?: handle.latestEndMs,
          audioDurationMs = latestExpected?.audioDurationMs ?: handle.sampleAudioDurationMs,
          modelDurationMs = latestExpected?.modelDurationMs ?: handle.latestEndMs,
          lastTokenMs = latestExpected?.lastTokenMs ?: handle.latestTokenEndMs,
          backend = latestExpected?.backend,
          snapshotReport = buildNotFinishedSnapshotReport("take_not_finished"),
        )
        handle.finishDeferred.complete(outcome)
        TajweedProcessRuntime.coordinator.clearActiveTakeLocked(token)
        if (handle.completionSent.compareAndSet(false, true)) {
          emitTakeCompletedPayload(outcome)
        }
      }
      return
    }
    TajweedProcessRuntime.sessionMutex.withLock {
      val streamDur = handle.latestEndMs
      val failureOutcome = TakeFinishOutcome<TajweedBackend>(
        takeId = token,
        reason = "ERROR",
        finalText = handle.latestText,
        settledCount = handle.latestSettled,
        durationMs = streamDur,
        audioDurationMs = handle.sampleAudioDurationMs,
        modelDurationMs = streamDur,
        lastTokenMs = handle.latestTokenEndMs,
        backend = null,
        snapshotReport = buildNotFinishedSnapshotReport("take_error"),
      )
      handle.finishDeferred.complete(failureOutcome)
      TajweedProcessRuntime.coordinator.clearActiveTakeLocked(token)
      if (handle.completionSent.compareAndSet(false, true)) {
        emitTakeCompletedPayload(failureOutcome)
      }
    }
    if (err is TajweedError && handle.errorEmitted.compareAndSet(false, true)) {
      val mapped = mapTajweedError(err)
      TajweedProcessRuntime.lastError = mapped
      emitEngineError(mapped)
    }
  }

  private fun emitTakeCompletedPayload(outcome: TakeFinishOutcome<TajweedBackend>) {
    val payload = HashMap<String, Any?>()
    payload["takeId"] = outcome.takeId
    payload["reason"] = outcome.reason
    payload["finalText"] = outcome.finalText
    payload["settledCount"] = outcome.settledCount
    payload["durationMs"] = outcome.durationMs
    payload["audioDurationMs"] = outcome.audioDurationMs
    payload["modelDurationMs"] = outcome.modelDurationMs
    payload["lastTokenMs"] = outcome.lastTokenMs
    payload["backend"] = outcome.backend?.let(::mapBackend)
    if (outcome.snapshotReport["retained"] == true || outcome.reason == "FINISHED" || outcome.reason in NATURAL_CAPTURE_REASONS.map { it.name }) {
      payload["snapshot"] = outcome.snapshotReport
    }
    sendEvent("onTakeCompleted", payload)
  }

  /**
   * M0: copies the retained heads into the bounded store and returns a small wire map for diagnostics. Never aligned,
   * never scored. A take too large for [TakeSnapshot.MAX_RETAINED_BYTES] is measured and dropped.
   */
  private fun captureTakeSnapshot(
    heads: TajweedHeads,
    takeId: Long,
    sessionId: String,
    sessionContext: String?,
    audioDurationMs: Long?,
    modelDurationMs: Long,
    decodedTokens: List<SnapshotDecodedToken> = emptyList(),
  ): Map<String, Any?> {
    val model = TajweedProcessRuntime.model
    val capture = try {
      TakeSnapshot.capture(
        heads = heads,
        takeId = takeId,
        sessionId = sessionId,
        modelId = model?.id,
        modelBuild = model?.build,
        calibrationSha256 = model?.calibration?.sha256,
        requestedContext = sessionContext,
        modelDefaultContext = model?.defaultContext,
        audioDurationMs = audioDurationMs,
        modelDurationMs = modelDurationMs,
        decodedTokens = decodedTokens,
      )
    } catch (err: Throwable) {
      return mapOf(
        "takeId" to takeId,
        "retained" to false,
        "reason" to "snapshot_error",
        "error" to (err.message ?: err.javaClass.simpleName),
        "bytes" to 0L,
        "copyDurationMs" to 0L,
        "frameCount" to 0,
        "heads" to emptyList<Map<String, Any?>>(),
        "missingHeads" to emptyList<String>(),
      )
    }

    val snapshot = capture.snapshot
    if (snapshot == null) {
      TakeSnapshotStore.clear()
      return mapOf(
        "takeId" to takeId,
        "retained" to false,
        "reason" to if (capture.plannedBytes > TakeSnapshot.MAX_RETAINED_BYTES) "snapshot_too_large" else "no_heads",
        "bytes" to capture.plannedBytes,
        "copyDurationMs" to capture.copyDurationMs,
        "frameCount" to 0,
        "heads" to emptyList<Map<String, Any?>>(),
        "missingHeads" to capture.missingHeads,
      )
    }

    TakeSnapshotStore.put(snapshot)
    return snapshot.toWireMap()
  }

  private suspend fun alignTakeSnapshotInternal(options: Map<String, Any?>?): Map<String, Any?> {
    val surah = (options?.get("surah") as? Number)?.toInt()
    val ayah = (options?.get("ayah") as? Number)?.toInt()
    val expectedTakeId = (options?.get("takeId") as? Number)?.toLong()
    val includeUnits = options?.get("includeUnits") == true
    if (surah == null || ayah == null) {
      throw EngineOperationException(
        mapOf("code" to "invalid_arguments", "message" to "surah and ayah are required."),
      )
    }
    if (surah !in 1..114) {
      throw EngineOperationException(
        mapOf("code" to "invalid_arguments", "message" to "surah must be between 1 and 114 (got $surah)."),
      )
    }
    if (ayah < 1) {
      throw EngineOperationException(
        mapOf("code" to "invalid_arguments", "message" to "ayah must be at least 1 (got $ayah)."),
      )
    }

    if (TajweedProcessRuntime.referenceFetchInProgress) {
      throw EngineOperationException(
        mapOf("code" to "reference_fetch_in_progress", "message" to "A Quran reference pack download is in progress."),
      )
    }

    val snapshot = TakeSnapshotStore.peek()
      ?: throw EngineOperationException(
        mapOf("code" to "snapshot_missing", "message" to "No retained take snapshot is available. Complete a take first."),
      )

    val timingHeadCopy = snapshot.head(TakeSnapshotAligner.TIMING_HEAD_NAME)
    val timingHeadData = timingHeadCopy?.let {
      SnapshotTimingHeadData(
        frameMs = it.frameMs,
        frames = it.frames,
        classes = it.classes,
        values = it.values,
      )
    }

    val (activeIdentity, referenceUnits, referenceWords) = TajweedProcessRuntime.engineMutex.withLock {
      val model = TajweedProcessRuntime.model
        ?: throw EngineOperationException(
          mapOf("code" to "model_not_ready", "message" to "TajweedFormer model is not ready. Call prepareModel() first."),
        )
      val reference = model.reference
        ?: throw EngineOperationException(
          mapOf("code" to "reference_unavailable", "message" to "This model build carries no reference data."),
        )
      if (!reference.isDownloaded) {
        throw EngineOperationException(
          mapOf("code" to "reference_missing", "message" to "The Quran reference pack is not on this device."),
        )
      }
      val activeId = SnapshotModelIdentity(
        modelId = model.id,
        modelBuild = model.build,
        calibrationSha256 = model.calibration?.sha256,
      )
      val units = reference.units(surah, ayah)
      val words = reference.words(surah, ayah).map { word ->
        SnapshotReferenceWordData(
          index = word.index,
          offset = word.offset,
          units = word.units,
        )
      }
      Triple(activeId, units, words)
    }

    val outcome = TakeSnapshotAligner.align(
      takeId = snapshot.takeId,
      expectedTakeId = expectedTakeId,
      snapshotIdentity = SnapshotModelIdentity(
        modelId = snapshot.modelId,
        modelBuild = snapshot.modelBuild,
        calibrationSha256 = snapshot.calibrationSha256,
      ),
      activeIdentity = activeIdentity,
      timingHead = timingHeadData,
      missingHeads = snapshot.missingHeads,
      surah = surah,
      ayah = ayah,
      referenceUnits = referenceUnits,
      referenceWords = referenceWords,
    )

    return when (outcome) {
      is SnapshotAlignmentOutcome.Failure -> throw EngineOperationException(
        mapOf("code" to outcome.code, "message" to outcome.message),
      )
      is SnapshotAlignmentOutcome.Success -> {
        val aligned = outcome.result
        val alignment = aligned.alignment
        val modelDurationMs = alignment.frameCount.toLong() * alignment.frameMs.toLong()
        val audioDurationMs = snapshot.audioDurationMs
        val lastAlignedWordEndMs = alignment.wordTimings.lastOrNull()?.endMs ?: 0
        val withinAudioDuration = audioDurationMs?.let { lastAlignedWordEndMs.toLong() <= it }
        val map = HashMap<String, Any?>()
        map["takeId"] = aligned.takeId
        map["surah"] = aligned.surah
        map["ayah"] = aligned.ayah
        map["frameCount"] = alignment.frameCount
        map["frameMs"] = alignment.frameMs
        map["durationMs"] = modelDurationMs
        map["modelDurationMs"] = modelDurationMs
        map["audioDurationMs"] = audioDurationMs
        map["lastAlignedWordEndMs"] = lastAlignedWordEndMs
        map["withinAudioDuration"] = withinAudioDuration
        map["timingClasses"] = aligned.timingClasses
        map["totalScore"] = alignment.totalScore
        map["averageFrameScore"] = alignment.averageFrameScore
        map["alignDurationMs"] = aligned.alignDurationMs
        map["acousticUnitCount"] = alignment.diagnostics.acousticUnitCount
        map["stateCount"] = alignment.diagnostics.stateCount
        map["dpCellCount"] = alignment.diagnostics.dpCellCount
        map["backpointerBytes"] = alignment.diagnostics.backpointerBytes
        map["wordTimings"] = alignment.wordTimings.map { wt ->
          mapOf(
            "wordIndex" to wt.wordIndex,
            "startFrame" to wt.startFrame,
            "endFrameExclusive" to wt.endFrameExclusive,
            "startMs" to wt.startMs,
            "endMs" to wt.endMs,
            "durationMs" to wt.durationMs,
            "unitCount" to wt.unitCount,
          )
        }
        if (includeUnits) {
          map["unitTimings"] = alignment.unitTimings.map { ut ->
            mapOf(
              "wordIndex" to ut.wordIndex,
              "unitIndex" to ut.unitIndex,
              "tokenId" to ut.tokenId,
              "startFrame" to ut.startFrame,
              "endFrameExclusive" to ut.endFrameExclusive,
              "startMs" to ut.startMs,
              "endMs" to ut.endMs,
            )
          }
        }
        map
      }
    }
  }

  private val experimentStoreLock = Any()
  @Volatile private var cachedExperimentStore: WholeTakeExperimentStore? = null

  private fun experimentStore(): WholeTakeExperimentStore {
    cachedExperimentStore?.let { return it }
    synchronized(experimentStoreLock) {
      cachedExperimentStore?.let { return it }
      val store = WholeTakeExperimentStore(File(appContextSafe.filesDir, "tajweed_experiments"))
      cachedExperimentStore = store
      return store
    }
  }

  private suspend fun analyzeWholeTakeInternal(options: Map<String, Any?>?): Map<String, Any?> {
    val surah = WholeTakeOptionsParser.toStrictInt(options?.get("surah"))
    val ayah = WholeTakeOptionsParser.toStrictInt(options?.get("ayah"))
    val expectedTakeId = if (options?.get("takeId") != null) {
      WholeTakeOptionsParser.toStrictLong(options["takeId"])
        ?: throw EngineOperationException(
          mapOf("code" to "invalid_arguments", "message" to "takeId must be an integer when provided."),
        )
    } else {
      null
    }
    val saveToLog = when (val rawSave = options?.get("saveToLog")) {
      null -> true
      is Boolean -> rawSave
      else -> throw EngineOperationException(
        mapOf("code" to "invalid_arguments", "message" to "saveToLog must be a boolean when provided."),
      )
    }
    val bankId = when (val rawBankId = options?.get("bankId")) {
      null -> CandidateBankConfig.DEFAULT_BANK_ID
      is String -> rawBankId.trim().takeIf { it.isNotEmpty() } ?: CandidateBankConfig.DEFAULT_BANK_ID
      else -> throw EngineOperationException(
        mapOf("code" to "invalid_arguments", "message" to "bankId must be a string when provided."),
      )
    }
    val experimentConfigId = when (val rawCfgId = options?.get("experimentConfigId")) {
      null -> WholeTakeDetectionAnalyzer.DEFAULT_EXPERIMENT_CONFIG_ID
      is String -> rawCfgId.trim().takeIf { it.isNotEmpty() } ?: WholeTakeDetectionAnalyzer.DEFAULT_EXPERIMENT_CONFIG_ID
      else -> throw EngineOperationException(
        mapOf("code" to "invalid_arguments", "message" to "experimentConfigId must be a string when provided."),
      )
    }
    val autoGenerateCandidates = when (val rawAuto = options?.get("autoGenerateCandidates")) {
      null -> true
      is Boolean -> rawAuto
      else -> throw EngineOperationException(
        mapOf("code" to "invalid_arguments", "message" to "autoGenerateCandidates must be a boolean when provided."),
      )
    }

    if (surah == null || ayah == null) {
      throw EngineOperationException(
        mapOf("code" to "invalid_arguments", "message" to "surah and ayah are required."),
      )
    }
    if (surah !in 1..114 || ayah < 1) {
      throw EngineOperationException(
        mapOf("code" to "invalid_arguments", "message" to "surah must be 1..114 and ayah >= 1."),
      )
    }
    if (TajweedProcessRuntime.referenceFetchInProgress) {
      throw EngineOperationException(
        mapOf("code" to "reference_fetch_in_progress", "message" to "A Quran reference pack download is in progress."),
      )
    }

    val snapshot = TakeSnapshotStore.peek()
      ?: throw EngineOperationException(
        mapOf("code" to "snapshot_missing", "message" to "No retained take snapshot is available. Complete a take first."),
      )
    val timingHeadCopy = snapshot.head(TakeSnapshotAligner.TIMING_HEAD_NAME)
    val timingHeadData = timingHeadCopy?.let {
      SnapshotTimingHeadData(
        frameMs = it.frameMs,
        frames = it.frames,
        classes = it.classes,
        values = it.values,
      )
    }

    val parsedSubstitutions = when (val parsed = WholeTakeOptionsParser.parseSubstitutions(options?.get("substitutions"))) {
      is OptionParseResult.Success -> parsed.value
      is OptionParseResult.Failure -> throw EngineOperationException(
        mapOf("code" to "invalid_arguments", "message" to parsed.message),
      )
    }

    val requestedWrongAyahRefs = when (
      val parsed = WholeTakeOptionsParser.parseWrongAyahs(raw = options?.get("wrongAyahs"))
    ) {
      is OptionParseResult.Success -> parsed.value
      is OptionParseResult.Failure -> throw EngineOperationException(
        mapOf("code" to "invalid_arguments", "message" to parsed.message),
      )
    }

    val (activeIdentity, tokenConventions, referenceWords, wrongAyahSpecs, structuralAyahs) = TajweedProcessRuntime.engineMutex.withLock {
      val model = TajweedProcessRuntime.model
        ?: throw EngineOperationException(
          mapOf("code" to "model_not_ready", "message" to "TajweedFormer model is not ready. Call prepareModel() first."),
        )
      val reference = model.reference
        ?: throw EngineOperationException(
          mapOf("code" to "reference_unavailable", "message" to "This model build carries no reference data."),
        )
      if (!reference.isDownloaded) {
        throw EngineOperationException(
          mapOf("code" to "reference_missing", "message" to "The Quran reference pack is not on this device."),
        )
      }
      val activeId = SnapshotModelIdentity(
        modelId = model.id,
        modelBuild = model.build,
        calibrationSha256 = model.calibration?.sha256,
      )
      val tokens = model.tokens
      fun loadWords(words: List<ai.quranlab.tajweedformer.TajweedReferenceWord>): List<SnapshotReferenceWordData> =
        words.map { word ->
          SnapshotReferenceWordData(index = word.index, offset = word.offset, units = word.units)
        }
      val refWords = loadWords(reference.words(surah, ayah))
      val wrongSpecs = requestedWrongAyahRefs.map { req ->
        WrongAyahSpec(
          candidateId = req.candidateId,
          surah = req.surah,
          ayah = req.ayah,
          words = loadWords(reference.words(req.surah, req.ayah)),
          isOracleAlternative = req.isOracleAlternative,
        )
      }
      // Bank-search structural controls come only from authoritative SDK reference data:
      // same-surah neighbors (nearest first, previous before next). Only the SDK's own
      // `invalid_argument` bounds error skips an out-of-range neighbor; cancellation,
      // runtime failures, and other SDK errors propagate.
      val structural = if (autoGenerateCandidates) {
        val out = ArrayList<AuthoritativeAyahReference>()
        for (distance in 1..AuthoritativeAyahSelector.DEFAULT_NEIGHBOR_RADIUS) {
          val previous = ayah - distance
          if (previous >= 1) {
            val prevWords = readOptionalNeighborWords(reference, surah, previous)
            if (prevWords != null) {
              out.add(AuthoritativeAyahReference(surah = surah, ayah = previous, words = prevWords))
            }
          }
          val next = ayah + distance
          val nextWords = readOptionalNeighborWords(reference, surah, next)
          if (nextWords != null) {
            out.add(AuthoritativeAyahReference(surah = surah, ayah = next, words = nextWords))
          }
        }
        out
      } else {
        emptyList()
      }
      Tuple5(activeId, tokens.blank to tokens.wordBar, refWords, wrongSpecs, structural)
    }

    val bank = CandidateBankConfig(
      bankId = bankId,
      substitutions = parsedSubstitutions,
      wrongAyahs = wrongAyahSpecs,
      structuralReferenceAyahs = structuralAyahs,
    )

    val outcome = WholeTakeDetectionAnalyzer.analyze(
      takeId = snapshot.takeId,
      expectedTakeId = expectedTakeId,
      snapshotIdentity = SnapshotModelIdentity(
        modelId = snapshot.modelId,
        modelBuild = snapshot.modelBuild,
        calibrationSha256 = snapshot.calibrationSha256,
      ),
      activeIdentity = activeIdentity,
      timingHead = timingHeadData,
      missingHeads = snapshot.missingHeads,
      surah = surah,
      ayah = ayah,
      referenceWords = referenceWords,
      blankToken = tokenConventions.first,
      wordBarToken = tokenConventions.second,
      bank = bank,
      experimentConfigId = experimentConfigId,
      sessionId = snapshot.sessionId ?: TajweedProcessRuntime.processSessionId,
      decodedTokens = snapshot.decodedTokens.map { tok ->
        DecodedAcousticToken(
          id = tok.id,
          firstMs = tok.firstMs,
          lastMs = tok.lastMs,
          confidence = tok.confidence,
        )
      },
    )

    return when (outcome) {
      is WholeTakeAnalysisOutcome.Failure -> throw EngineOperationException(
        mapOf("code" to outcome.code, "message" to outcome.message),
      )
      is WholeTakeAnalysisOutcome.Success -> {
        val res = outcome.result
        val storeSummary = if (saveToLog) {
          val line = WholeTakeDetectionAnalyzer.toJsonLine(res)
          experimentStore().append(line)
        } else {
          experimentStore().summary()
        }
        mapOf(
          "scoringVersion" to res.scoringVersion,
          "experimentConfigId" to res.experimentConfigId,
          "recordId" to res.recordId,
          "sessionId" to res.sessionId,
          "takeKey" to res.takeKey,
          "takeId" to res.takeId,
          "surah" to res.surah,
          "ayah" to res.ayah,
          "sdkWordCount" to res.sdkWordCount,
          "bankId" to res.bankId,
          "frameCount" to res.frameCount,
          "classCount" to res.classCount,
          "frameMs" to res.frameMs,
          "blankToken" to res.blankToken,
          "wordBarToken" to res.wordBarToken,
          "deduplicatedCount" to res.deduplicatedCount,
          "normalization" to mapOf(
            "normalized" to res.normalization.normalized,
            "maxAbsRowSumError" to res.normalization.maxAbsRowSumError,
            "tolerance" to res.normalization.tolerance,
            "scoreScaleLabel" to res.normalization.scoreScaleLabel,
          ),
          "reference" to mapOf(
            "validPath" to res.reference.validPath,
            "failureCode" to res.reference.failureCode,
            "failureMessage" to res.reference.failureMessage,
            "tokenCount" to res.reference.tokenCount,
            "forwardLogScore" to res.reference.forwardLogScore,
            "viterbiLogScore" to res.reference.viterbiLogScore,
          ),
          "familyResults" to res.familyResults.map { fam ->
            mapOf(
              "family" to fam.family.name,
              "bankSearchScore" to fam.bankSearchScore,
              "bestCandidateId" to fam.bestCandidateId,
              "bestSdkWordIndex" to fam.bestSdkWordIndex,
              "validCandidates" to fam.validCandidates,
              "invalidCandidates" to fam.invalidCandidates,
              "totalCandidates" to fam.totalCandidates,
            )
          },
          "oracleResults" to res.oracleResults.map(WholeTakeDetectionAnalyzer::candidateToWireMap),
          "candidates" to res.candidates.map(WholeTakeDetectionAnalyzer::candidateToWireMap),
          "decoderHypothesis" to res.decoderHypothesis?.let { dh ->
            DecoderHypothesisAnalyzer.toWireMap(dh, res.recordId, res.surah, res.ayah)
          },
          "logSummary" to mapOf(
            "path" to storeSummary.path,
            "lineCount" to storeSummary.lineCount,
            "bytes" to storeSummary.bytes,
          ),
        )
      }
    }
  }

  private data class Tuple4<A, B, C, D>(val first: A, val second: B, val third: C, val fourth: D)
  private data class Tuple5<A, B, C, D, E>(val first: A, val second: B, val third: C, val fourth: D, val fifth: E)

  private fun readOptionalNeighborWords(
    reference: TajweedReference,
    surah: Int,
    ayah: Int,
  ): List<SnapshotReferenceWordData>? = try {
    reference.words(surah, ayah).map { word ->
      SnapshotReferenceWordData(index = word.index, offset = word.offset, units = word.units)
    }
  } catch (err: TajweedError) {
    if (err.code == "invalid_argument") {
      null
    } else {
      throw err
    }
  }

  private fun referenceInfoNotReady(reason: String, tokensSha256: String?): Map<String, Any?> = mapOf(
    "available" to false,
    "reason" to reason,
    "isDownloaded" to false,
    "names" to emptyList<String>(),
    "tokensSha256" to tokensSha256,
    "readError" to null,
  )

  /**
   * M0 diagnostics: the model's token vocabulary. 38 short names, so it crosses the bridge once per status read.
   */
  private fun tokensMap(model: TajweedModel?): Map<String, Any?>? {
    val tokens = model?.tokens ?: return null
    return mapOf(
      "count" to tokens.count,
      "blank" to tokens.blank,
      "wordBar" to tokens.wordBar,
      "names" to tokens.names,
    )
  }

  /**
   * M0 diagnostics: the calibration's identity and per-class status. Thresholds are included because they prove the
   * file parsed; they are data for native code and are never applied from TypeScript.
   */
  private fun calibrationMap(model: TajweedModel?): Map<String, Any?>? {
    val calibration = model?.calibration ?: return null
    val context = model.defaultContext
    val classes = calibration.classes
    val presets = calibration.presets
    return mapOf(
      "sha256" to calibration.sha256,
      "format" to calibration.format,
      "modelId" to calibration.modelId,
      "tokensSha256" to calibration.tokensSha256,
      "defaultContext" to calibration.defaultContext,
      "defaultPreset" to calibration.defaultPreset,
      "contexts" to calibration.contexts,
      "classes" to classes,
      "presets" to presets,
      "classStatus" to classes.associateWith { siteClass -> calibration.status(context, siteClass) },
      "thresholds" to classes.associateWith { siteClass ->
        presets.associateWith { preset -> calibration.threshold(context, siteClass, preset) }
      },
    )
  }

  /** M0 diagnostics: whether an ayah's reference units are on the device. Cheap (a stored-file check), never a fetch. */
  private fun referenceDownloaded(model: TajweedModel?): Boolean {
    val reference = model?.reference ?: return false
    return try {
      reference.isDownloaded
    } catch (_: Throwable) {
      false
    }
  }

  private fun buildStatusMap(
    progressDoneBytes: Long? = null,
    progressTotalBytes: Long? = null,
    message: String? = null,
  ): Map<String, Any?> {
    val model = TajweedProcessRuntime.model
    val sampleClips = model?.sampleClips?.map { clip ->
      mapOf(
        "name" to clip.name,
        "kind" to clip.kind,
        "durationMs" to clip.durationMs,
      )
    } ?: emptyList<Map<String, Any?>>()

    return mapOf(
      "state" to TajweedProcessRuntime.state.wireName,
      "keyConfigured" to hasConfiguredKey(),
      "modelReady" to (model != null),
      "modelId" to model?.id,
      "modelVersion" to model?.version,
      "modelBuild" to model?.build,
      "defaultContext" to model?.defaultContext,
      "contexts" to (model?.contexts ?: emptyList<String>()),
      "chunkMs" to model?.chunkMs(),
      "backend" to model?.backend?.let(::mapBackend),
      "isListening" to (TajweedProcessRuntime.coordinator.activeTake != null),
      "activeTakeId" to TajweedProcessRuntime.coordinator.activeTake?.token,
      "tokens" to tokensMap(model),
      "calibration" to calibrationMap(model),
      "referenceDownloaded" to referenceDownloaded(model),
      "referenceFetchInProgress" to TajweedProcessRuntime.referenceFetchInProgress,
      "snapshotRetainedBytes" to TakeSnapshotStore.peek()?.byteCount,
      "sampleClips" to sampleClips,
      "progressDoneBytes" to progressDoneBytes,
      "progressTotalBytes" to progressTotalBytes,
      "message" to message,
      "lastError" to TajweedProcessRuntime.lastError,
    )
  }

  private fun emitEngineState(
    progressDoneBytes: Long? = null,
    progressTotalBytes: Long? = null,
    message: String? = null,
  ) {
    sendEvent(
      "onEngineState",
      buildStatusMap(
        progressDoneBytes = progressDoneBytes,
        progressTotalBytes = progressTotalBytes,
        message = message,
      ),
    )
  }

  private fun emitRecognitionChunk(
    takeId: Long,
    segmentIndex: Int,
    chunk: TajweedChunk,
    settledCount: Int,
    newlySettledTokens: List<TajweedToken>,
    tentativeTokens: List<TajweedToken>,
  ) {
    val payload = LinkedHashMap<String, Any?>(11)
    payload["takeId"] = takeId
    payload["segmentIndex"] = segmentIndex
    payload["index"] = chunk.index
    payload["startMs"] = chunk.startMs
    payload["endMs"] = chunk.endMs
    payload["speech"] = chunk.speech
    payload["isFinal"] = chunk.decoded.isFinal
    payload["settledCount"] = settledCount
    payload["newlySettledTokens"] = mapTokens(newlySettledTokens)
    payload["tentativeTokens"] = mapTokens(tentativeTokens)
    payload["text"] = chunk.decoded.text
    sendEvent("onRecognitionChunk", payload)
  }

  private fun emitEngineError(errorMap: Map<String, Any?>) {
    sendEvent("onEngineError", errorMap)
  }

  private fun buildTailSignature(tokens: List<TajweedToken>): String {
    if (tokens.isEmpty()) return ""
    val sb = StringBuilder(tokens.size * 12)
    for (t in tokens) {
      sb.append(t.id).append(':').append(t.lastMs).append('|')
    }
    return sb.toString()
  }

  private fun mapTokens(tokens: List<TajweedToken>): List<Map<String, Any?>> {
    val mapped = ArrayList<Map<String, Any?>>(tokens.size)
    for (token in tokens) {
      mapped.add(mapToken(token))
    }
    return mapped
  }

  private fun mapToken(token: TajweedToken): Map<String, Any?> {
    val mapped = LinkedHashMap<String, Any?>(6)
    mapped["id"] = token.id
    mapped["name"] = token.name
    mapped["firstMs"] = token.firstMs
    mapped["peakMs"] = token.peakMs
    mapped["lastMs"] = token.lastMs
    mapped["confidence"] = token.confidence.toDouble()
    return mapped
  }

  private fun mapBackend(backend: TajweedBackend): Map<String, Any?> = mapOf(
    "kind" to backend.kind.name,
    "name" to backend.name,
    "stage" to backend.stage.name,
    "reason" to backend.reason,
  )

  private fun mapTajweedError(err: TajweedError): Map<String, Any?> {
    val causeMap = err.errorCause?.let { c ->
      mapOf(
        "stage" to c.stage,
        "reason" to c.reason,
        "httpStatus" to c.httpStatus,
        "errorName" to c.errorName,
        "errorCode" to c.errorCode,
        "needs" to c.needs,
      )
    }
    return mapOf(
      "code" to err.code,
      "message" to (err.message ?: err.code),
      "fix" to err.fix,
      "docs" to err.docs,
      "cause" to causeMap,
    )
  }

  private fun mapUnexpectedError(code: String, err: Throwable): Map<String, Any?> = mapOf(
    "code" to code,
    "message" to (err.message ?: code),
    "fix" to "",
    "docs" to "https://sdk.quranlab.ai/docs/errors",
    "cause" to null,
  )
}
