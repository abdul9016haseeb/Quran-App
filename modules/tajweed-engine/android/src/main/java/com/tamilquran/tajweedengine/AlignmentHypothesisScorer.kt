package com.tamilquran.tajweedengine

import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max

/**
 * Pure-Kotlin CTC scoring for one explicit, nonblank token sequence.
 *
 * The input values are treated as log potentials unless the caller has established that each row is normalized.
 * Scores are not correctness probabilities. This scorer has no knowledge of Quran words, SDK references or snapshots.
 */
object AlignmentHypothesisScorer {
  const val DEFAULT_NORMALIZATION_TOLERANCE = 1e-3
  const val DEFAULT_MAX_STATE_COUNT = 1_000_000

  private const val NEG_INF = Double.NEGATIVE_INFINITY

  /** Reusable per-call DP buffers for [scorePrepared]; reused across candidate scoring. */
  private class ScoreScratch {
    var emissionClass: IntArray = IntArray(0)
    var skipAllowed: BooleanArray = BooleanArray(0)
    var forwardPrev: DoubleArray = DoubleArray(0)
    var forwardCurr: DoubleArray = DoubleArray(0)
    var viterbiPrev: DoubleArray = DoubleArray(0)
    var viterbiCurr: DoubleArray = DoubleArray(0)

    fun ensure(stateCount: Int) {
      if (forwardPrev.size < stateCount) {
        emissionClass = IntArray(stateCount)
        skipAllowed = BooleanArray(stateCount)
        forwardPrev = DoubleArray(stateCount)
        forwardCurr = DoubleArray(stateCount)
        viterbiPrev = DoubleArray(stateCount)
        viterbiCurr = DoubleArray(stateCount)
      }
    }
  }

  private val scratchLock = Any()
  private val scratch = ScoreScratch()

  /**
   * Validates matrix dimensions, finiteness, and normalization diagnostics once so batch scorers
   * can evaluate many candidate sequences without repeating O(T * K) validation and exp/ln passes.
   */
  fun prepareMatrix(
    logValues: FloatArray,
    frameCount: Int,
    classCount: Int,
    blankToken: Int = 0,
    normalizationTolerance: Double = DEFAULT_NORMALIZATION_TOLERANCE,
  ): PreparedMatrixOutcome {
    if (frameCount <= 0) {
      return PreparedMatrixOutcome.Failure(HypothesisScoreErrorCode.INVALID_FRAME_COUNT, "frameCount must be positive.")
    }
    if (classCount <= 0) {
      return PreparedMatrixOutcome.Failure(HypothesisScoreErrorCode.INVALID_CLASS_COUNT, "classCount must be positive.")
    }
    val expectedValues = frameCount.toLong() * classCount.toLong()
    if (expectedValues != logValues.size.toLong()) {
      return PreparedMatrixOutcome.Failure(
        HypothesisScoreErrorCode.MATRIX_SIZE_MISMATCH,
        "logValues must contain frameCount * classCount values.",
      )
    }
    if (blankToken !in 0 until classCount) {
      return PreparedMatrixOutcome.Failure(
        HypothesisScoreErrorCode.INVALID_BLANK_TOKEN,
        "blankToken must be a valid class index.",
      )
    }
    for (value in logValues) {
      if (!value.isFinite()) {
        return PreparedMatrixOutcome.Failure(
          HypothesisScoreErrorCode.NON_FINITE_LOG_VALUE,
          "logValues must contain only finite values.",
        )
      }
    }
    if (!normalizationTolerance.isFinite() || normalizationTolerance < 0.0) {
      return PreparedMatrixOutcome.Failure(
        HypothesisScoreErrorCode.INVALID_TOLERANCE,
        "normalizationTolerance must be finite and non-negative.",
      )
    }
    val normalization = normalizeDiagnostic(logValues, frameCount, classCount, normalizationTolerance)
    return PreparedMatrixOutcome.Success(
      PreparedHypothesisMatrix(
        logValues = logValues,
        frameCount = frameCount,
        classCount = classCount,
        blankToken = blankToken,
        normalization = normalization,
      ),
    )
  }

  fun scorePrepared(
    prepared: PreparedHypothesisMatrix,
    tokenSequence: IntArray,
    maxStateCount: Int = DEFAULT_MAX_STATE_COUNT,
  ): HypothesisScoreOutcome {
    for (token in tokenSequence) {
      if (token == prepared.blankToken) {
        return HypothesisScoreOutcome.Failure(
          HypothesisScoreErrorCode.SEQUENCE_CONTAINS_BLANK,
          "tokenSequence must contain only nonblank labels.",
        )
      }
      if (token !in 0 until prepared.classCount) {
        return HypothesisScoreOutcome.Failure(
          HypothesisScoreErrorCode.INVALID_SEQUENCE_TOKEN,
          "tokenSequence contains an out-of-range token.",
        )
      }
    }
    if (maxStateCount <= 0) {
      return HypothesisScoreOutcome.Failure(
        HypothesisScoreErrorCode.INVALID_STATE_LIMIT,
        "maxStateCount must be positive.",
      )
    }

    val sequenceLength = tokenSequence.size
    val stateCountLong = sequenceLength.toLong() * 2L + 1L
    if (stateCountLong > maxStateCount.toLong() || stateCountLong > Int.MAX_VALUE.toLong()) {
      return HypothesisScoreOutcome.Failure(
        HypothesisScoreErrorCode.STATE_LIMIT_EXCEEDED,
        "CTC state count exceeds the configured limit.",
      )
    }
    val stateCount = stateCountLong.toInt()
    val logValues = prepared.logValues
    val frameCount = prepared.frameCount
    val classCount = prepared.classCount
    val blankToken = prepared.blankToken
    val normalization = prepared.normalization

    if (sequenceLength == 0) {
      var score = 0.0
      for (frame in 0 until frameCount) {
        score += logValues[frame * classCount + blankToken].toDouble()
      }
      return HypothesisScoreOutcome.Success(
        HypothesisScoreResult(
          forwardLogScore = score,
          viterbiLogScore = score,
          normalization = normalization,
        ),
      )
    }

    return synchronized(scratchLock) {
      val scratch = scratch
      scratch.ensure(stateCount)
      val emissionClass = scratch.emissionClass
      val skipAllowed = scratch.skipAllowed

      // Alternate [blank, label_k, blank, label_{k+1}, ...] with precomputed CTC skip flags.
      emissionClass[0] = blankToken
      skipAllowed[0] = false
      for (k in 0 until sequenceLength) {
        val oddState = 2 * k + 1
        emissionClass[oddState] = tokenSequence[k]
        emissionClass[oddState + 1] = blankToken
        skipAllowed[oddState] = k > 0 && tokenSequence[k] != tokenSequence[k - 1]
        skipAllowed[oddState + 1] = false
      }

      var forwardPrev = scratch.forwardPrev
      var viterbiPrev = scratch.viterbiPrev
      var forwardCurr = scratch.forwardCurr
      var viterbiCurr = scratch.viterbiCurr
      java.util.Arrays.fill(forwardPrev, 0, stateCount, NEG_INF)
      java.util.Arrays.fill(viterbiPrev, 0, stateCount, NEG_INF)
      val first = logValues[emissionClass[0]].toDouble()
      forwardPrev[0] = first
      viterbiPrev[0] = first
      if (stateCount > 1) {
        val firstLabel = logValues[emissionClass[1]].toDouble()
        forwardPrev[1] = firstLabel
        viterbiPrev[1] = firstLabel
      }

      for (frame in 1 until frameCount) {
        val rowOffset = frame * classCount
        // State 0 (leading blank) only transitions from itself.
        val previousForward0 = forwardPrev[0]
        val forward0 = if (previousForward0 == 0.0) 0.0 else previousForward0
        val emission0 = logValues[rowOffset + emissionClass[0]].toDouble()
        forwardCurr[0] = forward0 + emission0
        viterbiCurr[0] = viterbiPrev[0] + emission0

        // State 1 (first label) transitions from state 0 or itself; skip is never allowed.
        if (stateCount > 1) {
          val previousForward1 = logSumExp2(forwardPrev[1], forwardPrev[0])
          val previousViterbi1 = max(viterbiPrev[1], viterbiPrev[0])
          val emission1 = logValues[rowOffset + emissionClass[1]].toDouble()
          forwardCurr[1] = previousForward1 + emission1
          viterbiCurr[1] = previousViterbi1 + emission1
        }

        for (state in 2 until stateCount) {
          val previousForward = if (skipAllowed[state]) {
            logSumExp3(forwardPrev[state], forwardPrev[state - 1], forwardPrev[state - 2])
          } else {
            logSumExp2(forwardPrev[state], forwardPrev[state - 1])
          }
          val previousViterbi = if (skipAllowed[state]) {
            max(viterbiPrev[state], max(viterbiPrev[state - 1], viterbiPrev[state - 2]))
          } else {
            max(viterbiPrev[state], viterbiPrev[state - 1])
          }
          val emission = logValues[rowOffset + emissionClass[state]].toDouble()
          forwardCurr[state] = previousForward + emission
          viterbiCurr[state] = previousViterbi + emission
        }
        val swapForward = forwardPrev
        forwardPrev = forwardCurr
        forwardCurr = swapForward
        val swapViterbi = viterbiPrev
        viterbiPrev = viterbiCurr
        viterbiCurr = swapViterbi
      }

      val lastBlank = stateCount - 1
      val lastLabel = stateCount - 2
      val forward = logSumExp2(forwardPrev[lastBlank], forwardPrev[lastLabel])
      val viterbi = max(viterbiPrev[lastBlank], viterbiPrev[lastLabel])
      if (forward == NEG_INF || viterbi == NEG_INF) {
        return@synchronized HypothesisScoreOutcome.Failure(
          HypothesisScoreErrorCode.NO_VALID_PATH,
          "No CTC path can emit the token sequence in the available frames.",
        )
      }

      HypothesisScoreOutcome.Success(
        HypothesisScoreResult(
          forwardLogScore = forward,
          viterbiLogScore = viterbi,
          normalization = normalization,
        ),
      )
    }
  }

  fun score(
    input: HypothesisScoreInput,
    maxStateCount: Int = DEFAULT_MAX_STATE_COUNT,
    normalizationTolerance: Double = DEFAULT_NORMALIZATION_TOLERANCE,
  ): HypothesisScoreOutcome {
    if (input.frameCount <= 0) {
      return HypothesisScoreOutcome.Failure(HypothesisScoreErrorCode.INVALID_FRAME_COUNT, "frameCount must be positive.")
    }
    if (input.classCount <= 0) {
      return HypothesisScoreOutcome.Failure(HypothesisScoreErrorCode.INVALID_CLASS_COUNT, "classCount must be positive.")
    }
    val expectedValues = input.frameCount.toLong() * input.classCount.toLong()
    if (expectedValues != input.logValues.size.toLong()) {
      return HypothesisScoreOutcome.Failure(
        HypothesisScoreErrorCode.MATRIX_SIZE_MISMATCH,
        "logValues must contain frameCount * classCount values.",
      )
    }
    if (input.blankToken !in 0 until input.classCount) {
      return HypothesisScoreOutcome.Failure(
        HypothesisScoreErrorCode.INVALID_BLANK_TOKEN,
        "blankToken must be a valid class index.",
      )
    }
    for (token in input.tokenSequence) {
      if (token == input.blankToken) {
        return HypothesisScoreOutcome.Failure(
          HypothesisScoreErrorCode.SEQUENCE_CONTAINS_BLANK,
          "tokenSequence must contain only nonblank labels.",
        )
      }
      if (token !in 0 until input.classCount) {
        return HypothesisScoreOutcome.Failure(
          HypothesisScoreErrorCode.INVALID_SEQUENCE_TOKEN,
          "tokenSequence contains an out-of-range token.",
        )
      }
    }
    val preparedOutcome = prepareMatrix(
      logValues = input.logValues,
      frameCount = input.frameCount,
      classCount = input.classCount,
      blankToken = input.blankToken,
      normalizationTolerance = normalizationTolerance,
    )
    return when (preparedOutcome) {
      is PreparedMatrixOutcome.Failure -> HypothesisScoreOutcome.Failure(preparedOutcome.code, preparedOutcome.message)
      is PreparedMatrixOutcome.Success -> scorePrepared(preparedOutcome.matrix, input.tokenSequence, maxStateCount)
    }
  }

  private fun normalizeDiagnostic(
    logValues: FloatArray,
    frameCount: Int,
    classCount: Int,
    tolerance: Double,
  ): FrameNormalizationDiagnostic {
    var maxAbsError = 0.0
    for (frame in 0 until frameCount) {
      val offset = frame * classCount
      var maximum = NEG_INF
      for (classIndex in 0 until classCount) {
        maximum = max(maximum, logValues[offset + classIndex].toDouble())
      }
      var sum = 0.0
      for (classIndex in 0 until classCount) {
        sum += exp(logValues[offset + classIndex].toDouble() - maximum)
      }
      val rowLogSum = maximum + ln(sum)
      maxAbsError = max(maxAbsError, abs(rowLogSum))
    }
    return FrameNormalizationDiagnostic(
      maxAbsRowSumError = maxAbsError,
      tolerance = tolerance,
      normalized = maxAbsError <= tolerance,
    )
  }

  private fun normalizeSingle(value: Double): Double =
    if (value == 0.0) 0.0 else value

  private fun logSumExp2(a: Double, b: Double): Double {
    if (b == NEG_INF) return normalizeSingle(a)
    if (a == NEG_INF) return normalizeSingle(b)
    return if (a >= b) {
      a + ln(1.0 + exp(b - a))
    } else {
      b + ln(1.0 + exp(a - b))
    }
  }

  private fun logSumExp3(a: Double, b: Double, c: Double): Double {
    if (a == NEG_INF) {
      if (b == NEG_INF) return normalizeSingle(c)
      if (c == NEG_INF) return normalizeSingle(b)
      return logSumExp2(b, c)
    }
    if (b == NEG_INF) {
      if (c == NEG_INF) return normalizeSingle(a)
      return logSumExp2(a, c)
    }
    if (c == NEG_INF) return logSumExp2(a, b)
    val maximum = max(a, max(b, c))
    // Avoid exp(0) for whichever term holds the maximum; keep original addition order.
    val sum = when (maximum) {
      a -> 1.0 + exp(b - maximum) + exp(c - maximum)
      b -> exp(a - maximum) + 1.0 + exp(c - maximum)
      else -> exp(a - maximum) + exp(b - maximum) + 1.0
    }
    return maximum + ln(sum)
  }
}

class PreparedHypothesisMatrix internal constructor(
  internal val logValues: FloatArray,
  val frameCount: Int,
  val classCount: Int,
  val blankToken: Int,
  val normalization: FrameNormalizationDiagnostic,
)

sealed interface PreparedMatrixOutcome {
  data class Success(val matrix: PreparedHypothesisMatrix) : PreparedMatrixOutcome
  data class Failure(val code: HypothesisScoreErrorCode, val message: String) : PreparedMatrixOutcome
}

data class HypothesisScoreInput(
  val logValues: FloatArray,
  val frameCount: Int,
  val classCount: Int,
  val tokenSequence: IntArray,
  val blankToken: Int = 0,
)

data class FrameNormalizationDiagnostic(
  val maxAbsRowSumError: Double,
  val tolerance: Double,
  val normalized: Boolean,
)

data class HypothesisScoreResult(
  val forwardLogScore: Double,
  val viterbiLogScore: Double,
  val normalization: FrameNormalizationDiagnostic,
)

enum class HypothesisScoreErrorCode {
  INVALID_FRAME_COUNT,
  INVALID_CLASS_COUNT,
  MATRIX_SIZE_MISMATCH,
  INVALID_BLANK_TOKEN,
  INVALID_SEQUENCE_TOKEN,
  SEQUENCE_CONTAINS_BLANK,
  NON_FINITE_LOG_VALUE,
  INVALID_TOLERANCE,
  INVALID_STATE_LIMIT,
  STATE_LIMIT_EXCEEDED,
  NO_VALID_PATH,
}

sealed class HypothesisScoreOutcome {
  data class Success(val result: HypothesisScoreResult) : HypothesisScoreOutcome()
  data class Failure(val code: HypothesisScoreErrorCode, val message: String) : HypothesisScoreOutcome()
}
