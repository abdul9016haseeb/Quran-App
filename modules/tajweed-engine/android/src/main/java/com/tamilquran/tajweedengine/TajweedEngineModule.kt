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
import android.content.Context
import android.os.SystemClock
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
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
) : Exception(errorMap["message"] as? String ?: "engine_error", cause)

private object TajweedProcessRuntime {
  val engineMutex = Mutex()
  val sessionMutex = Mutex()
  val sessionCounter = AtomicLong(0L)

  @Volatile var client: TajweedClient? = null
  @Volatile var model: TajweedModel? = null
  @Volatile var state: EngineLifecycleState = EngineLifecycleState.NOT_INITIALIZED
  @Volatile var lastError: Map<String, Any?>? = null

  @Volatile var activeSession: TajweedSession? = null
  @Volatile var activeSessionToken: Long = 0L
  @Volatile var activeSessionContext: String? = null
  @Volatile var activeSampleAudio: Boolean = false
  @Volatile var referenceFetchInProgress: Boolean = false
  @Volatile var activeCompletionSent: AtomicBoolean = AtomicBoolean(false)
  @Volatile var activeLatestText: String = ""
  @Volatile var activeLatestSettled: Int = 0
  @Volatile var activeLatestEndMs: Long = 0L
  val activeJobs = mutableListOf<Job>()

  private const val MAX_EXPECTED_CANCELLATIONS = 8
  private val expectedCancellations = LinkedHashMap<Long, ExpectedCancellation>()

  fun markExpectedCancellation(
    token: Long,
    reason: String,
    finalText: String,
    settledCount: Int,
    durationMs: Long,
    backend: TajweedBackend?,
  ): ExpectedCancellation {
    val entry = ExpectedCancellation(reason, finalText, settledCount, durationMs, backend)
    synchronized(expectedCancellations) {
      expectedCancellations[token] = entry
      while (expectedCancellations.size > MAX_EXPECTED_CANCELLATIONS) {
        val oldestKey = expectedCancellations.keys.firstOrNull() ?: break
        expectedCancellations.remove(oldestKey)
      }
    }
    return entry
  }

  fun getExpectedCancellation(token: Long): ExpectedCancellation? =
    synchronized(expectedCancellations) { expectedCancellations[token] }
}

private data class ExpectedCancellation(
  val reason: String,
  val finalText: String,
  val settledCount: Int,
  val durationMs: Long,
  val backend: TajweedBackend?,
)

class TajweedEngineModule : Module() {
  private val moduleScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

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
          TajweedProcessRuntime.sessionMutex.withLock {
            cancelActiveSessionLocked(reason = "CANCELLED")
          }
          TakeSnapshotStore.clear()
          TajweedProcessRuntime.engineMutex.withLock {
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
      val sessionSnapshot = TajweedProcessRuntime.activeSession
      val tokenSnapshot = TajweedProcessRuntime.activeSessionToken
      if (sessionSnapshot != null && !TajweedProcessRuntime.activeSampleAudio && tokenSnapshot != 0L) {
        val backend = try {
          sessionSnapshot.backend
        } catch (_: Throwable) {
          null
        }
        TajweedProcessRuntime.markExpectedCancellation(
          token = tokenSnapshot,
          reason = "BACKGROUND",
          finalText = TajweedProcessRuntime.activeLatestText,
          settledCount = TajweedProcessRuntime.activeLatestSettled,
          durationMs = TajweedProcessRuntime.activeLatestEndMs,
          backend = backend,
        )
      }
      val client = TajweedProcessRuntime.client ?: TajweedClient.current
      client?.background()
      // SDK stops an active microphone listen() session on background; ensure cleanup and
      // never auto-restart when returning to foreground.
      if (sessionSnapshot != null && !TajweedProcessRuntime.activeSampleAudio) {
        moduleScope.launch {
          TajweedProcessRuntime.sessionMutex.withLock {
            if (TajweedProcessRuntime.activeSession != null && !TajweedProcessRuntime.activeSampleAudio) {
              cancelActiveSessionLocked(reason = "BACKGROUND")
            }
          }
        }
      }
    }

    OnActivityEntersForeground {
      val client = TajweedProcessRuntime.client ?: TajweedClient.current
      client?.foreground()
    }

    OnDestroy {
      val session = TajweedProcessRuntime.activeSession
      val token = TajweedProcessRuntime.activeSessionToken
      if (session != null) {
        if (token != 0L) {
          TajweedProcessRuntime.markExpectedCancellation(
            token = token,
            reason = "CANCELLED",
            finalText = TajweedProcessRuntime.activeLatestText,
            settledCount = TajweedProcessRuntime.activeLatestSettled,
            durationMs = TajweedProcessRuntime.activeLatestEndMs,
            backend = null,
          )
        }
        try {
          session.cancel()
        } catch (_: Throwable) {
        }
      }
      clearActiveSessionLocked()
      TakeSnapshotStore.clear()
      moduleScope.cancel()
    }
  }

  private fun hasConfiguredKey(): Boolean = BuildConfig.QURANLAB_KEY.trim().isNotEmpty()

  private fun handleOperationFailure(
    promise: Promise,
    err: Throwable,
    fallbackCode: String,
    updateEngineStateToError: Boolean,
  ) {
    val mapped = when (err) {
      is EngineOperationException -> err.errorMap
      is TajweedError -> mapTajweedError(err)
      else -> mapUnexpectedError(fallbackCode, err)
    }
    val code = (mapped["code"] as? String) ?: fallbackCode
    val message = (mapped["message"] as? String) ?: code

    TajweedProcessRuntime.lastError = mapped
    if (updateEngineStateToError) {
      TajweedProcessRuntime.state = EngineLifecycleState.ERROR
      emitEngineState(message = message)
    }
    emitEngineError(mapped)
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
      if (TajweedProcessRuntime.activeSession != null) {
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

      if (TajweedProcessRuntime.activeSession != null) {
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

      val session = if (sampleClip != null) {
        model.listen(sampleClip, sessionOptions)
      } else {
        model.listen(sessionOptions)
      }

      val token = TajweedProcessRuntime.sessionCounter.incrementAndGet()
      val completionSent = AtomicBoolean(false)
      TajweedProcessRuntime.activeSession = session
      TajweedProcessRuntime.activeSessionToken = token
      TajweedProcessRuntime.activeSessionContext = contextName
      TajweedProcessRuntime.activeSampleAudio = sampleClip != null
      TajweedProcessRuntime.activeCompletionSent = completionSent
      TajweedProcessRuntime.activeLatestText = ""
      TajweedProcessRuntime.activeLatestSettled = 0
      TajweedProcessRuntime.activeLatestEndMs = 0L

      val chunksJob = moduleScope.launch {
        var lastSettledCount = 0
        var lastTailSignature = ""
        var lastSpeech = false

        session.chunks
          .catch { err -> handleSessionFlowFailure(token, completionSent, err) }
          .collect { chunk ->
            if (TajweedProcessRuntime.activeSessionToken != token) return@collect

            val decoded = chunk.decoded
            val tokens = decoded.tokens
            val settledCount = decoded.settled.coerceIn(0, tokens.size)

            TajweedProcessRuntime.activeLatestText = decoded.text
            TajweedProcessRuntime.activeLatestSettled = settledCount
            TajweedProcessRuntime.activeLatestEndMs = chunk.endMs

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
              chunk = chunk,
              settledCount = settledCount,
              newlySettledTokens = newlySettled,
              tentativeTokens = tailTokens,
            )
          }
      }

      val eventsJob = moduleScope.launch {
        session.events
          .catch { err -> handleSessionFlowFailure(token, completionSent, err) }
          .collect { event ->
            if (event !is TajweedEvent.Ended) return@collect

            TajweedProcessRuntime.sessionMutex.withLock {
              if (TajweedProcessRuntime.activeSessionToken != token) {
                return@withLock
              }
              val expected = TajweedProcessRuntime.getExpectedCancellation(token)
              val eventError = event.error
              if (
                expected != null &&
                  event.reason == TajweedEvent.Ended.Reason.ERROR &&
                  (eventError == null || isCancellationError(eventError))
              ) {
                emitTakeCompletedOnce(
                  takeId = token,
                  completionSent = completionSent,
                  reason = expected.reason,
                  finalText = expected.finalText,
                  settledCount = expected.settledCount,
                  durationMs = expected.durationMs,
                  backend = expected.backend ?: session.backend,
                )
                clearActiveSessionIfMatchingLocked(token)
                return@withLock
              }

              if (event.reason == TajweedEvent.Ended.Reason.ERROR && eventError != null) {
                val mapped = mapTajweedError(eventError)
                TajweedProcessRuntime.lastError = mapped
                emitEngineError(mapped)
              }
              emitTakeCompletedOnce(
                takeId = token,
                completionSent = completionSent,
                reason = event.reason.name,
                finalText = TajweedProcessRuntime.activeLatestText,
                settledCount = TajweedProcessRuntime.activeLatestSettled,
                durationMs = TajweedProcessRuntime.activeLatestEndMs,
                backend = session.backend,
              )
              clearActiveSessionIfMatchingLocked(token)
            }
          }
      }

      synchronized(TajweedProcessRuntime.activeJobs) {
        TajweedProcessRuntime.activeJobs.clear()
        TajweedProcessRuntime.activeJobs.add(chunksJob)
        TajweedProcessRuntime.activeJobs.add(eventsJob)
      }

      mapOf(
        "started" to true,
        "takeId" to token,
        "usingSampleClip" to (sampleClip != null),
        "sampleClipName" to sampleClip?.name,
        "backend" to mapBackend(session.backend),
      )
    }
  }

  private suspend fun stopListeningInternal(): Map<String, Any?> {
    val (session, token, completionSent) = TajweedProcessRuntime.sessionMutex.withLock {
      Triple(
        TajweedProcessRuntime.activeSession,
        TajweedProcessRuntime.activeSessionToken,
        TajweedProcessRuntime.activeCompletionSent,
      )
    }
    if (session == null) {
      return mapOf(
        "takeId" to 0L,
        "reason" to "NO_ACTIVE_SESSION",
        "finalText" to "",
        "settledCount" to 0,
        "durationMs" to 0L,
        "backend" to null,
        "snapshot" to mapOf(
          "retained" to false,
          "reason" to "no_active_session",
          "bytes" to 0L,
          "copyDurationMs" to 0L,
          "frameCount" to 0,
          "heads" to emptyList<Map<String, Any?>>(),
          "missingHeads" to emptyList<String>(),
        ),
      )
    }

    return try {
      val heads = session.finish()
      val decoded = heads.decoded()
      val finalText = decoded.text
      val settledCount = decoded.settled
      val durationMs = decoded.tokens.lastOrNull()?.lastMs ?: TajweedProcessRuntime.activeLatestEndMs
      val backend = session.backend
      // M0: keep a bounded copy of the whole-take heads. Descriptive only: nothing is aligned or judged here.
      val snapshot = captureTakeSnapshot(heads = heads, takeId = token)

      TajweedProcessRuntime.sessionMutex.withLock {
        val payload = mapOf(
          "takeId" to token,
          "reason" to "FINISHED",
          "finalText" to finalText,
          "settledCount" to settledCount,
          "durationMs" to durationMs,
          "backend" to mapBackend(backend),
          "snapshot" to snapshot,
        )
        if (TajweedProcessRuntime.activeSessionToken == token) {
          clearActiveSessionLocked()
        }
        emitTakeCompletedOnce(
          takeId = token,
          completionSent = completionSent,
          reason = "FINISHED",
          finalText = finalText,
          settledCount = settledCount,
          durationMs = durationMs,
          backend = backend,
        )
        payload
      }
    } catch (err: Throwable) {
      val expected = TajweedProcessRuntime.getExpectedCancellation(token)
      if (isCancellationError(err) && expected != null) {
        return TajweedProcessRuntime.sessionMutex.withLock {
          val latestExpected = TajweedProcessRuntime.getExpectedCancellation(token) ?: expected
          if (TajweedProcessRuntime.activeSessionToken == token) {
            clearActiveSessionLocked()
          }
          emitTakeCompletedOnce(
            takeId = token,
            completionSent = completionSent,
            reason = latestExpected.reason,
            finalText = latestExpected.finalText,
            settledCount = latestExpected.settledCount,
            durationMs = latestExpected.durationMs,
            backend = latestExpected.backend,
          )
          mapOf(
            "takeId" to token,
            "reason" to latestExpected.reason,
            "finalText" to latestExpected.finalText,
            "settledCount" to latestExpected.settledCount,
            "durationMs" to latestExpected.durationMs,
            "backend" to latestExpected.backend?.let(::mapBackend),
            "snapshot" to mapOf(
              "retained" to false,
              "reason" to "take_not_finished",
              "bytes" to 0L,
              "copyDurationMs" to 0L,
              "frameCount" to 0,
              "heads" to emptyList<Map<String, Any?>>(),
              "missingHeads" to emptyList<String>(),
            ),
          )
        }
      }
      TajweedProcessRuntime.sessionMutex.withLock {
        if (TajweedProcessRuntime.activeSessionToken == token) {
          clearActiveSessionLocked()
        }
      }
      throw err
    }
  }

  private suspend fun cancelListeningInternal(reason: String) {
    TajweedProcessRuntime.sessionMutex.withLock {
      cancelActiveSessionLocked(reason = reason)
    }
  }

  private fun cancelActiveSessionLocked(reason: String) {
    val session = TajweedProcessRuntime.activeSession ?: return
    val token = TajweedProcessRuntime.activeSessionToken
    val completionSent = TajweedProcessRuntime.activeCompletionSent
    val finalText = TajweedProcessRuntime.activeLatestText
    val settledCount = TajweedProcessRuntime.activeLatestSettled
    val durationMs = TajweedProcessRuntime.activeLatestEndMs
    val backend = try {
      session.backend
    } catch (_: Throwable) {
      null
    }
    if (token != 0L) {
      TajweedProcessRuntime.markExpectedCancellation(
        token = token,
        reason = reason,
        finalText = finalText,
        settledCount = settledCount,
        durationMs = durationMs,
        backend = backend,
      )
    }
    try {
      session.cancel()
    } catch (_: Throwable) {
    }
    clearActiveSessionLocked()
    emitTakeCompletedOnce(
      takeId = token,
      completionSent = completionSent,
      reason = reason,
      finalText = finalText,
      settledCount = settledCount,
      durationMs = durationMs,
      backend = backend,
    )
  }

  private suspend fun handleSessionFlowFailure(
    token: Long,
    completionSent: AtomicBoolean,
    err: Throwable,
  ) {
    if (err is CancellationException) return
    val expected = TajweedProcessRuntime.getExpectedCancellation(token)
    if (isCancellationError(err) && expected != null) {
      TajweedProcessRuntime.sessionMutex.withLock {
        val latestExpected = TajweedProcessRuntime.getExpectedCancellation(token) ?: expected
        emitTakeCompletedOnce(
          takeId = token,
          completionSent = completionSent,
          reason = latestExpected.reason,
          finalText = latestExpected.finalText,
          settledCount = latestExpected.settledCount,
          durationMs = latestExpected.durationMs,
          backend = latestExpected.backend,
        )
        clearActiveSessionIfMatchingLocked(token)
      }
      return
    }
    if (err is TajweedError) {
      val mapped = mapTajweedError(err)
      TajweedProcessRuntime.lastError = mapped
      emitEngineError(mapped)
    }
  }

  private fun isCancellationError(err: Throwable): Boolean =
    err is CancellationException || (err is TajweedError && err.code == "cancelled")

  private fun clearActiveSessionIfMatchingLocked(token: Long) {
    if (TajweedProcessRuntime.activeSessionToken == token) {
      clearActiveSessionLocked()
    }
  }

  private fun clearActiveSessionLocked() {
    TajweedProcessRuntime.activeSession = null
    TajweedProcessRuntime.activeSampleAudio = false
    TajweedProcessRuntime.activeSessionContext = null
    TajweedProcessRuntime.activeLatestText = ""
    TajweedProcessRuntime.activeLatestSettled = 0
    TajweedProcessRuntime.activeLatestEndMs = 0L
    synchronized(TajweedProcessRuntime.activeJobs) {
      TajweedProcessRuntime.activeJobs.forEach { it.cancel() }
      TajweedProcessRuntime.activeJobs.clear()
    }
  }

  private fun emitTakeCompletedOnce(
    takeId: Long,
    completionSent: AtomicBoolean,
    reason: String,
    finalText: String,
    settledCount: Int,
    durationMs: Long,
    backend: TajweedBackend?,
  ) {
    if (completionSent.compareAndSet(false, true)) {
      sendEvent(
        "onTakeCompleted",
        mapOf(
          "takeId" to takeId,
          "reason" to reason,
          "finalText" to finalText,
          "settledCount" to settledCount,
          "durationMs" to durationMs,
          "backend" to backend?.let(::mapBackend),
        ),
      )
    }
  }

  /**
   * M0: copies the retained heads into the bounded store and returns a small wire map for diagnostics. Never aligned,
   * never scored. A take too large for [TakeSnapshot.MAX_RETAINED_BYTES] is measured and dropped.
   */
  private fun captureTakeSnapshot(
    heads: TajweedHeads,
    takeId: Long,
  ): Map<String, Any?> {
    val model = TajweedProcessRuntime.model
    val capture = try {
      TakeSnapshot.capture(
        heads = heads,
        takeId = takeId,
        modelId = model?.id,
        modelBuild = model?.build,
        calibrationSha256 = model?.calibration?.sha256,
        requestedContext = TajweedProcessRuntime.activeSessionContext,
        modelDefaultContext = model?.defaultContext,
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
      "isListening" to (TajweedProcessRuntime.activeSession != null),
      "activeTakeId" to TajweedProcessRuntime.activeSessionToken.takeIf {
        TajweedProcessRuntime.activeSession != null
      },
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
    chunk: TajweedChunk,
    settledCount: Int,
    newlySettledTokens: List<TajweedToken>,
    tentativeTokens: List<TajweedToken>,
  ) {
    sendEvent(
      "onRecognitionChunk",
      mapOf(
        "takeId" to takeId,
        "index" to chunk.index,
        "startMs" to chunk.startMs,
        "endMs" to chunk.endMs,
        "speech" to chunk.speech,
        "isFinal" to chunk.decoded.isFinal,
        "settledCount" to settledCount,
        "newlySettledTokens" to newlySettledTokens.map(::mapToken),
        "tentativeTokens" to tentativeTokens.map(::mapToken),
        "text" to chunk.decoded.text,
      ),
    )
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

  private fun mapToken(token: TajweedToken): Map<String, Any?> = mapOf(
    "id" to token.id,
    "name" to token.name,
    "firstMs" to token.firstMs,
    "peakMs" to token.peakMs,
    "lastMs" to token.lastMs,
    "confidence" to token.confidence.toDouble(),
  )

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
