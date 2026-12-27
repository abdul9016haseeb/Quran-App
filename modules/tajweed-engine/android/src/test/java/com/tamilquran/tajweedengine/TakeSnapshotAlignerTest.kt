package com.tamilquran.tajweedengine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class TakeSnapshotAlignerTest {
  private val activeIdentity = SnapshotModelIdentity(
    modelId = "v4.0",
    modelBuild = "5deaf748fe",
    calibrationSha256 = "747b7b4cff040efb",
  )

  private fun buildFatihah11Reference(): Pair<IntArray, List<SnapshotReferenceWordData>> {
    // Verified M1.1b Al-Fatihah 1:1 shape: 4 words with unitCounts [5, 4, 7, 5], 3 separators -> 24 units.
    val wordUnits = arrayOf(
      intArrayOf(3, 32, 13, 25, 32),
      intArrayOf(24, 34, 27, 32),
      intArrayOf(11, 31, 7, 25, 34, 26, 32),
      intArrayOf(11, 31, 7, 35, 25),
    )
    val words = ArrayList<SnapshotReferenceWordData>(4)
    val flat = ArrayList<Int>(24)
    for (wIdx in wordUnits.indices) {
      if (wIdx > 0) flat.add(AyahTimingAligner.WORD_BAR_TOKEN_ID)
      val offset = flat.size
      for (u in wordUnits[wIdx]) flat.add(u)
      words.add(SnapshotReferenceWordData(index = wIdx, offset = offset, units = wordUnits[wIdx]))
    }
    return flat.toIntArray() to words
  }

  private fun buildSyntheticFatihahTimingHead(frames: Int): SnapshotTimingHeadData {
    val classes = AyahTimingAligner.EXPECTED_CLASS_COUNT
    val values = FloatArray(frames * classes) { -8.0f }
    val (flatUnits, _) = buildFatihah11Reference()
    val acousticSeq = flatUnits.filter { it != AyahTimingAligner.WORD_BAR_TOKEN_ID }
    // Frame 0 blank, 2 frames per acoustic unit, remaining trailing blanks.
    var frame = 0
    values[frame * classes + 0] = -0.1f
    frame++
    for (token in acousticSeq) {
      for (rep in 0 until 2) {
        if (frame < frames - 1) {
          values[frame * classes + token] = -0.1f
          frame++
        }
      }
    }
    while (frame < frames) {
      values[frame * classes + 0] = -0.1f
      frame++
    }
    return SnapshotTimingHeadData(
      frameMs = 20,
      frames = frames,
      classes = classes,
      values = values,
    )
  }

  @Test
  fun rejectsMismatchedTakeId() {
    val (units, words) = buildFatihah11Reference()
    val outcome = TakeSnapshotAligner.align(
      takeId = 2L,
      expectedTakeId = 1L,
      snapshotIdentity = activeIdentity,
      activeIdentity = activeIdentity,
      timingHead = buildSyntheticFatihahTimingHead(60),
      missingHeads = emptyList(),
      surah = 1,
      ayah = 1,
      referenceUnits = units,
      referenceWords = words,
    )
    assertTrue(outcome is SnapshotAlignmentOutcome.Failure)
    assertEquals("snapshot_take_mismatch", (outcome as SnapshotAlignmentOutcome.Failure).code)
  }

  @Test
  fun rejectsStaleModelBuildOrCalibration() {
    val (units, words) = buildFatihah11Reference()
    val staleBuildOutcome = TakeSnapshotAligner.align(
      takeId = 1L,
      expectedTakeId = null,
      snapshotIdentity = activeIdentity.copy(modelBuild = "oldbuild"),
      activeIdentity = activeIdentity,
      timingHead = buildSyntheticFatihahTimingHead(60),
      missingHeads = emptyList(),
      surah = 1,
      ayah = 1,
      referenceUnits = units,
      referenceWords = words,
    )
    assertEquals("snapshot_model_mismatch", (staleBuildOutcome as SnapshotAlignmentOutcome.Failure).code)

    val staleCalOutcome = TakeSnapshotAligner.align(
      takeId = 1L,
      expectedTakeId = null,
      snapshotIdentity = activeIdentity.copy(calibrationSha256 = "other"),
      activeIdentity = activeIdentity,
      timingHead = buildSyntheticFatihahTimingHead(60),
      missingHeads = emptyList(),
      surah = 1,
      ayah = 1,
      referenceUnits = units,
      referenceWords = words,
    )
    assertEquals("snapshot_model_mismatch", (staleCalOutcome as SnapshotAlignmentOutcome.Failure).code)
  }

  @Test
  fun rejectsMissingTimingHeadAndWrong40msGrid() {
    val (units, words) = buildFatihah11Reference()
    val missing = TakeSnapshotAligner.align(
      takeId = 1L,
      expectedTakeId = null,
      snapshotIdentity = activeIdentity,
      activeIdentity = activeIdentity,
      timingHead = null,
      missingHeads = listOf("timing_log_probs"),
      surah = 1,
      ayah = 1,
      referenceUnits = units,
      referenceWords = words,
    )
    assertEquals("timing_head_missing", (missing as SnapshotAlignmentOutcome.Failure).code)

    val wrongGrid = TakeSnapshotAligner.align(
      takeId = 1L,
      expectedTakeId = null,
      snapshotIdentity = activeIdentity,
      activeIdentity = activeIdentity,
      timingHead = buildSyntheticFatihahTimingHead(60).copy(frameMs = 40),
      missingHeads = emptyList(),
      surah = 1,
      ayah = 1,
      referenceUnits = units,
      referenceWords = words,
    )
    assertEquals("invalid_timing_head", (wrongGrid as SnapshotAlignmentOutcome.Failure).code)
  }

  @Test
  fun alignsFatihah11ShapeDeterministically() {
    val (units, words) = buildFatihah11Reference()
    val head = buildSyntheticFatihahTimingHead(60)
    val first = TakeSnapshotAligner.align(
      takeId = 7L,
      expectedTakeId = 7L,
      snapshotIdentity = activeIdentity,
      activeIdentity = activeIdentity,
      timingHead = head,
      missingHeads = emptyList(),
      surah = 1,
      ayah = 1,
      referenceUnits = units,
      referenceWords = words,
    ) as SnapshotAlignmentOutcome.Success

    val second = TakeSnapshotAligner.align(
      takeId = 7L,
      expectedTakeId = 7L,
      snapshotIdentity = activeIdentity,
      activeIdentity = activeIdentity,
      timingHead = head,
      missingHeads = emptyList(),
      surah = 1,
      ayah = 1,
      referenceUnits = units,
      referenceWords = words,
    ) as SnapshotAlignmentOutcome.Success

    assertEquals(7L, first.result.takeId)
    assertEquals(21, first.result.alignment.diagnostics.acousticUnitCount)
    assertEquals(listOf(5, 4, 7, 5), first.result.alignment.wordTimings.map { it.unitCount })
    assertEquals(first.result.alignment.wordTimings, second.result.alignment.wordTimings)
    assertEquals(first.result.alignment.totalScore, second.result.alignment.totalScore, 0.0)
  }

  @Test
  fun preservesDistinctionBetweenConsumedAudioDurationAndModelOutputDuration() {
    val (units, words) = buildFatihah11Reference()
    // Simulate Husary/Saood shape: 176 frames @ 20 ms = 3520 ms model output, 2721 ms actual audio.
    val modelFrames = 176
    val head = buildSyntheticFatihahTimingHead(modelFrames)
    val outcome = TakeSnapshotAligner.align(
      takeId = 5L,
      expectedTakeId = 5L,
      snapshotIdentity = activeIdentity,
      activeIdentity = activeIdentity,
      timingHead = head,
      missingHeads = emptyList(),
      surah = 1,
      ayah = 1,
      referenceUnits = units,
      referenceWords = words,
    ) as SnapshotAlignmentOutcome.Success

    val alignment = outcome.result.alignment
    val modelDurationMs = alignment.frameCount.toLong() * alignment.frameMs.toLong()
    val simulatedAudioDurationMs = 2721L
    assertEquals(3520L, modelDurationMs)
    assertTrue(alignment.wordTimings.last().endMs.toLong() <= simulatedAudioDurationMs)
    assertTrue(alignment.wordTimings.zipWithNext().all { (a, b) -> a.endMs <= b.startMs })
    assertTrue(alignment.wordTimings.all { it.startMs >= 0 && it.endMs >= it.startMs })
  }

  @Test
  fun propagatesInsufficientFramesFailureCode() {
    val (units, words) = buildFatihah11Reference()
    val outcome = TakeSnapshotAligner.align(
      takeId = 1L,
      expectedTakeId = null,
      snapshotIdentity = activeIdentity,
      activeIdentity = activeIdentity,
      timingHead = buildSyntheticFatihahTimingHead(10), // 10 < 21 acoustic units
      missingHeads = emptyList(),
      surah = 1,
      ayah = 1,
      referenceUnits = units,
      referenceWords = words,
    )
    assertEquals("insufficient_frames", (outcome as SnapshotAlignmentOutcome.Failure).code)
  }
}
