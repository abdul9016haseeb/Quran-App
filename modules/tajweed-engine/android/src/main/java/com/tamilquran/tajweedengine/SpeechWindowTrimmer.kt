package com.tamilquran.tajweedengine

import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min

/**
 * Pure, deterministic trimmer for leading and trailing non-speech (CTC blank)
 * frames in a whole-take `timing_log_probs` matrix.
 *
 * Motivation (verified on live Waydroid takes):
 * - A 7.5s silent/breath lead-in on `62:6` (Row 16) inflated `REPETITION` to
 *   `+151.4` and `SUBSTITUTION` to `+175.6` purely by giving the forced aligner
 *   extra tokens to absorb dead lead-in frames.
 * - Slicing dead margins before `prepareMatrix()` removes that distortion AND
 *   avoids redundant DP work on silent frames, while preserving original
 *   `untrimmedFrameCount` and `decodedTokens` timestamps.
 *
 * Safety rules:
 * - Never collapses a matrix to zero frames (all-blank or non-finite inputs
 *   fall back to the original untrimmed matrix).
 * - Keeps a conservative safety pad (`±300ms` = `±15` frames at 20 ms/frame).
 * - Uses numerically stable row softmax so both normalized log-probabilities
 *   and unnormalized log-potentials behave consistently.
 * - Requires sustained activity (`minConsecutiveActiveFrames = 3`, i.e., 60 ms)
 *   so isolated single-frame clicks or breath pops at take edges cannot defeat
 *   trimming.
 */
internal object SpeechWindowTrimmer {
  const val DEFAULT_MAX_BLANK_PROB = 0.90
  const val DEFAULT_SAFETY_PAD_FRAMES = 15
  const val DEFAULT_MIN_CONSECUTIVE_ACTIVE_FRAMES = 3

  data class TrimWindow(
    val startFrame: Int,
    val endFrame: Int,
    val untrimmedFrameCount: Int,
    val trimmedLeadingMs: Int,
    val trimmedTrailingMs: Int,
  ) {
    val frameCount: Int get() = endFrame - startFrame
    val wasTrimmed: Boolean get() = startFrame > 0 || endFrame < untrimmedFrameCount
  }

  data class TrimmedMatrix(
    val values: FloatArray,
    val window: TrimWindow,
  )

  fun findWindow(
    logValues: FloatArray,
    frameCount: Int,
    classCount: Int,
    blankToken: Int,
    frameMs: Int,
    maxBlankProb: Double = DEFAULT_MAX_BLANK_PROB,
    safetyPadFrames: Int = DEFAULT_SAFETY_PAD_FRAMES,
    minConsecutiveActiveFrames: Int = DEFAULT_MIN_CONSECUTIVE_ACTIVE_FRAMES,
  ): TrimWindow {
    val fallback = TrimWindow(
      startFrame = 0,
      endFrame = frameCount,
      untrimmedFrameCount = frameCount,
      trimmedLeadingMs = 0,
      trimmedTrailingMs = 0,
    )
    if (
      frameCount <= 0 ||
      classCount <= 0 ||
      blankToken < 0 ||
      blankToken >= classCount ||
      frameMs <= 0 ||
      safetyPadFrames < 0 ||
      minConsecutiveActiveFrames <= 0 ||
      logValues.size != frameCount * classCount
    ) {
      return fallback
    }

    var firstActive = -1
    var lastActive = -1
    var consecutiveActive = 0

    for (t in 0 until frameCount) {
      val rowOffset = t * classCount
      var maxLog = Float.NEGATIVE_INFINITY
      for (c in 0 until classCount) {
        val v = logValues[rowOffset + c]
        if (!v.isFinite()) {
          // Let downstream matrix validation report malformed values cleanly.
          return fallback
        }
        if (v > maxLog) {
          maxLog = v
        }
      }

      var sumExp = 0.0
      for (c in 0 until classCount) {
        sumExp += exp((logValues[rowOffset + c] - maxLog).toDouble())
      }
      if (!sumExp.isFinite() || sumExp <= 0.0) {
        return fallback
      }
      val blankProb = exp((logValues[rowOffset + blankToken] - maxLog).toDouble()) / sumExp
      if (blankProb < maxBlankProb) {
        consecutiveActive += 1
        if (consecutiveActive >= minConsecutiveActiveFrames) {
          val runStart = t - consecutiveActive + 1
          if (firstActive < 0) {
            firstActive = runStart
          }
          lastActive = t
        }
      } else {
        consecutiveActive = 0
      }
    }

    if (firstActive < 0 || lastActive < firstActive) {
      return fallback
    }

    val startFrame = max(0, firstActive - safetyPadFrames)
    val endFrame = min(frameCount, lastActive + safetyPadFrames + 1)
    if (endFrame <= startFrame || (startFrame == 0 && endFrame == frameCount)) {
      return fallback
    }

    return TrimWindow(
      startFrame = startFrame,
      endFrame = endFrame,
      untrimmedFrameCount = frameCount,
      trimmedLeadingMs = startFrame * frameMs,
      trimmedTrailingMs = (frameCount - endFrame) * frameMs,
    )
  }

  fun trim(
    logValues: FloatArray,
    frameCount: Int,
    classCount: Int,
    blankToken: Int,
    frameMs: Int,
    maxBlankProb: Double = DEFAULT_MAX_BLANK_PROB,
    safetyPadFrames: Int = DEFAULT_SAFETY_PAD_FRAMES,
    minConsecutiveActiveFrames: Int = DEFAULT_MIN_CONSECUTIVE_ACTIVE_FRAMES,
  ): TrimmedMatrix {
    val window = findWindow(
      logValues = logValues,
      frameCount = frameCount,
      classCount = classCount,
      blankToken = blankToken,
      frameMs = frameMs,
      maxBlankProb = maxBlankProb,
      safetyPadFrames = safetyPadFrames,
      minConsecutiveActiveFrames = minConsecutiveActiveFrames,
    )
    if (!window.wasTrimmed) {
      return TrimmedMatrix(values = logValues, window = window)
    }
    val fromIndex = window.startFrame * classCount
    val toIndex = window.endFrame * classCount
    return TrimmedMatrix(
      values = logValues.copyOfRange(fromIndex, toIndex),
      window = window,
    )
  }
}
