package com.tamilquran.openquranasr

import ai.onnxruntime.OnnxJavaType
import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtException
import ai.onnxruntime.OrtSession
import ai.onnxruntime.TensorInfo
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Debug
import android.os.SystemClock
import android.provider.OpenableColumns
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import java.nio.FloatBuffer
import java.nio.LongBuffer

private const val SIDE_LOAD_SUBDIR = "open-quran-asr"
private const val PICK_FILE_REQUEST_CODE = 42107

private object OpenAsrProcessState {
  // Serializes load/unload operations only; status polling never acquires this lock.
  val sessionLoadMutex = Mutex()
  val ortEnv: OrtEnvironment by lazy { OrtEnvironment.getEnvironment() }

  val lifecycle = SessionLifecycleController<OrtSession, LoadedVocab, OrtSession.RunOptions>(
    terminateRunOptions = { opts -> opts.setTerminate(true) },
    closeRunOptions = { opts -> opts.close() },
    closeSession = { session -> session.close() },
  )
}

class OpenQuranAsrModule : Module() {
  private val ioScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
  private val inferenceScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
  private var pendingPicker: Pair<String, CompletableDeferred<Map<String, Any?>?>>? = null

  private val appContextSafe: Context
    get() = appContext.reactContext?.applicationContext
      ?: throw IllegalStateException("React application context is unavailable")

  override fun definition() = ModuleDefinition {
    Name("OpenQuranAsr")

    AsyncFunction("getStorageInventoryAsync") { promise: Promise ->
      ioScope.launch {
        try {
          promise.resolve(collectStorageInventory())
        } catch (err: Throwable) {
          promise.reject("inventory_failed", err.message ?: "Failed to list side-load files", err)
        }
      }
    }

    // Lock-free: reads volatile snapshot directly so UI status polling never stalls behind inference.
    AsyncFunction("getModelStatusAsync") { promise: Promise ->
      promise.resolve(buildStatusMap(OpenAsrProcessState.lifecycle.snapshot))
    }

    AsyncFunction("loadModelAsync") { options: Map<String, Any?>, promise: Promise ->
      inferenceScope.launch {
        try {
          val modelPath = (options["modelPath"] as? String)?.trim().orEmpty()
          val vocabPath = (options["vocabPath"] as? String)?.trim().orEmpty()
          if (modelPath.isEmpty() || vocabPath.isEmpty()) {
            throw IllegalArgumentException("Both modelPath and vocabPath are required.")
          }
          val addedTokensPath = (options["addedTokensPath"] as? String)?.trim()?.takeIf { it.isNotEmpty() }
          val preprocessorConfigPath = (options["preprocessorConfigPath"] as? String)?.trim()?.takeIf { it.isNotEmpty() }
          val rawNormalize = options["normalizeAudio"]
          if (rawNormalize != null && rawNormalize !is Boolean) {
            throw IllegalArgumentException("normalizeAudio option must be a boolean")
          }
          val explicitNormalizeAudio = rawNormalize as? Boolean
          val threads = ((options["numThreads"] as? Number)?.toInt() ?: 4).coerceIn(1, 8)
          val useXnnpack = (options["useXnnpack"] as? Boolean) ?: false
          val ctcBlankId = (options["ctcBlankId"] as? Number)?.toInt()
          val legacyBlankId = (options["blankId"] as? Number)?.toInt()
          if (ctcBlankId != null && legacyBlankId != null && ctcBlankId != legacyBlankId) {
            throw IllegalArgumentException(
              "Contradictory blank ID options: ctcBlankId=$ctcBlankId != blankId=$legacyBlankId",
            )
          }
          val explicitBlank = ctcBlankId ?: legacyBlankId
          val expectedOutputDim = (options["expectedOutputDim"] as? Number)?.toInt()

          val status = loadModelInternal(
            modelPath = modelPath,
            vocabPath = vocabPath,
            addedTokensPath = addedTokensPath,
            preprocessorConfigPath = preprocessorConfigPath,
            explicitNormalizeAudio = explicitNormalizeAudio,
            numThreads = threads,
            useXnnpack = useXnnpack,
            explicitBlankId = explicitBlank,
            expectedOutputDim = expectedOutputDim,
          )
          promise.resolve(status)
        } catch (err: Throwable) {
          promise.reject("model_load_failed", err.message ?: "Failed to load ONNX model", err)
        }
      }
    }

    AsyncFunction("unloadModelAsync") { promise: Promise ->
      inferenceScope.launch {
        try {
          val nextSnapshot = OpenAsrProcessState.sessionLoadMutex.withLock {
            OpenAsrProcessState.lifecycle.unloadOrDestroy()
          }
          promise.resolve(buildStatusMap(nextSnapshot))
        } catch (err: Throwable) {
          promise.reject("unload_failed", err.message ?: "Failed to unload ONNX session", err)
        }
      }
    }

    AsyncFunction("cancelInferenceAsync") { promise: Promise ->
      promise.resolve(OpenAsrProcessState.lifecycle.cancelActiveInference())
    }

    AsyncFunction("transcribeWavFileAsync") { options: Map<String, Any?>, promise: Promise ->
      inferenceScope.launch {
        try {
          val wavPath = (options["wavPath"] as? String)?.trim().orEmpty()
          if (wavPath.isEmpty()) {
            throw IllegalArgumentException("wavPath is required.")
          }
          val result = transcribeWavInternal(wavPath)
          promise.resolve(result)
        } catch (err: InferenceCancelledException) {
          promise.reject("inference_cancelled", err.message ?: "Inference cancelled", err)
        } catch (err: Throwable) {
          promise.reject("transcribe_failed", err.message ?: "Local ONNX inference failed", err)
        }
      }
    }

    AsyncFunction("importLocalFileAsync") { kind: String, promise: Promise ->
      ioScope.launch {
        try {
          val imported = launchDocumentPicker(kind)
          promise.resolve(imported)
        } catch (err: Throwable) {
          promise.reject("import_failed", err.message ?: "Failed to import local file", err)
        }
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != PICK_FILE_REQUEST_CODE) return@OnActivityResult
      val active = pendingPicker ?: return@OnActivityResult
      pendingPicker = null
      val (kind, deferred) = active

      val uri: Uri? = if (payload.resultCode == Activity.RESULT_OK) payload.data?.data else null
      if (uri == null) {
        deferred.complete(null)
        return@OnActivityResult
      }

      ioScope.launch {
        try {
          val copied = copyUriToInternalDir(uri, kind)
          deferred.complete(copied)
        } catch (err: Throwable) {
          deferred.completeExceptionally(err)
        }
      }
    }

    OnActivityEntersBackground {
      OpenAsrProcessState.lifecycle.cancelActiveInference()
    }

    OnDestroy {
      pendingPicker?.second?.complete(null)
      pendingPicker = null
      // Safe unload: terminates in-flight RunOptions if active and defers session.close() until idle.
      OpenAsrProcessState.lifecycle.unloadOrDestroy()
      ioScope.cancel()
      inferenceScope.cancel()
    }
  }

  private fun collectStorageInventory(): Map<String, Any?> {
    val ctx = appContextSafe
    val extDir = ctx.getExternalFilesDir(SIDE_LOAD_SUBDIR)?.apply { mkdirs() }
    val intDir = File(ctx.filesDir, SIDE_LOAD_SUBDIR).apply { mkdirs() }

    val entries = mutableListOf<Map<String, Any?>>()
    listOfNotNull(extDir, intDir).forEach { dir ->
      dir.listFiles()
        ?.filter { it.isFile }
        ?.sortedBy { it.name.lowercase() }
        ?.forEach { f ->
          entries.add(
            mapOf(
              "name" to f.name,
              "path" to f.absolutePath,
              "sizeBytes" to f.length(),
              "kind" to classifyFileKind(f.name),
            ),
          )
        }
    }

    return mapOf(
      "externalDir" to extDir?.absolutePath,
      "internalDir" to intDir.absolutePath,
      "files" to entries,
    )
  }

  private fun classifyFileKind(name: String): String {
    val lower = name.lowercase()
    return when {
      lower.endsWith(".onnx") -> "model"
      lower in setOf(
        "added_tokens.json",
        "preprocessor_config.json",
        "config.json",
        "tokenizer_config.json",
        "special_tokens_map.json",
      ) -> "other"
      lower.endsWith(".json") || lower.endsWith(".txt") -> "vocab"
      lower.endsWith(".wav") -> "audio"
      else -> "other"
    }
  }

  private suspend fun loadModelInternal(
    modelPath: String,
    vocabPath: String,
    addedTokensPath: String?,
    preprocessorConfigPath: String?,
    explicitNormalizeAudio: Boolean?,
    numThreads: Int,
    useXnnpack: Boolean,
    explicitBlankId: Int?,
    expectedOutputDim: Int?,
  ): Map<String, Any?> = OpenAsrProcessState.sessionLoadMutex.withLock {
    OpenAsrProcessState.lifecycle.assertCanLoadModel()

    val modelFile = File(modelPath)
    if (!modelFile.exists() || !modelFile.isFile) {
      throw IllegalArgumentException("ONNX model file not found: $modelPath")
    }
    val vocabFile = File(vocabPath)
    val addedTokensFile = addedTokensPath?.let { File(it) }
    val loadedVocab = CtcDecoder.loadVocab(vocabFile, explicitBlankId, addedTokensFile)
    TensorContractValidator.validateModelConfiguration(loadedVocab, expectedOutputDim)
    val preprocessorConfig = PreprocessorConfigParser.resolveForModel(
      vocabFile = vocabFile,
      modelFile = modelFile,
      explicitConfigFile = preprocessorConfigPath?.let { File(it) },
      explicitNormalizeAudio = explicitNormalizeAudio,
    )

    val t0 = SystemClock.elapsedRealtime()
    val opts = OrtSession.SessionOptions().apply {
      setIntraOpNumThreads(numThreads)
      setInterOpNumThreads(1)
      setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
      if (useXnnpack) {
        addXnnpack(emptyMap())
      }
    }

    val createdSession = opts.use {
      OpenAsrProcessState.ortEnv.createSession(modelFile.absolutePath, it)
    }

    val validatedInputs: ValidatedModelInputs
    val selectedOutputName: String
    try {
      val inputDescriptors = toDescriptors(createdSession.inputInfo)
      val outputDescriptors = toDescriptors(createdSession.outputInfo)
      validatedInputs = TensorContractValidator.validateInputs(inputDescriptors)
      selectedOutputName = TensorContractValidator.selectCtcOutputName(
        outputs = outputDescriptors,
        vocabSize = loadedVocab.idToToken.size,
        loadedVocab = loadedVocab,
        expectedOutputDim = expectedOutputDim,
      )
    } catch (err: Throwable) {
      try {
        createdSession.close()
      } catch (_: Throwable) {
      }
      throw err
    }

    val loadElapsed = SystemClock.elapsedRealtime() - t0
    val nextSnapshot = AsrLifecycleSnapshot(
      loaded = true,
      isInferring = false,
      cancelRequested = false,
      closePending = false,
      modelPath = modelFile.absolutePath,
      vocabPath = vocabFile.absolutePath,
      vocabSize = loadedVocab.idToToken.size,
      blankId = loadedVocab.blankId,
      expectedOutputDim = expectedOutputDim,
      numThreads = numThreads,
      useXnnpack = useXnnpack,
      normalizeAudio = preprocessorConfig.doNormalize,
      normalizeAudioSource = preprocessorConfig.normalizeSourceKind.wireName,
      preprocessorConfigSource = preprocessorConfig.sourceKind.wireName,
      preprocessorConfigPath = preprocessorConfig.resolvedConfigPath,
      loadTimeMs = loadElapsed,
      inputNames = createdSession.inputNames.toList(),
      outputNames = createdSession.outputNames.toList(),
    )

    // Explicit ownership transfer: replaceSession guarantees closing createdSession if it throws.
    OpenAsrProcessState.lifecycle.replaceSession(
      newSession = createdSession,
      newVocab = loadedVocab,
      validatedInputs = validatedInputs,
      outputName = selectedOutputName,
      metadata = nextSnapshot,
    )

    buildStatusMap(OpenAsrProcessState.lifecycle.snapshot)
  }

  private fun toDescriptors(
    infoMap: Map<String, ai.onnxruntime.NodeInfo>,
  ): List<TensorContractDescriptor> = infoMap.map { (name, nodeInfo) ->
    val tInfo = nodeInfo.info as? TensorInfo
      ?: throw IllegalArgumentException("Non-tensor ONNX node '$name' is not supported")
    val scalarType = when (tInfo.type) {
      OnnxJavaType.FLOAT -> ModelScalarType.FLOAT
      OnnxJavaType.INT64 -> ModelScalarType.INT64
      else -> ModelScalarType.OTHER
    }
    TensorContractDescriptor(name = name, scalarType = scalarType, shape = tInfo.shape)
  }

  private fun transcribeWavInternal(wavPath: String): Map<String, Any?> {
    val lease = OpenAsrProcessState.lifecycle.acquireInferenceLease { OrtSession.RunOptions() }
    val tStartTotal = SystemClock.elapsedRealtime()
    val nativeHeapBefore = Debug.getNativeHeapAllocatedSize()

    var audioTensor: OnnxTensor? = null
    var secondaryTensor: OnnxTensor? = null

    try {
      val audio = WavAudioReader.load16kMono(
        file = File(wavPath),
        normalizeZeroMeanUnitVariance = lease.normalizeAudio,
      )

      if (OpenAsrProcessState.lifecycle.isLeaseCancelled(lease)) {
        throw InferenceCancelledException("ONNX inference cancelled before execution.")
      }

      audioTensor = OnnxTensor.createTensor(
        OpenAsrProcessState.ortEnv,
        FloatBuffer.wrap(audio.samples16kMono),
        longArrayOf(1L, audio.samples16kMono.size.toLong()),
      )

      val inputs = mutableMapOf<String, OnnxTensor>(
        lease.validatedInputs.audioInputName to audioTensor,
      )

      val secName = lease.validatedInputs.secondaryInputName
      val secKind = lease.validatedInputs.secondaryInputKind
      if (secName != null && secKind != null) {
        secondaryTensor = when (secKind) {
          SecondaryInputKind.AUDIO_LENGTH_1D -> OnnxTensor.createTensor(
            OpenAsrProcessState.ortEnv,
            LongBuffer.wrap(longArrayOf(audio.samples16kMono.size.toLong())),
            longArrayOf(1L),
          )
          SecondaryInputKind.ATTENTION_MASK_2D -> OnnxTensor.createTensor(
            OpenAsrProcessState.ortEnv,
            LongBuffer.wrap(LongArray(audio.samples16kMono.size) { 1L }),
            longArrayOf(1L, audio.samples16kMono.size.toLong()),
          )
        }
        inputs[secName] = secondaryTensor
      }

      val requestedOutputs = setOf(lease.outputName)
      val tInfStart = SystemClock.elapsedRealtime()
      val decodeOutput: CtcDecodeOutput
      val validatedOutput: ValidatedCtcOutput
      val decodeMs: Long
      val inferenceMs: Long

      try {
        lease.session.run(inputs, requestedOutputs, lease.runOptions).use { results ->
          if (OpenAsrProcessState.lifecycle.isLeaseCancelled(lease)) {
            throw InferenceCancelledException("ONNX inference was cancelled during execution.")
          }
          inferenceMs = SystemClock.elapsedRealtime() - tInfStart
          val tDecStart = SystemClock.elapsedRealtime()

          val outValue = results.get(lease.outputName).orElse(null)
            ?: throw IllegalStateException("Expected output '${lease.outputName}' missing from ONNX result")
          val outTensor = outValue as? OnnxTensor
            ?: throw IllegalStateException("Expected OnnxTensor for '${lease.outputName}'")

          val outScalarType = when (outTensor.info.type) {
            OnnxJavaType.FLOAT -> ModelScalarType.FLOAT
            OnnxJavaType.INT64 -> ModelScalarType.INT64
            else -> ModelScalarType.OTHER
          }

          validatedOutput = TensorContractValidator.validateConcreteCtcOutput(
            outputName = lease.outputName,
            scalarType = outScalarType,
            concreteShape = outTensor.info.shape,
            loadedVocab = lease.vocab,
            expectedOutputDim = lease.expectedOutputDim,
          )

          decodeOutput = CtcDecoder.decodeGreedy(
            logitsOrLogProbs = outTensor.floatBuffer,
            frames = validatedOutput.frames,
            vocabSize = validatedOutput.vocabSize,
            vocab = lease.vocab,
            audioDurationMs = audio.durationMs,
            timeFirst = validatedOutput.timeFirst,
          )
          decodeMs = SystemClock.elapsedRealtime() - tDecStart
        }
      } catch (err: OrtException) {
        if (OpenAsrProcessState.lifecycle.isLeaseCancelled(lease)) {
          throw InferenceCancelledException("ONNX inference cancelled during execution.", err)
        }
        throw err
      }

      if (OpenAsrProcessState.lifecycle.isLeaseCancelled(lease)) {
        throw InferenceCancelledException("ONNX inference was cancelled before result delivery.")
      }

      val totalMs = SystemClock.elapsedRealtime() - tStartTotal
      val nativeHeapAfter = Debug.getNativeHeapAllocatedSize()
      val rtf = if (audio.durationMs > 0L) {
        inferenceMs.toDouble() / audio.durationMs.toDouble()
      } else {
        0.0
      }

      val tokenMaps = decodeOutput.tokens.map { tok ->
        mapOf(
          "id" to tok.id,
          "token" to tok.token,
          "startMs" to tok.startMs,
          "endMs" to tok.endMs,
          "confidence" to tok.rawProbability.toDouble(),
        )
      }

      return mapOf(
        "wavPath" to wavPath,
        "sampleRateHz" to 16_000,
        "originalChannels" to audio.originalChannels,
        "audioDurationMs" to audio.durationMs,
        "audioSamplesCount" to audio.samples16kMono.size,
        "peakAmplitude" to audio.peakAmplitude.toDouble(),
        "rmsAmplitude" to audio.rmsAmplitude.toDouble(),
        "normalizeAudioConfigured" to lease.normalizeAudio,
        "normalizedAudio" to audio.normalized,
        "normalizeAudioSource" to lease.normalizeAudioSource,
        "preprocessorConfigSource" to lease.preprocessorConfigSource,
        "preprocessorConfigPath" to lease.preprocessorConfigPath,
        "expectedOutputDim" to lease.expectedOutputDim,
        "effectiveBlankId" to CtcDecoder.resolveEffectiveBlankId(lease.vocab, validatedOutput.vocabSize),
        "inferenceMs" to inferenceMs,
        "decodeMs" to decodeMs,
        "totalMs" to totalMs,
        "rtf" to rtf,
        "outputFrames" to validatedOutput.frames,
        "outputVocabSize" to validatedOutput.vocabSize,
        "rawText" to decodeOutput.rawText,
        "meanConfidence" to decodeOutput.meanRawProbability.toDouble(),
        "confidenceCalibrated" to false,
        "probabilityKind" to "uncalibrated_greedy_softmax",
        "tokens" to tokenMaps,
        "nativeHeapDeltaMb" to bytesToMb(nativeHeapAfter - nativeHeapBefore),
        "nativeHeapAfterMb" to bytesToMb(nativeHeapAfter),
        "dalvikAfterMb" to dalvikUsedMb(),
      )
    } finally {
      try {
        audioTensor?.close()
      } catch (_: Throwable) {
      }
      try {
        secondaryTensor?.close()
      } catch (_: Throwable) {
      }
      OpenAsrProcessState.lifecycle.releaseInferenceLease(lease)
    }
  }

  private suspend fun launchDocumentPicker(kind: String): Map<String, Any?>? {
    if (pendingPicker != null) {
      throw IllegalStateException("A file picker request is already open.")
    }
    val activity = appContext.currentActivity
      ?: throw IllegalStateException("Foreground Activity unavailable for file picker")

    val deferred = CompletableDeferred<Map<String, Any?>?>()
    pendingPicker = kind to deferred

    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = when (kind) {
        "audio" -> "audio/*"
        else -> "*/*"
      }
    }

    activity.runOnUiThread {
      try {
        activity.startActivityForResult(intent, PICK_FILE_REQUEST_CODE)
      } catch (err: Throwable) {
        pendingPicker = null
        deferred.completeExceptionally(err)
      }
    }

    return deferred.await()
  }

  private fun copyUriToInternalDir(uri: Uri, kind: String): Map<String, Any?> {
    val ctx = appContextSafe
    val dir = File(ctx.filesDir, SIDE_LOAD_SUBDIR).apply { mkdirs() }
    val rawName = resolveDisplayName(ctx, uri) ?: "${kind}-${System.currentTimeMillis()}"
    val sanitizedName = rawName.replace(Regex("[^A-Za-z0-9._-]"), "_")
    val target = File(dir, sanitizedName)

    ctx.contentResolver.openInputStream(uri)?.use { input ->
      target.outputStream().use { output ->
        input.copyTo(output, bufferSize = 64 * 1024)
      }
    } ?: throw IllegalStateException("Could not open selected URI stream")

    return mapOf(
      "name" to target.name,
      "path" to target.absolutePath,
      "sizeBytes" to target.length(),
      "kind" to kind,
    )
  }

  private fun resolveDisplayName(ctx: Context, uri: Uri): String? {
    ctx.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
      if (c.moveToFirst()) {
        val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        if (idx >= 0) return c.getString(idx)
      }
    }
    return uri.lastPathSegment
  }

  private fun buildStatusMap(snap: AsrLifecycleSnapshot): Map<String, Any?> = mapOf(
    "loaded" to snap.loaded,
    "isInferring" to snap.isInferring,
    "cancelRequested" to snap.cancelRequested,
    "closePending" to snap.closePending,
    "modelPath" to snap.modelPath,
    "vocabPath" to snap.vocabPath,
    "vocabSize" to snap.vocabSize,
    "blankId" to snap.blankId,
    "expectedOutputDim" to snap.expectedOutputDim,
    "numThreads" to snap.numThreads,
    "useXnnpack" to snap.useXnnpack,
    "normalizeAudio" to snap.normalizeAudio,
    "normalizeAudioSource" to snap.normalizeAudioSource,
    "preprocessorConfigSource" to snap.preprocessorConfigSource,
    "preprocessorConfigPath" to snap.preprocessorConfigPath,
    "loadTimeMs" to snap.loadTimeMs,
    "inputNames" to snap.inputNames,
    "outputNames" to snap.outputNames,
    "ortVersion" to OpenAsrProcessState.ortEnv.version,
    "nativeHeapAllocatedMb" to bytesToMb(Debug.getNativeHeapAllocatedSize()),
    "dalvikUsedMb" to dalvikUsedMb(),
  )

  private fun bytesToMb(bytes: Long): Double =
    (bytes.toDouble() / (1024.0 * 1024.0))

  private fun dalvikUsedMb(): Double {
    val rt = Runtime.getRuntime()
    return bytesToMb(rt.totalMemory() - rt.freeMemory())
  }
}
