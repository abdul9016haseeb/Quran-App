package com.tamilquran.tajweedengine

import ai.quranlab.tajweedformer.TajweedBackend
import ai.quranlab.tajweedformer.TajweedChunk
import ai.quranlab.tajweedformer.TajweedClient
import ai.quranlab.tajweedformer.TajweedError
import ai.quranlab.tajweedformer.TajweedEvent
import ai.quranlab.tajweedformer.TajweedModel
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
  @Volatile var activeSampleAudio: Boolean = false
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
        "reason" to "NO_ACTIVE_SESSION",
        "finalText" to "",
        "settledCount" to 0,
        "durationMs" to 0L,
        "backend" to null,
      )
    }

    return try {
      val heads = session.finish()
      val decoded = heads.decoded()
      val finalText = decoded.text
      val settledCount = decoded.settled
      val durationMs = decoded.tokens.lastOrNull()?.lastMs ?: TajweedProcessRuntime.activeLatestEndMs
      val backend = session.backend

      TajweedProcessRuntime.sessionMutex.withLock {
        val payload = mapOf(
          "reason" to "FINISHED",
          "finalText" to finalText,
          "settledCount" to settledCount,
          "durationMs" to durationMs,
          "backend" to mapBackend(backend),
        )
        if (TajweedProcessRuntime.activeSessionToken == token) {
          clearActiveSessionLocked()
        }
        emitTakeCompletedOnce(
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
            completionSent = completionSent,
            reason = latestExpected.reason,
            finalText = latestExpected.finalText,
            settledCount = latestExpected.settledCount,
            durationMs = latestExpected.durationMs,
            backend = latestExpected.backend,
          )
          mapOf(
            "reason" to latestExpected.reason,
            "finalText" to latestExpected.finalText,
            "settledCount" to latestExpected.settledCount,
            "durationMs" to latestExpected.durationMs,
            "backend" to latestExpected.backend?.let(::mapBackend),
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
    TajweedProcessRuntime.activeLatestText = ""
    TajweedProcessRuntime.activeLatestSettled = 0
    TajweedProcessRuntime.activeLatestEndMs = 0L
    synchronized(TajweedProcessRuntime.activeJobs) {
      TajweedProcessRuntime.activeJobs.forEach { it.cancel() }
      TajweedProcessRuntime.activeJobs.clear()
    }
  }

  private fun emitTakeCompletedOnce(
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
          "reason" to reason,
          "finalText" to finalText,
          "settledCount" to settledCount,
          "durationMs" to durationMs,
          "backend" to backend?.let(::mapBackend),
        ),
      )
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
    chunk: TajweedChunk,
    settledCount: Int,
    newlySettledTokens: List<TajweedToken>,
    tentativeTokens: List<TajweedToken>,
  ) {
    sendEvent(
      "onRecognitionChunk",
      mapOf(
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
