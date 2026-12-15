package com.tamilquran.tajweedengine

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

class TakeLifecycleCoordinatorTest {
  private fun notFinishedReport(reason: String): Map<String, Any?> = mapOf(
    "retained" to false,
    "reason" to reason,
    "bytes" to 0L,
    "copyDurationMs" to 0L,
    "frameCount" to 0,
    "heads" to emptyList<Map<String, Any?>>(),
    "missingHeads" to emptyList<String>(),
  )

  private fun newCoordinator(
    cancelledTokens: MutableSet<Long>? = null,
  ): TakeLifecycleCoordinator<Long, String, String> = TakeLifecycleCoordinator(
    notFinishedSnapshotReport = ::notFinishedReport,
    isCancellationError = { err -> err.message == "cancelled" || cancelledTokens != null && err is IllegalStateException },
  )

  @Test
  fun repeatedSimultaneousStopAndSourceEndFinalizeOnceWithOneSnapshot() = runBlocking {
    repeat(300) { iter ->
      val coordinator = newCoordinator()
      val finishCalls = AtomicInteger(0)
      val captureCalls = AtomicInteger(0)
      val completionCalls = AtomicInteger(0)
      val token = iter.toLong() + 1L
      val handle = ActiveTakeHandle<Long, String>(
        token = token,
        session = token,
        isSampleAudio = true,
        sampleAudioDurationMs = 2721L,
        sessionContext = "c16_l64",
      )
      handle.latestEndMs = 3520L

      coordinator.sessionMutex.lock()
      coordinator.setActiveTakeLocked(handle)
      coordinator.sessionMutex.unlock()

      val barrier = CompletableDeferred<Unit>()
      val stopDeferred = async(Dispatchers.Default) {
        barrier.await()
        coordinator.finalizeTakeOnce(
          handle = handle,
          requestedReason = "FINISHED",
          rethrowFinishError = true,
          runSessionFinish = { _ ->
            finishCalls.incrementAndGet()
            SessionFinishOutput(
              heads = "heads-$token",
              finalText = "ب س م",
              settledCount = 3,
              lastTokenEndMs = 2640L,
              modelDurationMs = 3520L,
              backend = "CPU",
            )
          },
          captureSnapshot = { _, _, audioMs, modelMs ->
            captureCalls.incrementAndGet()
            mapOf("retained" to true, "takeId" to token, "audioDurationMs" to audioMs, "modelDurationMs" to modelMs)
          },
          resolveFallbackBackend = { "CPU" },
          onFinishFailure = {},
          emitCompleted = { completionCalls.incrementAndGet() },
        )
      }

      val naturalDeferred = async(Dispatchers.Default) {
        barrier.await()
        coordinator.finalizeTakeOnce(
          handle = handle,
          requestedReason = "SOURCE_END",
          rethrowFinishError = false,
          runSessionFinish = { _ ->
            finishCalls.incrementAndGet()
            SessionFinishOutput(
              heads = "heads-$token",
              finalText = "ب س م",
              settledCount = 3,
              lastTokenEndMs = 2640L,
              modelDurationMs = 3520L,
              backend = "CPU",
            )
          },
          captureSnapshot = { _, _, audioMs, modelMs ->
            captureCalls.incrementAndGet()
            mapOf("retained" to true, "takeId" to token, "audioDurationMs" to audioMs, "modelDurationMs" to modelMs)
          },
          resolveFallbackBackend = { "CPU" },
          onFinishFailure = {},
          emitCompleted = { completionCalls.incrementAndGet() },
        )
      }

      barrier.complete(Unit)
      val stopOutcome = stopDeferred.await()
      val naturalOutcome = naturalDeferred.await()

      assertEquals(1, finishCalls.get())
      assertEquals(1, captureCalls.get())
      assertEquals(1, completionCalls.get())
      assertEquals(stopOutcome, naturalOutcome)
      assertEquals(3520L, stopOutcome.durationMs)
      assertEquals(2721L, stopOutcome.audioDurationMs)
      assertEquals(true, stopOutcome.snapshotReport["retained"])
      assertNull(coordinator.activeTake)
    }
  }

  @Test
  fun cancellationAndBackgroundDuringInFlightFinishNeverCaptureSnapshot() = runBlocking {
    for (reason in listOf("CANCELLED", "BACKGROUND")) {
      val coordinator = newCoordinator()
      val finishEntered = CompletableDeferred<Unit>()
      val releaseFinish = CompletableDeferred<Unit>()
      val captureCalls = AtomicInteger(0)
      val completionReasons = mutableListOf<String>()
      val sessionCancelled = AtomicBoolean(false)

      val handle = ActiveTakeHandle<Long, String>(
        token = 42L,
        session = 42L,
        isSampleAudio = false,
        sampleAudioDurationMs = null,
        sessionContext = "c16_l64",
      )
      handle.latestText = "ب i"
      handle.latestSettled = 2
      handle.latestEndMs = 1920L

      coordinator.sessionMutex.lock()
      coordinator.setActiveTakeLocked(handle)
      coordinator.sessionMutex.unlock()

      val stopJob = async(Dispatchers.Default) {
        coordinator.finalizeTakeOnce(
          handle = handle,
          requestedReason = "FINISHED",
          rethrowFinishError = true,
          runSessionFinish = { _ ->
            finishEntered.complete(Unit)
            releaseFinish.await()
            SessionFinishOutput(
              heads = "late-heads",
              finalText = "ب i",
              settledCount = 2,
              lastTokenEndMs = 640L,
              modelDurationMs = 1920L,
              backend = "CPU",
            )
          },
          captureSnapshot = { _, _, _, _ ->
            captureCalls.incrementAndGet()
            mapOf("retained" to true)
          },
          resolveFallbackBackend = { "CPU" },
          onFinishFailure = {},
          emitCompleted = { outcome ->
            synchronized(completionReasons) { completionReasons.add(outcome.reason) }
          },
        )
      }

      finishEntered.await()
      val cancelOutcome = coordinator.cancelActiveTake(
        reason = reason,
        resolveBackend = { "CPU" },
        cancelSession = { sessionCancelled.set(true) },
        emitCompleted = { outcome ->
          synchronized(completionReasons) { completionReasons.add(outcome.reason) }
        },
      )
      releaseFinish.complete(Unit)
      val stopOutcome = stopJob.await()

      assertNotNull(cancelOutcome)
      assertTrue(sessionCancelled.get())
      assertEquals(0, captureCalls.get())
      assertEquals(listOf(reason), completionReasons)
      assertEquals(reason, stopOutcome.reason)
      assertEquals(false, stopOutcome.snapshotReport["retained"])
      assertNull(coordinator.activeTake)
    }
  }

  @Test
  fun naturalCompletionFinishFailureEmitsErrorAndClearsTakeWithoutThrowing() = runBlocking {
    val coordinator = newCoordinator()
    val errorCount = AtomicInteger(0)
    val emitted = mutableListOf<TakeFinishOutcome<String>>()

    val handle = ActiveTakeHandle<Long, String>(
      token = 99L,
      session = 99L,
      isSampleAudio = true,
      sampleAudioDurationMs = 5120L,
      sessionContext = "c16_l64",
    )
    handle.latestEndMs = 5120L

    coordinator.sessionMutex.lock()
    coordinator.setActiveTakeLocked(handle)
    coordinator.sessionMutex.unlock()

    val outcome = coordinator.finalizeTakeOnce(
      handle = handle,
      requestedReason = "SOURCE_END",
      rethrowFinishError = false,
      runSessionFinish = { _ -> throw IllegalStateException("engine_boom") },
      captureSnapshot = { _, _, _, _ -> mapOf("retained" to true) },
      resolveFallbackBackend = { "CPU" },
      onFinishFailure = { errorCount.incrementAndGet() },
      emitCompleted = { emitted.add(it) },
    )

    assertEquals(1, errorCount.get())
    assertEquals(1, emitted.size)
    assertEquals("ERROR", outcome.reason)
    assertEquals(false, outcome.snapshotReport["retained"])
    assertNull(coordinator.activeTake)
  }

  @Test
  fun testF_snapshotStoreInvalidatesOnModelRemovalAndIncompatibleReplacement() {
    TakeSnapshotStore.clear()
    val dummyHead = TakeSnapshot.HeadCopy(
      name = "timing_log_probs",
      frameMs = 20,
      frames = 40,
      classes = AyahTimingAligner.EXPECTED_CLASS_COUNT,
      values = FloatArray(40 * AyahTimingAligner.EXPECTED_CLASS_COUNT) { -1.0f },
    )
    TakeSnapshotStore.put(
      TakeSnapshot(
        takeId = 11L,
        modelId = "v4.0",
        modelBuild = "build-old",
        calibrationSha256 = "cal-old",
        requestedContext = "c16_l64",
        modelDefaultContext = "c16_l64",
        audioDurationMs = 5120L,
        modelDurationMs = 5760L,
        heads = listOf(dummyHead),
        copyDurationMs = 1L,
        missingHeads = emptyList(),
      ),
    )

    // Matching identity preserves snapshot.
    assertFalse(TakeSnapshotStore.clearIfIncompatible("v4.0", "build-old", "cal-old"))
    assertNotNull(TakeSnapshotStore.peek())

    // Incompatible build invalidates and evicts old snapshot.
    assertTrue(TakeSnapshotStore.clearIfIncompatible("v4.0", "build-new", "cal-old"))
    assertNull(TakeSnapshotStore.peek())

    // Put again and verify calibration mismatch invalidates too.
    TakeSnapshotStore.put(
      TakeSnapshot(
        takeId = 12L,
        modelId = "v4.0",
        modelBuild = "build-new",
        calibrationSha256 = "cal-old",
        requestedContext = "c16_l64",
        modelDefaultContext = "c16_l64",
        audioDurationMs = 2721L,
        modelDurationMs = 3520L,
        heads = listOf(dummyHead),
        copyDurationMs = 1L,
        missingHeads = emptyList(),
      ),
    )
    assertTrue(TakeSnapshotStore.clearIfIncompatible("v4.0", "build-new", "cal-new"))
    assertNull(TakeSnapshotStore.peek())

    // Explicit removal clears retained snapshot.
    TakeSnapshotStore.put(
      TakeSnapshot(
        takeId = 13L,
        modelId = "v4.0",
        modelBuild = "build-new",
        calibrationSha256 = "cal-new",
        requestedContext = "c16_l64",
        modelDefaultContext = "c16_l64",
        audioDurationMs = null,
        modelDurationMs = 800L,
        heads = listOf(dummyHead),
        copyDurationMs = 1L,
        missingHeads = emptyList(),
      ),
    )
    TakeSnapshotStore.clear()
    assertNull(TakeSnapshotStore.peek())
  }
}
