package com.tamilquran.tajweedengine

import ai.quranlab.tajweedformer.TajweedHead
import ai.quranlab.tajweedformer.TajweedHeads

/**
 * A bounded, process-local copy of the whole-take heads that native CTC alignment will read.
 *
 * M0 only: the snapshot exists so a later milestone can align a take without keeping the SDK's objects alive and
 * without sending matrices through the React Native bridge. Nothing here scores, aligns or judges a recitation, and
 * no correctness claim of any kind is derived from it.
 *
 * Ownership rules:
 *  - a snapshot is created exactly once per take, inside the existing `stopListeningAsync` path, after the SDK's
 *    `finish()` already ran; the streaming/`listen`/`cancel` lifecycle is not touched;
 *  - the store keeps at most one snapshot (`[MAX_RETAINED_BYTES]` guard); installing a new one frees the previous;
 *  - `releaseTakeSnapshotAsync`, `removeModelsAsync` and `OnDestroy` free it explicitly;
 *  - a snapshot larger than the guard is not retained (the bytes are counted and reported, never kept).
 *
 * The copied heads are the ones the default session already computes and the SDK's `finish()` already returns, so no
 * session option changes and no extra engine work is introduced.
 */
internal data class SnapshotDecodedToken(
  val id: Int,
  val firstMs: Long,
  val peakMs: Long,
  val lastMs: Long,
  val confidence: Float,
)

internal class TakeSnapshot(
  val takeId: Long,
  val sessionId: String? = null,
  val modelId: String?,
  val modelBuild: String?,
  val calibrationSha256: String?,
  /** The context the app asked for, or null when the session used the model's default. */
  val requestedContext: String?,
  /** The model's default context at capture time (the session's context when nothing else was chosen). */
  val modelDefaultContext: String?,
  /** Exact consumed audio duration (ms) when known from a sample clip; null for live microphone takes. */
  val audioDurationMs: Long?,
  /** Model output timeline duration (ms) across all retained frames, including finish/lookahead flush. */
  val modelDurationMs: Long,
  val heads: List<HeadCopy>,
  val copyDurationMs: Long,
  /** Heads the SDK did not return for this take (a backend that omits one). */
  val missingHeads: List<String>,
  /** Compact decoded token list already produced by `session.finish().decoded()`; never holds matrices. */
  val decodedTokens: List<SnapshotDecodedToken> = emptyList(),
) {
  val takeKey: String = if (sessionId != null) "$sessionId:$takeId" else "legacy:$takeId"
  /** One retained head: `frames * classes` values, row major, the same layout the SDK uses. */
  class HeadCopy(
    val name: String,
    val frameMs: Int,
    val frames: Int,
    val classes: Int,
    val values: FloatArray,
  ) {
    val byteCount: Long get() = values.size.toLong() * FLOAT_BYTES
  }

  val byteCount: Long = heads.sumOf { it.byteCount }

  /** Returns the retained head with [name], or null if missing from this snapshot. */
  fun head(name: String): HeadCopy? = heads.firstOrNull { it.name == name }

  /** 40 ms frames of the take (the CTC grid); 0 when no CTC head was retained. */
  val frameCount: Int = heads.firstOrNull { it.frameMs == 40 }?.frames ?: 0

  fun toWireMap(): Map<String, Any?> = mapOf(
    "takeId" to takeId,
    "sessionId" to sessionId,
    "takeKey" to takeKey,
    "modelId" to modelId,
    "modelBuild" to modelBuild,
    "calibrationSha256" to calibrationSha256,
    "requestedContext" to requestedContext,
    "modelDefaultContext" to modelDefaultContext,
    "audioDurationMs" to audioDurationMs,
    "modelDurationMs" to modelDurationMs,
    "bytes" to byteCount,
    "copyDurationMs" to copyDurationMs,
    "frameCount" to frameCount,
    "retained" to true,
    "heads" to heads.map { head ->
      mapOf(
        "name" to head.name,
        "frameMs" to head.frameMs,
        "frames" to head.frames,
        "classes" to head.classes,
        "bytes" to head.byteCount,
      )
    },
    "missingHeads" to missingHeads,
  )

  internal companion object {
    const val FLOAT_BYTES = 4L

    /** Hard guard on retained bytes. A legal take (the SDK caps one at 20 minutes) needs far less. */
    const val MAX_RETAINED_BYTES = 64L * 1024L * 1024L

    /**
     * The heads a native CTC alignment and the calibrated site check need. `conf` is deliberately not retained: the
     * decoded layer already carries its effect through `TajweedToken.confidence`.
     */
    val RETAINED_HEADS = listOf(
      "log_probs",
      "inter1_log_probs",
      "timing_log_probs",
      "gem",
      "attr_qalqalah",
    )

    /**
     * Copies [headNames] (default: [RETAINED_HEADS]) out of the SDK's whole-take [heads]. The SDK documents its
     * arrays as read-only and its own, so every retained head is copied; the SDK objects are not kept. Callers that
     * only need one head (for example `timing_log_probs`) can pass a smaller list to avoid copying unused matrices.
     *
     * Returns null when the copy would exceed [MAX_RETAINED_BYTES] (the caller reports `retained = false`).
     */
    fun capture(
      heads: TajweedHeads,
      takeId: Long,
      sessionId: String? = null,
      modelId: String?,
      modelBuild: String?,
      calibrationSha256: String?,
      requestedContext: String?,
      modelDefaultContext: String?,
      audioDurationMs: Long? = null,
      modelDurationMs: Long? = null,
      decodedTokens: List<SnapshotDecodedToken> = emptyList(),
      headNames: List<String> = RETAINED_HEADS,
    ): Result {
      val startedAtMs = android.os.SystemClock.elapsedRealtime()

      // size the copy first, so an over-limit take never allocates the second array
      val sources = ArrayList<TajweedHead>(headNames.size)
      val missing = ArrayList<String>(headNames.size)
      var plannedBytes = 0L
      for (name in headNames) {
        val head = heads[name]
        if (head == null) {
          missing.add(name)
          continue
        }
        val bytes = head.values.size.toLong() * FLOAT_BYTES
        plannedBytes += bytes
        if (plannedBytes > MAX_RETAINED_BYTES) {
          return Result(
            snapshot = null,
            copyDurationMs = android.os.SystemClock.elapsedRealtime() - startedAtMs,
            missingHeads = missing,
            plannedBytes = plannedBytes,
          )
        }
        sources.add(head)
      }

      val copies = ArrayList<HeadCopy>(sources.size)
      for (head in sources) {
        copies.add(
          HeadCopy(
            name = head.name,
            frameMs = head.frameMs,
            frames = head.frames,
            classes = head.classes,
            values = head.values.copyOf(),
          ),
        )
      }

      val elapsed = android.os.SystemClock.elapsedRealtime() - startedAtMs
      val resolvedModelDurationMs = modelDurationMs
        ?: copies.firstOrNull { it.name == "timing_log_probs" }?.let { it.frames.toLong() * it.frameMs.toLong() }
        ?: copies.firstOrNull { it.frameMs == 40 }?.let { it.frames.toLong() * it.frameMs.toLong() }
        ?: 0L
      return Result(
        snapshot = if (copies.isEmpty()) {
          null
        } else {
          TakeSnapshot(
            takeId = takeId,
            sessionId = sessionId,
            modelId = modelId,
            modelBuild = modelBuild,
            calibrationSha256 = calibrationSha256,
            requestedContext = requestedContext,
            modelDefaultContext = modelDefaultContext,
            audioDurationMs = audioDurationMs,
            modelDurationMs = resolvedModelDurationMs,
            heads = copies,
            copyDurationMs = elapsed,
            missingHeads = missing,
            decodedTokens = decodedTokens,
          )
        },
        copyDurationMs = elapsed,
        missingHeads = missing,
        plannedBytes = plannedBytes,
      )
    }

    class Result(
      val snapshot: TakeSnapshot?,
      val copyDurationMs: Long,
      val missingHeads: List<String>,
      val plannedBytes: Long,
    )
  }
}

/**
 * The single snapshot slot. One take at a time, so bounding the store to one snapshot is enough; installing another
 * releases the previous copy instead of accumulating memory across takes.
 */
internal object TakeSnapshotStore {
  private val lock = Any()
  private var current: TakeSnapshot? = null

  /** Installs [snapshot], dropping (and so freeing) whatever was there. */
  fun put(snapshot: TakeSnapshot) {
    synchronized(lock) { current = snapshot }
  }

  fun peek(): TakeSnapshot? = synchronized(lock) { current }

  /**
   * Frees the retained copy. With a [takeId] the release only happens when it names the current snapshot, so a late
   * release from the JS side cannot discard a newer take.
   */
  fun release(takeId: Long? = null): Boolean = synchronized(lock) {
    val held = current ?: return false
    if (takeId != null && takeId != held.takeId) return false
    current = null
    true
  }

  fun clearIfIncompatible(
    modelId: String?,
    modelBuild: String?,
    calibrationSha256: String?,
  ): Boolean = synchronized(lock) {
    val held = current ?: return false
    val mismatch =
      held.modelId != modelId ||
        held.modelBuild != modelBuild ||
        (held.calibrationSha256 != null && calibrationSha256 != null && held.calibrationSha256 != calibrationSha256)
    if (mismatch) {
      current = null
      true
    } else {
      false
    }
  }

  fun clear() {
    synchronized(lock) { current = null }
  }
}
