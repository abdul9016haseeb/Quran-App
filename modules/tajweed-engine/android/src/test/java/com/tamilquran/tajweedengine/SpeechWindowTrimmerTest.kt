package com.tamilquran.tajweedengine

import kotlin.math.ln
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class SpeechWindowTrimmerTest {
  private val classCount = 38
  private val frameMs = 20

  private fun fillBlankRow(matrix: FloatArray, frame: Int) {
    val offset = frame * classCount
    val otherProb = 0.02 / (classCount - 1)
    for (c in 0 until classCount) {
      matrix[offset + c] = if (c == 0) ln(0.98).toFloat() else ln(otherProb).toFloat()
    }
  }

  private fun fillActiveRow(matrix: FloatArray, frame: Int, tokenId: Int) {
    val offset = frame * classCount
    val otherProb = 0.10 / (classCount - 1)
    for (c in 0 until classCount) {
      matrix[offset + c] = if (c == tokenId) ln(0.90).toFloat() else ln(otherProb).toFloat()
    }
  }

  @Test
  fun trimsLongLeadingAndTrailingSilenceWithConservativeSafetyPad() {
    val totalFrames = 500 // 10.0s
    val matrix = FloatArray(totalFrames * classCount)
    for (t in 0 until totalFrames) {
      if (t in 200..300) {
        fillActiveRow(matrix, t, 24)
      } else {
        fillBlankRow(matrix, t)
      }
    }

    val trimmed = SpeechWindowTrimmer.trim(
      logValues = matrix,
      frameCount = totalFrames,
      classCount = classCount,
      blankToken = 0,
      frameMs = frameMs,
      safetyPadFrames = 15, // 300ms
    )

    assertTrue(trimmed.window.wasTrimmed)
    assertEquals(185, trimmed.window.startFrame)
    assertEquals(316, trimmed.window.endFrame)
    assertEquals(131, trimmed.window.frameCount)
    assertEquals(3700, trimmed.window.trimmedLeadingMs)
    assertEquals(3680, trimmed.window.trimmedTrailingMs)
    assertEquals(totalFrames, trimmed.window.untrimmedFrameCount)
    assertEquals(131 * classCount, trimmed.values.size)
  }

  @Test
  fun keepsMatrixUntrimmedWhenActiveFramesStartAndEndWithinSafetyPad() {
    val totalFrames = 40
    val matrix = FloatArray(totalFrames * classCount)
    for (t in 0 until totalFrames) {
      if (t in 5..35) {
        fillActiveRow(matrix, t, 11)
      } else {
        fillBlankRow(matrix, t)
      }
    }

    val trimmed = SpeechWindowTrimmer.trim(
      logValues = matrix,
      frameCount = totalFrames,
      classCount = classCount,
      blankToken = 0,
      frameMs = frameMs,
      safetyPadFrames = 15,
    )

    assertFalse(trimmed.window.wasTrimmed)
    assertSame(matrix, trimmed.values)
    assertEquals(0, trimmed.window.trimmedLeadingMs)
    assertEquals(0, trimmed.window.trimmedTrailingMs)
  }

  @Test
  fun fallsBackSafelyOnAllBlankAndNonFiniteMatrices() {
    val totalFrames = 50
    val allBlank = FloatArray(totalFrames * classCount)
    for (t in 0 until totalFrames) {
      fillBlankRow(allBlank, t)
    }

    val blankResult = SpeechWindowTrimmer.trim(
      logValues = allBlank,
      frameCount = totalFrames,
      classCount = classCount,
      blankToken = 0,
      frameMs = frameMs,
    )
    assertFalse(blankResult.window.wasTrimmed)
    assertEquals(totalFrames, blankResult.window.frameCount)

    val withNaN = allBlank.copyOf()
    withNaN[10] = Float.NaN
    val nanResult = SpeechWindowTrimmer.trim(
      logValues = withNaN,
      frameCount = totalFrames,
      classCount = classCount,
      blankToken = 0,
      frameMs = frameMs,
    )
    assertFalse(nanResult.window.wasTrimmed)
    assertSame(withNaN, nanResult.values)
  }

  @Test
  fun ignoresIsolatedSingleFrameNoiseBlipsAtTakeEdges() {
    val totalFrames = 300 // 6.0s
    val matrix = FloatArray(totalFrames * classCount)
    for (t in 0 until totalFrames) {
      if (t == 2 || t == 297 || t in 100..150) {
        fillActiveRow(matrix, t, 24)
      } else {
        fillBlankRow(matrix, t)
      }
    }

    val trimmed = SpeechWindowTrimmer.trim(
      logValues = matrix,
      frameCount = totalFrames,
      classCount = classCount,
      blankToken = 0,
      frameMs = frameMs,
      safetyPadFrames = 15,
    )

    assertTrue(trimmed.window.wasTrimmed)
    // Edge clicks at t=2 and t=297 are ignored; real run is 100..150 -> padded 85..166.
    assertEquals(85, trimmed.window.startFrame)
    assertEquals(166, trimmed.window.endFrame)
    assertEquals(1700, trimmed.window.trimmedLeadingMs)
    assertEquals(2680, trimmed.window.trimmedTrailingMs)
  }
}
