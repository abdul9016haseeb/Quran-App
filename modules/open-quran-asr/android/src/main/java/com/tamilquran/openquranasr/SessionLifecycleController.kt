package com.tamilquran.openquranasr

internal data class AsrLifecycleSnapshot(
  val loaded: Boolean = false,
  val isInferring: Boolean = false,
  val cancelRequested: Boolean = false,
  val closePending: Boolean = false,
  val modelPath: String? = null,
  val vocabPath: String? = null,
  val vocabSize: Int = 0,
  val blankId: Int = -1,
  val expectedOutputDim: Int? = null,
  val numThreads: Int = 4,
  val useXnnpack: Boolean = false,
  val normalizeAudio: Boolean = false,
  val normalizeAudioSource: String = "default_disabled",
  val preprocessorConfigSource: String = "none",
  val preprocessorConfigPath: String? = null,
  val loadTimeMs: Long? = null,
  val inputNames: List<String> = emptyList(),
  val outputNames: List<String> = emptyList(),
)

internal class ActiveInferenceLease<S, V, R>(
  val session: S,
  val vocab: V,
  val validatedInputs: ValidatedModelInputs,
  val outputName: String,
  val runOptions: R,
  val expectedOutputDim: Int? = null,
  val normalizeAudio: Boolean = false,
  val normalizeAudioSource: String = "default_disabled",
  val preprocessorConfigSource: String = "none",
  val preprocessorConfigPath: String? = null,
  internal var cancelled: Boolean = false,
)

internal class InferenceCancelledException(
  message: String = "ONNX inference was cancelled.",
  cause: Throwable? = null,
) : Exception(message, cause)

/**
 * Coordinates lazy ORT session ownership, lock-free status snapshots, explicit RunOptions
 * cancellation (best-effort native interruption + authoritative lease cancellation), and
 * deferred session closing so `session.close()` never races `session.run()`.
 */
internal class SessionLifecycleController<S : Any, V : Any, R : Any>(
  private val terminateRunOptions: (R) -> Unit,
  private val closeRunOptions: (R) -> Unit,
  private val closeSession: (S) -> Unit,
) {
  private val stateLock = Any()

  @Volatile
  var snapshot: AsrLifecycleSnapshot = AsrLifecycleSnapshot()
    private set

  private var activeSession: S? = null
  private var activeVocab: V? = null
  private var activeInputs: ValidatedModelInputs? = null
  private var activeOutputName: String? = null
  private var activeLease: ActiveInferenceLease<S, V, R>? = null
  private var inFlightCount: Int = 0
  private var closePending: Boolean = false

  /**
   * Authoritative synchronized pre-check before opening a new native session.
   * Rejects while inference is active or a previous session close is still pending.
   */
  fun assertCanLoadModel() {
    synchronized(stateLock) {
      if (inFlightCount > 0 || closePending) {
        throw IllegalStateException(
          "Cannot load or replace model while inference or session close is pending; wait or cancel first.",
        )
      }
    }
  }

  /**
   * Transfers ownership of `newSession` to the controller.
   * If replacement is rejected for any reason, `newSession` is guaranteed closed before throwing.
   * A successfully installed `newSession` is never closed here; only the replaced prior session is closed.
   */
  fun replaceSession(
    newSession: S,
    newVocab: V,
    validatedInputs: ValidatedModelInputs,
    outputName: String,
    metadata: AsrLifecycleSnapshot,
  ) {
    var oldSessionToClose: S? = null
    var ownershipTransferred = false

    try {
      synchronized(stateLock) {
        if (inFlightCount > 0 || closePending) {
          throw IllegalStateException(
            "Cannot replace ONNX model while inference or previous session close is active.",
          )
        }
        oldSessionToClose = activeSession
        activeSession = newSession
        activeVocab = newVocab
        activeInputs = validatedInputs
        activeOutputName = outputName
        activeLease = null
        closePending = false
        snapshot = metadata.copy(
          loaded = true,
          isInferring = false,
          cancelRequested = false,
          closePending = false,
        )
        ownershipTransferred = true
      }
    } finally {
      if (!ownershipTransferred) {
        closeQuietly(newSession)
      }
    }

    oldSessionToClose?.let { closeQuietly(it) }
  }

  fun acquireInferenceLease(runOptionsFactory: () -> R): ActiveInferenceLease<S, V, R> {
    synchronized(stateLock) {
      if (closePending || activeSession == null || activeVocab == null) {
        throw IllegalStateException("No ONNX model loaded. Load a side-loaded model first.")
      }
      if (inFlightCount > 0) {
        throw IllegalStateException("An ONNX inference run is already in progress.")
      }
      val runOpts = runOptionsFactory()
      val lease = ActiveInferenceLease(
        session = activeSession!!,
        vocab = activeVocab!!,
        validatedInputs = activeInputs!!,
        outputName = activeOutputName!!,
        runOptions = runOpts,
        expectedOutputDim = snapshot.expectedOutputDim,
        normalizeAudio = snapshot.normalizeAudio,
        normalizeAudioSource = snapshot.normalizeAudioSource,
        preprocessorConfigSource = snapshot.preprocessorConfigSource,
        preprocessorConfigPath = snapshot.preprocessorConfigPath,
      )
      inFlightCount = 1
      activeLease = lease
      snapshot = snapshot.copy(
        isInferring = true,
        cancelRequested = false,
        closePending = false,
      )
      return lease
    }
  }

  /**
   * Best-effort native RunOptions termination paired with authoritative lease cancellation.
   * When this returns true, the active lease is permanently marked cancelled so it cannot
   * deliver a completed result even if `session.run()` finishes concurrently.
   */
  fun cancelActiveInference(): Boolean {
    val runOptsToTerminate: R?
    synchronized(stateLock) {
      val lease = activeLease
      if (inFlightCount == 0 || lease == null) {
        return false
      }
      lease.cancelled = true
      runOptsToTerminate = lease.runOptions
      snapshot = snapshot.copy(cancelRequested = true)
    }
    if (runOptsToTerminate != null) {
      try {
        terminateRunOptions(runOptsToTerminate)
      } catch (_: Throwable) {
      }
    }
    return true
  }

  fun isLeaseCancelled(lease: ActiveInferenceLease<S, V, R>): Boolean =
    synchronized(stateLock) { lease.cancelled }

  fun releaseInferenceLease(lease: ActiveInferenceLease<S, V, R>) {
    var deferredSessionToClose: S? = null
    synchronized(stateLock) {
      inFlightCount = maxOf(0, inFlightCount - 1)
      if (activeLease === lease) {
        activeLease = null
      }
      if (closePending && inFlightCount == 0) {
        deferredSessionToClose = activeSession
        clearReferencesLocked()
      } else {
        snapshot = snapshot.copy(
          isInferring = inFlightCount > 0,
          cancelRequested = false,
          closePending = closePending,
        )
      }
    }
    try {
      closeRunOptions(lease.runOptions)
    } catch (_: Throwable) {
    }
    deferredSessionToClose?.let { closeQuietly(it) }
  }

  /**
   * Requests safe unload/destruction. If an inference lease is active, preserves `isInferring = true`
   * and sets `closePending = true` + `loaded = false` while signalling RunOptions termination;
   * actual `session.close()` is deferred until `releaseInferenceLease` sees `inFlightCount == 0`.
   */
  fun unloadOrDestroy(): AsrLifecycleSnapshot {
    var sessionToCloseNow: S? = null
    var runOptsToTerminate: R? = null
    val resultSnapshot: AsrLifecycleSnapshot

    synchronized(stateLock) {
      val lease = activeLease
      if (inFlightCount > 0 && lease != null) {
        closePending = true
        lease.cancelled = true
        runOptsToTerminate = lease.runOptions
        snapshot = snapshot.copy(
          loaded = false,
          isInferring = true,
          cancelRequested = true,
          closePending = true,
        )
        resultSnapshot = snapshot
      } else {
        sessionToCloseNow = activeSession
        clearReferencesLocked()
        resultSnapshot = snapshot
      }
    }

    if (runOptsToTerminate != null) {
      try {
        terminateRunOptions(runOptsToTerminate!!)
      } catch (_: Throwable) {
      }
    }
    sessionToCloseNow?.let { closeQuietly(it) }
    return resultSnapshot
  }

  private fun clearReferencesLocked() {
    activeSession = null
    activeVocab = null
    activeInputs = null
    activeOutputName = null
    activeLease = null
    closePending = false
    inFlightCount = 0
    snapshot = AsrLifecycleSnapshot()
  }

  private fun closeQuietly(session: S) {
    try {
      closeSession(session)
    } catch (_: Throwable) {
    }
  }
}
