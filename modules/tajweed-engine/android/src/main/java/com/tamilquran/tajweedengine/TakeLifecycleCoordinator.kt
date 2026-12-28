package com.tamilquran.tajweedengine

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Job
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.concurrent.atomic.AtomicBoolean

internal data class ExpectedCancellationRecord<BackendT>(
  val reason: String,
  val finalText: String,
  val settledCount: Int,
  val durationMs: Long,
  val audioDurationMs: Long?,
  val modelDurationMs: Long,
  val lastTokenMs: Long?,
  val backend: BackendT?,
)

internal data class TakeFinishOutcome<BackendT>(
  val takeId: Long,
  val reason: String,
  val finalText: String,
  val settledCount: Int,
  val durationMs: Long,
  val audioDurationMs: Long?,
  val modelDurationMs: Long,
  val lastTokenMs: Long?,
  val backend: BackendT?,
  val snapshotReport: Map<String, Any?>,
)

internal data class SessionFinishOutput<HeadsT, BackendT>(
  val heads: HeadsT,
  val finalText: String,
  val settledCount: Int,
  val lastTokenEndMs: Long?,
  val modelDurationMs: Long,
  val backend: BackendT?,
)

internal class ActiveTakeHandle<SessionT, BackendT>(
  val token: Long,
  @Volatile var session: SessionT,
  val isSampleAudio: Boolean,
  val sampleAudioDurationMs: Long?,
  val sessionContext: String?,
  val completionSent: AtomicBoolean = AtomicBoolean(false),
  val errorEmitted: AtomicBoolean = AtomicBoolean(false),
  val snapshotClaimed: AtomicBoolean = AtomicBoolean(false),
  val finishDeferred: CompletableDeferred<TakeFinishOutcome<BackendT>> = CompletableDeferred(),
  @Volatile var latestText: String = "",
  @Volatile var latestSettled: Int = 0,
  @Volatile var latestEndMs: Long = 0L,
  @Volatile var latestTokenEndMs: Long? = null,
)

/**
 * Coordinates single-claim take finalization, cancellation-vs-finish arbitration, and single-emission completion.
 * Isolated from Expo/Android SDK classes so concurrency races can be stress-tested deterministically on JVM.
 */
internal class TakeLifecycleCoordinator<SessionT, HeadsT, BackendT>(
  val sessionMutex: Mutex = Mutex(),
  private val notFinishedSnapshotReport: (String) -> Map<String, Any?>,
  private val isCancellationError: (Throwable) -> Boolean,
) {
  companion object {
    private const val MAX_EXPECTED_CANCELLATIONS = 16
  }

  @Volatile var activeTake: ActiveTakeHandle<SessionT, BackendT>? = null
    private set

  private val activeJobs = mutableListOf<Job>()
  private val expectedCancellations = LinkedHashMap<Long, ExpectedCancellationRecord<BackendT>>()

  fun setActiveTakeLocked(
    handle: ActiveTakeHandle<SessionT, BackendT>,
    vararg jobs: Job,
  ) {
    activeTake = handle
    synchronized(activeJobs) {
      activeJobs.clear()
      for (job in jobs) {
        activeJobs.add(job)
      }
    }
  }

  fun replaceActiveJobsLocked(token: Long, vararg jobs: Job) {
    if (activeTake?.token != token) return
    synchronized(activeJobs) {
      activeJobs.clear()
      for (job in jobs) {
        activeJobs.add(job)
      }
    }
  }

  fun recordExpectedCancellation(
    token: Long,
    reason: String,
    finalText: String,
    settledCount: Int,
    durationMs: Long,
    audioDurationMs: Long?,
    modelDurationMs: Long,
    lastTokenMs: Long?,
    backend: BackendT?,
  ): ExpectedCancellationRecord<BackendT> {
    val entry = ExpectedCancellationRecord(
      reason = reason,
      finalText = finalText,
      settledCount = settledCount,
      durationMs = durationMs,
      audioDurationMs = audioDurationMs,
      modelDurationMs = modelDurationMs,
      lastTokenMs = lastTokenMs,
      backend = backend,
    )
    synchronized(expectedCancellations) {
      expectedCancellations[token] = entry
      while (expectedCancellations.size > MAX_EXPECTED_CANCELLATIONS) {
        val oldestKey = expectedCancellations.keys.firstOrNull() ?: break
        expectedCancellations.remove(oldestKey)
      }
    }
    return entry
  }

  fun getExpectedCancellation(token: Long): ExpectedCancellationRecord<BackendT>? =
    synchronized(expectedCancellations) { expectedCancellations[token] }

  fun clearActiveTakeLocked(token: Long? = null) {
    val current = activeTake ?: return
    if (token != null && current.token != token) return
    activeTake = null
    synchronized(activeJobs) {
      activeJobs.forEach { it.cancel() }
      activeJobs.clear()
    }
  }

  suspend fun cancelActiveTake(
    reason: String,
    resolveBackend: (SessionT) -> BackendT?,
    cancelSession: (SessionT) -> Unit,
    emitCompleted: (TakeFinishOutcome<BackendT>) -> Unit,
  ): TakeFinishOutcome<BackendT>? {
    return sessionMutex.withLock {
      cancelActiveTakeLocked(
        reason = reason,
        resolveBackend = resolveBackend,
        cancelSession = cancelSession,
        emitCompleted = emitCompleted,
      )
    }
  }

  fun cancelActiveTakeLocked(
    reason: String,
    resolveBackend: (SessionT) -> BackendT?,
    cancelSession: (SessionT) -> Unit,
    emitCompleted: (TakeFinishOutcome<BackendT>) -> Unit,
  ): TakeFinishOutcome<BackendT>? {
    val handle = activeTake ?: return null
    val token = handle.token
    val finalText = handle.latestText
    val settledCount = handle.latestSettled
    val streamDurationMs = handle.latestEndMs
    val lastTokenMs = handle.latestTokenEndMs
    val backend = try {
      resolveBackend(handle.session)
    } catch (_: Throwable) {
      null
    }
    recordExpectedCancellation(
      token = token,
      reason = reason,
      finalText = finalText,
      settledCount = settledCount,
      durationMs = streamDurationMs,
      audioDurationMs = handle.sampleAudioDurationMs,
      modelDurationMs = streamDurationMs,
      lastTokenMs = lastTokenMs,
      backend = backend,
    )
    val outcome = TakeFinishOutcome(
      takeId = token,
      reason = reason,
      finalText = finalText,
      settledCount = settledCount,
      durationMs = streamDurationMs,
      audioDurationMs = handle.sampleAudioDurationMs,
      modelDurationMs = streamDurationMs,
      lastTokenMs = lastTokenMs,
      backend = backend,
      snapshotReport = notFinishedSnapshotReport("take_not_finished"),
    )
    handle.finishDeferred.complete(outcome)
    try {
      cancelSession(handle.session)
    } catch (_: Throwable) {
    }
    clearActiveTakeLocked(token)
    if (handle.completionSent.compareAndSet(false, true)) {
      emitCompleted(outcome)
    }
    return outcome
  }

  fun handleForceDestroy() {
    val handle = activeTake
    if (handle != null && handle.token != 0L) {
      recordExpectedCancellation(
        token = handle.token,
        reason = "CANCELLED",
        finalText = handle.latestText,
        settledCount = handle.latestSettled,
        durationMs = handle.latestEndMs,
        audioDurationMs = handle.sampleAudioDurationMs,
        modelDurationMs = handle.latestEndMs,
        lastTokenMs = handle.latestTokenEndMs,
        backend = null,
      )
    }
    clearActiveTakeLocked()
  }

  suspend fun finalizeTakeOnce(
    handle: ActiveTakeHandle<SessionT, BackendT>,
    requestedReason: String,
    rethrowFinishError: Boolean,
    runSessionFinish: suspend (SessionT) -> SessionFinishOutput<HeadsT, BackendT>,
    captureSnapshot: (heads: HeadsT, handle: ActiveTakeHandle<SessionT, BackendT>, audioDurationMs: Long?, modelDurationMs: Long) -> Map<String, Any?>,
    resolveFallbackBackend: (SessionT) -> BackendT?,
    onFinishFailure: (err: Throwable) -> Unit,
    emitCompleted: (TakeFinishOutcome<BackendT>) -> Unit,
  ): TakeFinishOutcome<BackendT> {
    if (!handle.snapshotClaimed.compareAndSet(false, true)) {
      return handle.finishDeferred.await()
    }

    // Fast path: if already cancelled/cleared before invoking finish(), never call finish() or capture a snapshot.
    val preCancelledOutcome = sessionMutex.withLock {
      val expected = getExpectedCancellation(handle.token)
      if (expected != null || activeTake?.token != handle.token || handle.finishDeferred.isCompleted) {
        val outcome = buildCancelledOrInactiveOutcome(handle, expected)
        completeAndEmitLocked(handle, outcome, emitCompleted)
        outcome
      } else {
        null
      }
    }
    if (preCancelledOutcome != null) {
      return preCancelledOutcome
    }

    val finishOutput = try {
      runSessionFinish(handle.session)
    } catch (err: Throwable) {
      if (err is CancellationException) {
        throw err
      }
      val handledOutcome = sessionMutex.withLock {
        val expected = getExpectedCancellation(handle.token)
        if (isCancellationError(err)) {
          val outcome = buildCancelledOrInactiveOutcome(handle, expected)
          completeAndEmitLocked(handle, outcome, emitCompleted)
          outcome
        } else {
          val streamDurationMs = handle.latestEndMs
          val failureOutcome = TakeFinishOutcome(
            takeId = handle.token,
            reason = "ERROR",
            finalText = handle.latestText,
            settledCount = handle.latestSettled,
            durationMs = streamDurationMs,
            audioDurationMs = handle.sampleAudioDurationMs,
            modelDurationMs = streamDurationMs,
            lastTokenMs = handle.latestTokenEndMs,
            backend = resolveFallbackBackend(handle.session),
            snapshotReport = notFinishedSnapshotReport("take_finish_failed"),
          )
          handle.finishDeferred.complete(failureOutcome)
          clearActiveTakeLocked(handle.token)
          if (!rethrowFinishError) {
            onFinishFailure(err)
            if (handle.completionSent.compareAndSet(false, true)) {
              emitCompleted(failureOutcome)
            }
          }
          null
        }
      }
      if (handledOutcome != null) {
        return handledOutcome
      }
      if (rethrowFinishError) {
        throw err
      }
      return handle.finishDeferred.await()
    }

    // Critical post-finish gate under sessionMutex: never retain/store a snapshot if cancellation or backgrounding
    // invalidated the take while session.finish() was in flight outside the mutex.
    return sessionMutex.withLock {
      val expected = getExpectedCancellation(handle.token)
      if (expected != null || activeTake?.token != handle.token || handle.finishDeferred.isCompleted) {
        val outcome = if (handle.finishDeferred.isCompleted) {
          handle.finishDeferred.getCompleted()
        } else {
          buildCancelledOrInactiveOutcome(handle, expected)
        }
        completeAndEmitLocked(handle, outcome, emitCompleted)
        return@withLock outcome
      }

      val modelDurationMs = finishOutput.modelDurationMs.takeIf { it > 0L } ?: handle.latestEndMs
      val audioDurationMs = handle.sampleAudioDurationMs
      val snapshotReport = captureSnapshot(finishOutput.heads, handle, audioDurationMs, modelDurationMs)
      val outcome = TakeFinishOutcome(
        takeId = handle.token,
        reason = requestedReason,
        finalText = finishOutput.finalText,
        settledCount = finishOutput.settledCount,
        durationMs = modelDurationMs,
        audioDurationMs = audioDurationMs,
        modelDurationMs = modelDurationMs,
        lastTokenMs = finishOutput.lastTokenEndMs ?: handle.latestTokenEndMs,
        backend = finishOutput.backend,
        snapshotReport = snapshotReport,
      )
      completeAndEmitLocked(handle, outcome, emitCompleted)
      outcome
    }
  }

  private fun buildCancelledOrInactiveOutcome(
    handle: ActiveTakeHandle<SessionT, BackendT>,
    expected: ExpectedCancellationRecord<BackendT>?,
  ): TakeFinishOutcome<BackendT> {
    if (handle.finishDeferred.isCompleted) {
      return handle.finishDeferred.getCompleted()
    }
    return TakeFinishOutcome(
      takeId = handle.token,
      reason = expected?.reason ?: "CANCELLED",
      finalText = expected?.finalText ?: handle.latestText,
      settledCount = expected?.settledCount ?: handle.latestSettled,
      durationMs = expected?.durationMs ?: handle.latestEndMs,
      audioDurationMs = expected?.audioDurationMs ?: handle.sampleAudioDurationMs,
      modelDurationMs = expected?.modelDurationMs ?: handle.latestEndMs,
      lastTokenMs = expected?.lastTokenMs ?: handle.latestTokenEndMs,
      backend = expected?.backend,
      snapshotReport = notFinishedSnapshotReport("take_not_finished"),
    )
  }

  private fun completeAndEmitLocked(
    handle: ActiveTakeHandle<SessionT, BackendT>,
    outcome: TakeFinishOutcome<BackendT>,
    emitCompleted: (TakeFinishOutcome<BackendT>) -> Unit,
  ) {
    if (handle.completionSent.compareAndSet(false, true)) {
      emitCompleted(outcome)
    }
    handle.finishDeferred.complete(outcome)
    clearActiveTakeLocked(handle.token)
  }
}
