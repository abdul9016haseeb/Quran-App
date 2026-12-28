package com.tamilquran.tajweedengine

/**
 * Pure Kotlin bridge between retained `TakeSnapshot` metadata/head arrays and [AyahTimingAligner].
 * Isolated from Android/Expo runtime objects so lifecycle/compatibility checks can be verified on JVM.
 */
data class SnapshotTimingHeadData(
  val frameMs: Int,
  val frames: Int,
  val classes: Int,
  val values: FloatArray,
)

data class SnapshotModelIdentity(
  val modelId: String?,
  val modelBuild: String?,
  val calibrationSha256: String?,
)

data class SnapshotReferenceWordData(
  val index: Int,
  val offset: Int,
  val units: IntArray,
)

data class SnapshotAlignmentSuccess(
  val takeId: Long,
  val surah: Int,
  val ayah: Int,
  val timingClasses: Int,
  val alignDurationMs: Double,
  val alignment: AlignmentResult,
)

sealed interface SnapshotAlignmentOutcome {
  data class Success(val result: SnapshotAlignmentSuccess) : SnapshotAlignmentOutcome

  data class Failure(
    val code: String,
    val message: String,
  ) : SnapshotAlignmentOutcome
}

object TakeSnapshotAligner {
  const val TIMING_HEAD_NAME: String = "timing_log_probs"
  const val EXPECTED_TIMING_FRAME_MS: Int = AyahTimingAligner.DEFAULT_FRAME_MS

  fun align(
    takeId: Long,
    expectedTakeId: Long?,
    snapshotIdentity: SnapshotModelIdentity,
    activeIdentity: SnapshotModelIdentity,
    timingHead: SnapshotTimingHeadData?,
    missingHeads: List<String>,
    surah: Int,
    ayah: Int,
    referenceUnits: IntArray,
    referenceWords: List<SnapshotReferenceWordData>,
  ): SnapshotAlignmentOutcome {
    if (expectedTakeId != null && takeId != expectedTakeId) {
      return SnapshotAlignmentOutcome.Failure(
        code = "snapshot_take_mismatch",
        message = "Requested takeId=$expectedTakeId does not match retained snapshot takeId=$takeId.",
      )
    }

    if (
      snapshotIdentity.modelId != activeIdentity.modelId ||
      snapshotIdentity.modelBuild != activeIdentity.modelBuild
    ) {
      return SnapshotAlignmentOutcome.Failure(
        code = "snapshot_model_mismatch",
        message = "Snapshot takeId=$takeId (${snapshotIdentity.modelId}/${snapshotIdentity.modelBuild}) does not match active model (${activeIdentity.modelId}/${activeIdentity.modelBuild}).",
      )
    }

    if (
      snapshotIdentity.calibrationSha256 != null &&
      activeIdentity.calibrationSha256 != null &&
      snapshotIdentity.calibrationSha256 != activeIdentity.calibrationSha256
    ) {
      return SnapshotAlignmentOutcome.Failure(
        code = "snapshot_model_mismatch",
        message = "Snapshot takeId=$takeId calibration does not match active model calibration.",
      )
    }

    if (timingHead == null) {
      return SnapshotAlignmentOutcome.Failure(
        code = "timing_head_missing",
        message = "Retained snapshot takeId=$takeId has no $TIMING_HEAD_NAME head (missingHeads=$missingHeads).",
      )
    }

    if (timingHead.frameMs != EXPECTED_TIMING_FRAME_MS) {
      return SnapshotAlignmentOutcome.Failure(
        code = "invalid_timing_head",
        message = "$TIMING_HEAD_NAME frameMs must be $EXPECTED_TIMING_FRAME_MS (got ${timingHead.frameMs}).",
      )
    }

    val alignmentRef = AlignmentReference(
      units = referenceUnits,
      words = referenceWords.map { word ->
        AlignmentReferenceWord(
          index = word.index,
          offset = word.offset,
          units = word.units,
        )
      },
    )

    val startedNs = System.nanoTime()
    val outcome = AyahTimingAligner.align(
      AlignmentInput(
        timingLogProbs = timingHead.values,
        frameCount = timingHead.frames,
        classCount = timingHead.classes,
        frameMs = timingHead.frameMs,
        reference = alignmentRef,
      ),
    )
    val alignDurationMs = (System.nanoTime() - startedNs) / 1_000_000.0

    return when (outcome) {
      is AlignmentOutcome.Failure -> SnapshotAlignmentOutcome.Failure(
        code = outcome.code.name.lowercase(),
        message = outcome.message,
      )
      is AlignmentOutcome.Success -> SnapshotAlignmentOutcome.Success(
        SnapshotAlignmentSuccess(
          takeId = takeId,
          surah = surah,
          ayah = ayah,
          timingClasses = timingHead.classes,
          alignDurationMs = alignDurationMs,
          alignment = outcome.result,
        ),
      )
    }
  }
}
