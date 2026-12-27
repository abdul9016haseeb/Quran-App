package com.tamilquran.tajweedengine

import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AlignmentHypothesisScorerTest {
  private fun sampleMatrix(rows: Int, columns: Int): FloatArray {
    return FloatArray(rows * columns) { index ->
      val row = index / columns
      val column = index % columns
      (-0.2 - 0.35 * ((row * 3 + column * 2) % 7)).toFloat()
    }
  }

  private fun requireSuccess(
    input: HypothesisScoreInput,
    maxStateCount: Int = AlignmentHypothesisScorer.DEFAULT_MAX_STATE_COUNT,
  ): HypothesisScoreResult {
    return when (val outcome = AlignmentHypothesisScorer.score(input, maxStateCount = maxStateCount)) {
      is HypothesisScoreOutcome.Success -> outcome.result
      is HypothesisScoreOutcome.Failure -> throw AssertionError("Expected success, got ${outcome.code}: ${outcome.message}")
    }
  }

  private fun requireFailure(
    input: HypothesisScoreInput,
    expected: HypothesisScoreErrorCode,
  ): HypothesisScoreOutcome.Failure {
    return when (val outcome = AlignmentHypothesisScorer.score(input)) {
      is HypothesisScoreOutcome.Failure -> {
        assertEquals(expected, outcome.code)
        outcome
      }
      is HypothesisScoreOutcome.Success -> throw AssertionError("Expected $expected, got success")
    }
  }

  private fun exhaustiveScores(
    values: FloatArray,
    frameCount: Int,
    classCount: Int,
    tokenSequence: IntArray,
    blankToken: Int,
  ): Pair<Double, Double> {
    val path = IntArray(frameCount)
    var sum = Double.NEGATIVE_INFINITY
    var best = Double.NEGATIVE_INFINITY
    fun visit(frame: Int) {
      if (frame == frameCount) {
        if (!collapsesTo(path, tokenSequence, blankToken)) return
        var score = 0.0
        for (t in 0 until frameCount) {
          score += values[t * classCount + path[t]].toDouble()
        }
        sum = logAdd(sum, score)
        best = max(best, score)
        return
      }
      for (token in 0 until classCount) {
        path[frame] = token
        visit(frame + 1)
      }
    }
    visit(0)
    return sum to best
  }

  private fun collapsesTo(path: IntArray, sequence: IntArray, blankToken: Int): Boolean {
    val output = ArrayList<Int>()
    var previous = -1
    for (token in path) {
      if (token == blankToken) {
        previous = -1
      } else {
        if (token != previous) output.add(token)
        previous = token
      }
    }
    if (output.size != sequence.size) return false
    for (index in sequence.indices) {
      if (output[index] != sequence[index]) return false
    }
    return true
  }

  private fun logAdd(a: Double, b: Double): Double {
    if (a == Double.NEGATIVE_INFINITY) return b
    if (b == Double.NEGATIVE_INFINITY) return a
    val maximum = max(a, b)
    return maximum + ln(exp(a - maximum) + exp(b - maximum))
  }

  @Test
  fun forwardAndViterbiMatchExhaustiveEnumeration() {
    val sequences = listOf(
      intArrayOf(),
      intArrayOf(1),
      intArrayOf(1, 2),
      intArrayOf(1, 1),
      intArrayOf(1, 2, 1),
    )
    val values = sampleMatrix(5, 3)
    for (sequence in sequences) {
      val expected = exhaustiveScores(values, 5, 3, sequence, 0)
      val result = requireSuccess(HypothesisScoreInput(values, 5, 3, sequence))
      assertEquals("forward for ${sequence.contentToString()}", expected.first, result.forwardLogScore, 1e-9)
      assertEquals("viterbi for ${sequence.contentToString()}", expected.second, result.viterbiLogScore, 1e-9)
      assertTrue(result.forwardLogScore >= result.viterbiLogScore)
    }
  }

  @Test
  fun forwardSumsPathsWhileViterbiSelectsOne() {
    val values = floatArrayOf(
      ln(0.5).toFloat(), ln(0.3).toFloat(), ln(0.2).toFloat(),
      ln(0.2).toFloat(), ln(0.6).toFloat(), ln(0.2).toFloat(),
      ln(0.3).toFloat(), ln(0.3).toFloat(), ln(0.4).toFloat(),
    )
    val result = requireSuccess(HypothesisScoreInput(values, 3, 3, intArrayOf(1)))
    val expected = exhaustiveScores(values, 3, 3, intArrayOf(1), 0)
    assertEquals(expected.first, result.forwardLogScore, 1e-9)
    assertEquals(expected.second, result.viterbiLogScore, 1e-9)
    assertTrue(result.forwardLogScore > result.viterbiLogScore)
  }

  @Test
  fun repeatedLabelsRequireAnInterveningBlank() {
    val values = floatArrayOf(
      ln(0.1).toFloat(), ln(0.8).toFloat(), ln(0.1).toFloat(),
      ln(0.1).toFloat(), ln(0.8).toFloat(), ln(0.1).toFloat(),
    )
    val impossible = HypothesisScoreInput(values, 2, 3, intArrayOf(1, 1))
    requireFailure(impossible, HypothesisScoreErrorCode.NO_VALID_PATH)

    val threeFrames = sampleMatrix(3, 3)
    val expected = exhaustiveScores(threeFrames, 3, 3, intArrayOf(1, 1), 0)
    val result = requireSuccess(HypothesisScoreInput(threeFrames, 3, 3, intArrayOf(1, 1)))
    assertEquals(expected.first, result.forwardLogScore, 1e-9)
    assertEquals(expected.second, result.viterbiLogScore, 1e-9)
  }

  @Test
  fun blankTokenIsConfigurable() {
    val values = sampleMatrix(4, 3)
    val sequence = intArrayOf(0, 1)
    val expected = exhaustiveScores(values, 4, 3, sequence, 2)
    val result = requireSuccess(
      HypothesisScoreInput(
        logValues = values,
        frameCount = 4,
        classCount = 3,
        tokenSequence = sequence,
        blankToken = 2,
      ),
    )
    assertEquals(expected.first, result.forwardLogScore, 1e-9)
    assertEquals(expected.second, result.viterbiLogScore, 1e-9)
  }

  @Test
  fun emptySequenceUsesOnlyTheBlankClass() {
    val values = sampleMatrix(3, 3)
    val result = requireSuccess(HypothesisScoreInput(values, 3, 3, intArrayOf()))
    val expected = (0 until 3).sumOf { values[it * 3].toDouble() }
    assertEquals(expected, result.forwardLogScore, 0.0)
    assertEquals(expected, result.viterbiLogScore, 0.0)
  }

  @Test
  fun emptySequenceUsesNonZeroBlankClass() {
    val values = sampleMatrix(3, 3)
    val result = requireSuccess(
      HypothesisScoreInput(values, 3, 3, intArrayOf(), blankToken = 2),
    )
    val expected = (0 until 3).sumOf { values[it * 3 + 2].toDouble() }
    assertEquals(expected, result.forwardLogScore, 0.0)
    assertEquals(expected, result.viterbiLogScore, 0.0)
  }

  @Test
  fun repeatedScoringIsDeterministic() {
    val values = sampleMatrix(6, 4)
    val sequence = intArrayOf(1, 2, 1, 3)
    val original = values.copyOf()
    val first = requireSuccess(HypothesisScoreInput(values, 6, 4, sequence)).also {
      assertArrayEquals(original, values, 0.0f)
    }
    repeat(3) {
      val result = requireSuccess(HypothesisScoreInput(values, 6, 4, sequence))
      assertEquals(first.forwardLogScore, result.forwardLogScore, 0.0)
      assertEquals(first.viterbiLogScore, result.viterbiLogScore, 0.0)
      assertEquals(first.normalization.maxAbsRowSumError, result.normalization.maxAbsRowSumError, 0.0)
      assertEquals(first.normalization.tolerance, result.normalization.tolerance, 0.0)
      assertEquals(first.normalization.normalized, result.normalization.normalized)
    }
  }

  @Test
  fun normalizationDiagnosticReportsRowSumErrorWithoutMutatingInput() {
    val normalized = floatArrayOf(
      ln(0.5).toFloat(), ln(0.3).toFloat(), ln(0.2).toFloat(),
      ln(0.25).toFloat(), ln(0.25).toFloat(), ln(0.5).toFloat(),
    )
    val normalizedCopy = normalized.copyOf()
    val good = requireSuccess(HypothesisScoreInput(normalized, 2, 3, intArrayOf(1)))
    assertTrue(good.normalization.normalized)
    assertTrue(good.normalization.maxAbsRowSumError < 1e-6)
    assertArrayEquals(normalizedCopy, normalized, 0.0f)

    val unnormalized = FloatArray(6)
    val unnormalizedCopy = unnormalized.copyOf()
    val bad = requireSuccess(HypothesisScoreInput(unnormalized, 2, 3, intArrayOf(1)))
    assertFalse(bad.normalization.normalized)
    assertEquals(ln(3.0), bad.normalization.maxAbsRowSumError, 1e-9)
    assertArrayEquals(unnormalizedCopy, unnormalized, 0.0f)
  }

  @Test
  fun rejectsMalformedMatricesAndTokens() {
    val values = sampleMatrix(2, 3)
    requireFailure(
      HypothesisScoreInput(values, 0, 3, intArrayOf(1)),
      HypothesisScoreErrorCode.INVALID_FRAME_COUNT,
    )
    requireFailure(
      HypothesisScoreInput(values, 2, 0, intArrayOf(1)),
      HypothesisScoreErrorCode.INVALID_CLASS_COUNT,
    )
    requireFailure(
      HypothesisScoreInput(values, 2, 3, intArrayOf(1), blankToken = 3),
      HypothesisScoreErrorCode.INVALID_BLANK_TOKEN,
    )
    requireFailure(
      HypothesisScoreInput(FloatArray(5), 2, 3, intArrayOf(1)),
      HypothesisScoreErrorCode.MATRIX_SIZE_MISMATCH,
    )
    requireFailure(
      HypothesisScoreInput(FloatArray(6), 2, 3, intArrayOf(3)),
      HypothesisScoreErrorCode.INVALID_SEQUENCE_TOKEN,
    )
    requireFailure(
      HypothesisScoreInput(FloatArray(6), 2, 3, intArrayOf(0)),
      HypothesisScoreErrorCode.SEQUENCE_CONTAINS_BLANK,
    )
    val invalid = values.copyOf()
    invalid[2] = Float.NaN
    requireFailure(
      HypothesisScoreInput(invalid, 2, 3, intArrayOf(1)),
      HypothesisScoreErrorCode.NON_FINITE_LOG_VALUE,
    )

  }

  @Test
  fun rejectsInfiniteMatrixValuesAndNonFiniteTolerances() {
    val base = sampleMatrix(2, 3)
    for (invalidValue in listOf(Float.POSITIVE_INFINITY, Float.NEGATIVE_INFINITY)) {
      val values = base.copyOf()
      values[1] = invalidValue
      requireFailure(
        HypothesisScoreInput(values, 2, 3, intArrayOf(1)),
        HypothesisScoreErrorCode.NON_FINITE_LOG_VALUE,
      )
    }

    val input = HypothesisScoreInput(base, 2, 3, intArrayOf(1))
    for (tolerance in listOf(Double.NaN, Double.POSITIVE_INFINITY, Double.NEGATIVE_INFINITY)) {
      when (val outcome = AlignmentHypothesisScorer.score(input, normalizationTolerance = tolerance)) {
        is HypothesisScoreOutcome.Failure -> assertEquals(HypothesisScoreErrorCode.INVALID_TOLERANCE, outcome.code)
        is HypothesisScoreOutcome.Success -> throw AssertionError("Expected invalid tolerance failure for $tolerance")
      }
    }
  }

  @Test
  fun rejectsInvalidDiagnosticInputsAndStateLimits() {
    val values = sampleMatrix(2, 3)
    val input = HypothesisScoreInput(values, 2, 3, intArrayOf(1))
    when (val outcome = AlignmentHypothesisScorer.score(input, normalizationTolerance = -1.0)) {
      is HypothesisScoreOutcome.Failure -> assertEquals(HypothesisScoreErrorCode.INVALID_TOLERANCE, outcome.code)
      is HypothesisScoreOutcome.Success -> throw AssertionError("Expected invalid tolerance failure")
    }
    when (val outcome = AlignmentHypothesisScorer.score(input, maxStateCount = 0)) {
      is HypothesisScoreOutcome.Failure -> assertEquals(HypothesisScoreErrorCode.INVALID_STATE_LIMIT, outcome.code)
      is HypothesisScoreOutcome.Success -> throw AssertionError("Expected invalid state limit failure")
    }
    when (val outcome = AlignmentHypothesisScorer.score(input, maxStateCount = 2)) {
      is HypothesisScoreOutcome.Failure -> assertEquals(HypothesisScoreErrorCode.STATE_LIMIT_EXCEEDED, outcome.code)
      is HypothesisScoreOutcome.Success -> throw AssertionError("Expected state limit failure")
    }
  }

  @Test
  fun classifiesUsingOneIndependentThresholdPerFamily() {
    val undetected = FamilyThresholdClassifier.classify(
      listOf(
        FamilyThreshold("omit", 1.0, 1.0),
        FamilyThreshold("repeat", 100.0, 100.0),
      ),
    )
    assertEquals(FamilyThresholdOutcome.Undetected, undetected)

    val classified = FamilyThresholdClassifier.classify(
      listOf(
        FamilyThreshold("omit", 2.0, 1.0),
        FamilyThreshold("repeat", 100.0, 100.0),
      ),
    )
    assertEquals(FamilyThresholdOutcome.Classified("omit"), classified)

    val ambiguous = FamilyThresholdClassifier.classify(
      listOf(
        FamilyThreshold("omit", 2.0, 1.0),
        FamilyThreshold("repeat", 1.5, 1.0),
        FamilyThreshold("substitute", -1000.0, -1000.0),
      ),
    )
    assertEquals(FamilyThresholdOutcome.Ambiguous(listOf("omit", "repeat")), ambiguous)
  }

  @Test
  fun rawScoresFromDifferentFamiliesAreNotCompeted() {
    val outcome = FamilyThresholdClassifier.classify(
      listOf(
        FamilyThreshold("higher-raw-score", 100.0, 200.0),
        FamilyThreshold("lower-raw-score", 5.0, 4.0),
      ),
    )
    assertEquals(FamilyThresholdOutcome.Classified("lower-raw-score"), outcome)
  }

  @Test
  fun classifierRejectsInvalidFamilySets() {
    fun failure(families: List<FamilyThreshold>): FamilyThresholdErrorCode {
      val outcome = FamilyThresholdClassifier.classify(families)
      return (outcome as? FamilyThresholdOutcome.Failure)?.code
        ?: throw AssertionError("Expected failure, got $outcome")
    }
    assertEquals(FamilyThresholdErrorCode.EMPTY_FAMILY_SET, failure(emptyList()))
    assertEquals(
      FamilyThresholdErrorCode.INVALID_FAMILY_ID,
      failure(listOf(FamilyThreshold("", 1.0, 0.0))),
    )
    assertEquals(
      FamilyThresholdErrorCode.DUPLICATE_FAMILY_ID,
      failure(listOf(FamilyThreshold("omit", 1.0, 0.0), FamilyThreshold("omit", 2.0, 3.0))),
    )
    assertEquals(
      FamilyThresholdErrorCode.NON_FINITE_VALUE,
      failure(listOf(FamilyThreshold("omit", Double.NaN, 0.0))),
    )
    assertEquals(
      FamilyThresholdErrorCode.NON_FINITE_VALUE,
      failure(listOf(FamilyThreshold("omit", 1.0, Double.POSITIVE_INFINITY))),
    )
  }
}
