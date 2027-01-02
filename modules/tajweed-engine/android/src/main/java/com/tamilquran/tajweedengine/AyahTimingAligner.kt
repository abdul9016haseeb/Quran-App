package com.tamilquran.tajweedengine

/**
 * Standalone, deterministic single-ayah CTC/Viterbi forced aligner implementing
 * Quran Lab's official step-10 alignment specification ("The spans"):
 * - Head: `timing_log_probs` (38 classes, row-major [frameCount * 38], 20 ms frames).
 * - Token 0 is CTC blank; token 1 is reference word-bar separator (excluded from acoustic emissions).
 * - State graph: `[blank, word_0_units..., blank, word_1_units..., blank, ..., word_n_units..., blank]`.
 * - Start states at frame 0: state 0 (leading blank) or state 1 (first acoustic unit).
 * - Allowed transitions per frame:
 *   1) Stay (`s -> s`)
 *   2) Move (`s - 1 -> s`)
 *   3) Jump over an intermediate blank to the unit after it (`s - 2 -> s` iff `stateTokens[s - 1] == 0 && stateTokens[s] != 0`)
 * - Deterministic tie-breaking: `stay > move > jump`, and at the final frame `lastBlank >= lastUnit`.
 *
 * The score fields on [AlignmentResult] are internal path diagnostics only — never a Tajweed score
 * or proof of correct recitation.
 */
data class AlignmentReferenceWord(
  val index: Int,
  val offset: Int,
  val units: IntArray,
)

data class AlignmentReference(
  val units: IntArray,
  val words: List<AlignmentReferenceWord>,
)

data class AlignmentInput(
  val timingLogProbs: FloatArray,
  val frameCount: Int,
  val classCount: Int,
  val frameMs: Int,
  val reference: AlignmentReference,
)

data class UnitTiming(
  val wordIndex: Int,
  val unitIndex: Int,
  val tokenId: Int,
  val startFrame: Int,
  val endFrameExclusive: Int,
  val startMs: Int,
  val endMs: Int,
)

data class WordTiming(
  val wordIndex: Int,
  val startFrame: Int,
  val endFrameExclusive: Int,
  val startMs: Int,
  val endMs: Int,
  val durationMs: Int,
  val unitCount: Int,
)

data class AlignmentDiagnostics(
  val stateCount: Int,
  val acousticUnitCount: Int,
  val dpCellCount: Long,
  val backpointerBytes: Long,
)

data class AlignmentResult(
  val frameCount: Int,
  val frameMs: Int,
  val totalScore: Double,
  val averageFrameScore: Double,
  val unitTimings: List<UnitTiming>,
  val wordTimings: List<WordTiming>,
  val diagnostics: AlignmentDiagnostics,
)

enum class AlignmentErrorCode {
  EMPTY_REFERENCE,
  EMPTY_WORDS,
  INVALID_REFERENCE_MAPPING,
  INVALID_TOKEN_ID,
  WORD_BAR_IN_WORD_UNITS,
  EMPTY_TIMING_MATRIX,
  INVALID_FRAME_COUNT,
  INVALID_CLASS_COUNT,
  INVALID_MATRIX_SIZE,
  INVALID_FRAME_DURATION,
  NON_FINITE_LOG_PROB,
  INSUFFICIENT_FRAMES,
  ALLOCATION_LIMIT_EXCEEDED,
  NO_VALID_PATH,
}

sealed interface AlignmentOutcome {
  data class Success(val result: AlignmentResult) : AlignmentOutcome

  data class Failure(
    val code: AlignmentErrorCode,
    val message: String,
  ) : AlignmentOutcome
}

object AyahTimingAligner {
  const val EXPECTED_CLASS_COUNT: Int = 38
  const val DEFAULT_FRAME_MS: Int = 20
  const val BLANK_TOKEN_ID: Int = 0
  const val WORD_BAR_TOKEN_ID: Int = 1
  const val MIN_ACOUSTIC_TOKEN_ID: Int = 2
  const val DEFAULT_MAX_DP_CELLS: Long = 64_000_000L

  private const val TRANSITION_STAY: Byte = 0
  private const val TRANSITION_MOVE: Byte = 1
  private const val TRANSITION_JUMP: Byte = 2

  private class NormalizedReference(
    val acousticUnitCount: Int,
    val stateTokens: IntArray,
    val stateToAcousticIndex: IntArray,
    val unitWordPositions: IntArray,
    val wordStartUnitIndices: IntArray,
    val wordUnitCounts: IntArray,
  )

  /**
   * Reusable JVM scratch buffers for [runViterbi]. Backpointers and score rows are overwritten
   * for every reachable cell, so only the initialized rows need resetting between calls.
   * Buffers above [MAX_RETAINED_BACKPOINTER_BYTES] are released after the call completes so an
   * outlier long take does not pin tens of MiB on low-RAM devices.
   */
  private class ViterbiScratch {
    var scoresA: DoubleArray = DoubleArray(0)
    var scoresB: DoubleArray = DoubleArray(0)
    var backpointers: ByteArray = ByteArray(0)
    var statePath: IntArray = IntArray(0)
    var unitStartFrames: IntArray = IntArray(0)
    var unitEndFramesExclusive: IntArray = IntArray(0)

    fun ensure(stateCount: Int, dpCells: Int, frameCount: Int, acousticUnitCount: Int) {
      if (scoresA.size < stateCount) {
        scoresA = DoubleArray(stateCount)
        scoresB = DoubleArray(stateCount)
      }
      if (backpointers.size < dpCells) {
        backpointers = ByteArray(dpCells)
      }
      if (statePath.size < frameCount) {
        statePath = IntArray(frameCount)
      }
      if (unitStartFrames.size < acousticUnitCount) {
        unitStartFrames = IntArray(acousticUnitCount)
      }
      if (unitEndFramesExclusive.size < acousticUnitCount) {
        unitEndFramesExclusive = IntArray(acousticUnitCount)
      }
    }

    fun releaseOversized() {
      if (backpointers.size > MAX_RETAINED_BACKPOINTER_BYTES) {
        backpointers = ByteArray(0)
      }
    }
  }

  private const val MAX_RETAINED_BACKPOINTER_BYTES = 4 * 1024 * 1024
  private val viterbiScratchLock = Any()
  private val viterbiScratch = ViterbiScratch()

  fun align(
    input: AlignmentInput,
    maxDpCells: Long = DEFAULT_MAX_DP_CELLS,
  ): AlignmentOutcome {
    if (input.frameCount <= 0) {
      return AlignmentOutcome.Failure(
        AlignmentErrorCode.INVALID_FRAME_COUNT,
        "frameCount must be positive (got ${input.frameCount}).",
      )
    }
    if (input.frameMs <= 0) {
      return AlignmentOutcome.Failure(
        AlignmentErrorCode.INVALID_FRAME_DURATION,
        "frameMs must be positive (got ${input.frameMs}).",
      )
    }
    if (input.classCount != EXPECTED_CLASS_COUNT) {
      return AlignmentOutcome.Failure(
        AlignmentErrorCode.INVALID_CLASS_COUNT,
        "classCount must be $EXPECTED_CLASS_COUNT (got ${input.classCount}).",
      )
    }
    if (input.timingLogProbs.isEmpty()) {
      return AlignmentOutcome.Failure(
        AlignmentErrorCode.EMPTY_TIMING_MATRIX,
        "timingLogProbs must not be empty.",
      )
    }
    if (maxDpCells <= 0L) {
      return AlignmentOutcome.Failure(
        AlignmentErrorCode.ALLOCATION_LIMIT_EXCEEDED,
        "maxDpCells must be positive (got $maxDpCells).",
      )
    }

    val expectedMatrixSize = input.frameCount.toLong() * input.classCount.toLong()
    if (expectedMatrixSize != input.timingLogProbs.size.toLong()) {
      return AlignmentOutcome.Failure(
        AlignmentErrorCode.INVALID_MATRIX_SIZE,
        "timingLogProbs length ${input.timingLogProbs.size} does not equal frameCount * classCount ($expectedMatrixSize).",
      )
    }

    for (i in input.timingLogProbs.indices) {
      val v = input.timingLogProbs[i]
      // -Infinity is valid for an impossible class (log(0)), while NaN and +Infinity are invalid log-probs.
      if (v.isNaN() || v == Float.POSITIVE_INFINITY) {
        return AlignmentOutcome.Failure(
          AlignmentErrorCode.NON_FINITE_LOG_PROB,
          "Invalid log-probability $v at timingLogProbs[$i].",
        )
      }
    }

    val normalizedOrError = validateAndNormalizeReference(input.reference)
    if (normalizedOrError is AlignmentOutcome.Failure) {
      return normalizedOrError
    }
    val normalized = normalizedOrError as NormalizedReference

    val acousticUnitCount = normalized.acousticUnitCount
    if (input.frameCount < acousticUnitCount) {
      return AlignmentOutcome.Failure(
        AlignmentErrorCode.INSUFFICIENT_FRAMES,
        "frameCount (${input.frameCount}) is smaller than expected acoustic units ($acousticUnitCount).",
      )
    }

    val stateCount = normalized.stateTokens.size
    val dpCellCount = input.frameCount.toLong() * stateCount.toLong()
    if (dpCellCount > maxDpCells || dpCellCount > Int.MAX_VALUE.toLong()) {
      return AlignmentOutcome.Failure(
        AlignmentErrorCode.ALLOCATION_LIMIT_EXCEEDED,
        "DP matrix cell count $dpCellCount exceeds limit ($maxDpCells).",
      )
    }

    return runViterbi(
      timingLogProbs = input.timingLogProbs,
      frameCount = input.frameCount,
      classCount = input.classCount,
      frameMs = input.frameMs,
      normalized = normalized,
      dpCellCount = dpCellCount,
    )
  }

  private fun validateAndNormalizeReference(reference: AlignmentReference): Any {
    if (reference.units.isEmpty()) {
      return AlignmentOutcome.Failure(
        AlignmentErrorCode.EMPTY_REFERENCE,
        "reference.units must not be empty.",
      )
    }
    if (reference.words.isEmpty()) {
      return AlignmentOutcome.Failure(
        AlignmentErrorCode.EMPTY_WORDS,
        "reference.words must not be empty.",
      )
    }

    val flatUnits = reference.units
    for (i in flatUnits.indices) {
      val token = flatUnits[i]
      if (token < WORD_BAR_TOKEN_ID || token >= EXPECTED_CLASS_COUNT) {
        return AlignmentOutcome.Failure(
          AlignmentErrorCode.INVALID_TOKEN_ID,
          "Invalid token $token at reference.units[$i]; expected $WORD_BAR_TOKEN_ID..${EXPECTED_CLASS_COUNT - 1}.",
        )
      }
    }

    val wordCount = reference.words.size
    val wordStartUnitIndices = IntArray(wordCount)
    val wordUnitCounts = IntArray(wordCount)
    var expectedOffset = 0
    var totalAcousticUnits = 0

    for (wIdx in 0 until wordCount) {
      val word = reference.words[wIdx]
      if (word.index != wIdx) {
        return AlignmentOutcome.Failure(
          AlignmentErrorCode.INVALID_REFERENCE_MAPPING,
          "Word at list position $wIdx has index ${word.index}; expected sequential indices 0..${wordCount - 1}.",
        )
      }
      if (word.units.isEmpty()) {
        return AlignmentOutcome.Failure(
          AlignmentErrorCode.INVALID_REFERENCE_MAPPING,
          "Word $wIdx has empty acoustic units.",
        )
      }
      if (word.offset != expectedOffset) {
        return AlignmentOutcome.Failure(
          AlignmentErrorCode.INVALID_REFERENCE_MAPPING,
          "Word $wIdx has offset ${word.offset}; expected $expectedOffset.",
        )
      }
      val endOffset = word.offset.toLong() + word.units.size.toLong()
      if (endOffset > flatUnits.size.toLong()) {
        return AlignmentOutcome.Failure(
          AlignmentErrorCode.INVALID_REFERENCE_MAPPING,
          "Word $wIdx span [${word.offset}, $endOffset) exceeds reference.units length (${flatUnits.size}).",
        )
      }
      if (wIdx > 0 && flatUnits[word.offset - 1] != WORD_BAR_TOKEN_ID) {
        return AlignmentOutcome.Failure(
          AlignmentErrorCode.INVALID_REFERENCE_MAPPING,
          "Missing word-bar separator ($WORD_BAR_TOKEN_ID) at reference.units[${word.offset - 1}] before word $wIdx.",
        )
      }

      wordStartUnitIndices[wIdx] = totalAcousticUnits
      wordUnitCounts[wIdx] = word.units.size

      for (uPos in word.units.indices) {
        val unitToken = word.units[uPos]
        if (unitToken == WORD_BAR_TOKEN_ID) {
          return AlignmentOutcome.Failure(
            AlignmentErrorCode.WORD_BAR_IN_WORD_UNITS,
            "Word-bar separator token ($WORD_BAR_TOKEN_ID) is not allowed inside word $wIdx unit $uPos.",
          )
        }
        if (unitToken < MIN_ACOUSTIC_TOKEN_ID || unitToken >= EXPECTED_CLASS_COUNT) {
          return AlignmentOutcome.Failure(
            AlignmentErrorCode.INVALID_TOKEN_ID,
            "Invalid acoustic token $unitToken in word $wIdx unit $uPos; expected $MIN_ACOUSTIC_TOKEN_ID..${EXPECTED_CLASS_COUNT - 1}.",
          )
        }
        val flatToken = flatUnits[word.offset + uPos]
        if (flatToken != unitToken) {
          return AlignmentOutcome.Failure(
            AlignmentErrorCode.INVALID_REFERENCE_MAPPING,
            "Word $wIdx unit $uPos token ($unitToken) mismatches reference.units[${word.offset + uPos}] ($flatToken).",
          )
        }
        totalAcousticUnits++
      }

      expectedOffset = word.offset + word.units.size + 1
    }

    val lastExpectedEnd = expectedOffset - 1
    if (lastExpectedEnd != flatUnits.size) {
      return AlignmentOutcome.Failure(
        AlignmentErrorCode.INVALID_REFERENCE_MAPPING,
        "Flattened reference length (${flatUnits.size}) does not match mapped words ($lastExpectedEnd).",
      )
    }

    // State graph: [0 (blank), word0..., 0, word1..., 0, ..., wordN..., 0]
    val stateCountLong = totalAcousticUnits.toLong() + wordCount.toLong() + 1L
    if (stateCountLong > Int.MAX_VALUE.toLong()) {
      return AlignmentOutcome.Failure(
        AlignmentErrorCode.ALLOCATION_LIMIT_EXCEEDED,
        "State count $stateCountLong overflows Int.",
      )
    }
    val stateCount = stateCountLong.toInt()
    val stateTokens = IntArray(stateCount)
    val stateToAcousticIndex = IntArray(stateCount) { -1 }
    val unitWordPositions = IntArray(totalAcousticUnits)

    var sCursor = 0
    var uCursor = 0
    stateTokens[sCursor++] = BLANK_TOKEN_ID

    for (wIdx in 0 until wordCount) {
      val units = reference.words[wIdx].units
      for (uPos in units.indices) {
        stateTokens[sCursor] = units[uPos]
        stateToAcousticIndex[sCursor] = uCursor
        unitWordPositions[uCursor] = uPos
        sCursor++
        uCursor++
      }
      stateTokens[sCursor++] = BLANK_TOKEN_ID
    }

    return NormalizedReference(
      acousticUnitCount = totalAcousticUnits,
      stateTokens = stateTokens,
      stateToAcousticIndex = stateToAcousticIndex,
      unitWordPositions = unitWordPositions,
      wordStartUnitIndices = wordStartUnitIndices,
      wordUnitCounts = wordUnitCounts,
    )
  }

  private fun runViterbi(
    timingLogProbs: FloatArray,
    frameCount: Int,
    classCount: Int,
    frameMs: Int,
    normalized: NormalizedReference,
    dpCellCount: Long,
  ): AlignmentOutcome = synchronized(viterbiScratchLock) {
    val stateTokens = normalized.stateTokens
    val stateCount = stateTokens.size
    val acousticUnitCount = normalized.acousticUnitCount
    val scratch = viterbiScratch
    scratch.ensure(stateCount, dpCellCount.toInt(), frameCount, acousticUnitCount)
    try {

    var prevScores = scratch.scoresA
    var currScores = scratch.scoresB
    val backpointers = scratch.backpointers

    // Initial conditions (t = 0): may begin in leading blank (state 0) or first acoustic unit (state 1).
    java.util.Arrays.fill(prevScores, 0, stateCount, Double.NEGATIVE_INFINITY)
    prevScores[0] = timingLogProbs[stateTokens[0]].toDouble()
    prevScores[1] = timingLogProbs[stateTokens[1]].toDouble()

    val stateTokenCount = stateTokens.size
    for (t in 1 until frameCount) {
      val matrixRowOffset = t * classCount
      val bpRowOffset = t * stateCount

      // State 0 (leading/inter-word blank): only stay transition is possible.
      val emit0 = timingLogProbs[matrixRowOffset + stateTokens[0]].toDouble()
      val stay0 = prevScores[0]
      currScores[0] = if (emit0 == Double.NEGATIVE_INFINITY || stay0 == Double.NEGATIVE_INFINITY) {
        Double.NEGATIVE_INFINITY
      } else {
        stay0 + emit0
      }

      // State 1 (first acoustic unit): stay or move from state 0.
      val emit1 = timingLogProbs[matrixRowOffset + stateTokens[1]].toDouble()
      if (emit1 == Double.NEGATIVE_INFINITY) {
        currScores[1] = Double.NEGATIVE_INFINITY
      } else {
        var best1 = prevScores[1]
        var trans1 = TRANSITION_STAY
        val move1 = prevScores[0]
        if (move1 > best1) {
          best1 = move1
          trans1 = TRANSITION_MOVE
        }
        if (best1 == Double.NEGATIVE_INFINITY) {
          currScores[1] = Double.NEGATIVE_INFINITY
        } else {
          currScores[1] = best1 + emit1
          backpointers[bpRowOffset + 1] = trans1
        }
      }

      var previousToken = stateTokens[1]
      var s = 2
      while (s < stateTokenCount) {
        val stateToken = stateTokens[s]
        val canJump = previousToken == BLANK_TOKEN_ID && stateToken != BLANK_TOKEN_ID
        previousToken = stateToken
        val emit = timingLogProbs[matrixRowOffset + stateToken].toDouble()
        if (emit == Double.NEGATIVE_INFINITY) {
          currScores[s] = Double.NEGATIVE_INFINITY
          s++
          continue
        }

        // Priority 1: Stay (p = s)
        var bestPrev = prevScores[s]
        var bestTransition = TRANSITION_STAY

        // Priority 2: Move (p = s - 1)
        val moveScore = prevScores[s - 1]
        if (moveScore > bestPrev) {
          bestPrev = moveScore
          bestTransition = TRANSITION_MOVE
        }

        // Priority 3: Jump over intermediate blank to the unit after it (p = s - 2)
        if (canJump) {
          val jumpScore = prevScores[s - 2]
          if (jumpScore > bestPrev) {
            bestPrev = jumpScore
            bestTransition = TRANSITION_JUMP
          }
        }

        if (bestPrev == Double.NEGATIVE_INFINITY) {
          currScores[s] = Double.NEGATIVE_INFINITY
        } else {
          currScores[s] = bestPrev + emit
          backpointers[bpRowOffset + s] = bestTransition
        }
        s++
      }

      val swap = prevScores
      prevScores = currScores
      currScores = swap
    }

    // Final conditions: end in trailing blank (last state) or final acoustic unit (last - 1).
    // On a tie, the trailing blank wins (`>=`).
    val lastBlank = stateCount - 1
    val lastUnit = stateCount - 2
    val endState = if (prevScores[lastBlank] >= prevScores[lastUnit]) lastBlank else lastUnit
    val totalScore = prevScores[endState]
    if (!totalScore.isFinite()) {
      return@synchronized AlignmentOutcome.Failure(
        AlignmentErrorCode.NO_VALID_PATH,
        "No valid finite alignment path exists through expected reference units.",
      )
    }

    val statePath = scratch.statePath
    var s = endState
    for (t in frameCount - 1 downTo 1) {
      statePath[t] = s
      s = when (backpointers[t * stateCount + s]) {
        TRANSITION_STAY -> s
        TRANSITION_MOVE -> s - 1
        TRANSITION_JUMP -> s - 2
        else -> {
          return@synchronized AlignmentOutcome.Failure(
            AlignmentErrorCode.NO_VALID_PATH,
            "Invalid backpointer state during backtracking at frame $t, state $s.",
          )
        }
      }
    }
    statePath[0] = s

    val unitStartFrames = scratch.unitStartFrames
    val unitEndFramesExclusive = scratch.unitEndFramesExclusive
    java.util.Arrays.fill(unitStartFrames, 0, acousticUnitCount, -1)
    java.util.Arrays.fill(unitEndFramesExclusive, 0, acousticUnitCount, 0)
    val stateToUnit = normalized.stateToAcousticIndex

    for (t in 0 until frameCount) {
      val unitOrd = stateToUnit[statePath[t]]
      if (unitOrd >= 0) {
        if (unitStartFrames[unitOrd] == -1) {
          unitStartFrames[unitOrd] = t
        }
        unitEndFramesExclusive[unitOrd] = t + 1
      }
    }

    val unitTimings = ArrayList<UnitTiming>(acousticUnitCount)
    val unitWordPositions = normalized.unitWordPositions
    val wordCount = normalized.wordStartUnitIndices.size
    val wordTimings = ArrayList<WordTiming>(wordCount)

    for (wIdx in 0 until wordCount) {
      val firstUnitOrd = normalized.wordStartUnitIndices[wIdx]
      val unitCount = normalized.wordUnitCounts[wIdx]
      var wordStartFrame = Int.MAX_VALUE
      var wordEndFrameExclusive = Int.MIN_VALUE

      for (uPos in 0 until unitCount) {
        val unitOrd = firstUnitOrd + uPos
        val startFrame = unitStartFrames[unitOrd]
        val endFrameExclusive = unitEndFramesExclusive[unitOrd]
        if (startFrame < 0 || endFrameExclusive <= startFrame) {
          return@synchronized AlignmentOutcome.Failure(
            AlignmentErrorCode.NO_VALID_PATH,
            "Acoustic unit $unitOrd (word $wIdx, pos $uPos) was not visited on the optimal path.",
          )
        }
        if (startFrame < wordStartFrame) wordStartFrame = startFrame
        if (endFrameExclusive > wordEndFrameExclusive) wordEndFrameExclusive = endFrameExclusive

        // State index for unitOrd is unitOrd + (wIdx + 1) because (wIdx + 1) blanks precede word wIdx.
        val tokenId = stateTokens[unitOrd + wIdx + 1]
        unitTimings.add(
          UnitTiming(
            wordIndex = wIdx,
            unitIndex = unitWordPositions[unitOrd],
            tokenId = tokenId,
            startFrame = startFrame,
            endFrameExclusive = endFrameExclusive,
            startMs = startFrame * frameMs,
            endMs = endFrameExclusive * frameMs,
          ),
        )
      }

      val wordStartMs = wordStartFrame * frameMs
      val wordEndMs = wordEndFrameExclusive * frameMs
      wordTimings.add(
        WordTiming(
          wordIndex = wIdx,
          startFrame = wordStartFrame,
          endFrameExclusive = wordEndFrameExclusive,
          startMs = wordStartMs,
          endMs = wordEndMs,
          durationMs = wordEndMs - wordStartMs,
          unitCount = unitCount,
        ),
      )
    }

    AlignmentOutcome.Success(
      AlignmentResult(
        frameCount = frameCount,
        frameMs = frameMs,
        totalScore = totalScore,
        averageFrameScore = totalScore / frameCount.toDouble(),
        unitTimings = unitTimings,
        wordTimings = wordTimings,
        diagnostics = AlignmentDiagnostics(
          stateCount = stateCount,
          acousticUnitCount = acousticUnitCount,
          dpCellCount = dpCellCount,
          backpointerBytes = dpCellCount,
        ),
      ),
    )
    } finally {
      scratch.releaseOversized()
    }
  }
}
