package com.tamilquran.tajweedengine

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AyahTimingAlignerTest {
  companion object {
    private const val CLASS_COUNT = AyahTimingAligner.EXPECTED_CLASS_COUNT
    private const val FRAME_MS = AyahTimingAligner.DEFAULT_FRAME_MS
    private const val DEFAULT_LOG_PROB = -10.0f
  }

  private fun buildReference(vararg wordUnitsList: IntArray): AlignmentReference {
    val words = ArrayList<AlignmentReferenceWord>(wordUnitsList.size)
    val flat = ArrayList<Int>()
    for (wIdx in wordUnitsList.indices) {
      if (wIdx > 0) {
        flat.add(AyahTimingAligner.WORD_BAR_TOKEN_ID)
      }
      val offset = flat.size
      val units = wordUnitsList[wIdx]
      for (token in units) {
        flat.add(token)
      }
      words.add(
        AlignmentReferenceWord(
          index = wIdx,
          offset = offset,
          units = units.copyOf(),
        ),
      )
    }
    return AlignmentReference(
      units = flat.toIntArray(),
      words = words,
    )
  }

  private fun createMatrix(
    frameCount: Int,
    fill: Float = DEFAULT_LOG_PROB,
    builder: (frame: Int, row: FloatArray) -> Unit = { _, _ -> },
  ): FloatArray {
    val matrix = FloatArray(frameCount * CLASS_COUNT) { fill }
    val row = FloatArray(CLASS_COUNT)
    for (t in 0 until frameCount) {
      val base = t * CLASS_COUNT
      for (c in 0 until CLASS_COUNT) {
        row[c] = fill
      }
      builder(t, row)
      System.arraycopy(row, 0, matrix, base, CLASS_COUNT)
    }
    return matrix
  }

  private fun requireSuccess(input: AlignmentInput, maxDpCells: Long = AyahTimingAligner.DEFAULT_MAX_DP_CELLS): AlignmentResult {
    return when (val outcome = AyahTimingAligner.align(input, maxDpCells)) {
      is AlignmentOutcome.Success -> outcome.result
      is AlignmentOutcome.Failure -> throw AssertionError("Expected Success, got ${outcome.code}: ${outcome.message}")
    }
  }

  private fun requireFailure(
    input: AlignmentInput,
    expectedCode: AlignmentErrorCode,
    maxDpCells: Long = AyahTimingAligner.DEFAULT_MAX_DP_CELLS,
  ): AlignmentOutcome.Failure {
    return when (val outcome = AyahTimingAligner.align(input, maxDpCells)) {
      is AlignmentOutcome.Failure -> {
        assertEquals("Unexpected error code (${outcome.message})", expectedCode, outcome.code)
        outcome
      }
      is AlignmentOutcome.Success -> throw AssertionError("Expected Failure($expectedCode), got Success")
    }
  }

  @Test
  fun test01_singleWordAlignment() {
    val ref = buildReference(intArrayOf(3, 32, 13))
    // Optimal path: [blank@0, u0@1, u1@2..4, u2@4, blank@5] -> 6 frames.
    val probs = createMatrix(6) { t, row ->
      when (t) {
        0 -> row[0] = -0.1f
        1 -> row[3] = -0.2f
        2, 3 -> row[32] = -0.15f
        4 -> row[13] = -0.25f
        5 -> row[0] = -0.1f
      }
    }
    val originalProbs = probs.copyOf()
    val originalUnits = ref.units.copyOf()

    val result = requireSuccess(AlignmentInput(probs, 6, CLASS_COUNT, FRAME_MS, ref))

    // Input immutability guard.
    assertArrayEquals(originalProbs, probs, 0.0f)
    assertArrayEquals(originalUnits, ref.units)

    assertEquals(3, result.unitTimings.size)
    assertEquals(UnitTiming(0, 0, 3, 1, 2, 20, 40), result.unitTimings[0])
    assertEquals(UnitTiming(0, 1, 32, 2, 4, 40, 80), result.unitTimings[1])
    assertEquals(UnitTiming(0, 2, 13, 4, 5, 80, 100), result.unitTimings[2])

    assertEquals(1, result.wordTimings.size)
    assertEquals(WordTiming(0, 1, 5, 20, 100, 80, 3), result.wordTimings[0])
    assertEquals(-0.95, result.totalScore, 1e-5)
    assertEquals(-0.95 / 6.0, result.averageFrameScore, 1e-5)
  }

  @Test
  fun test02_multiWordAlignmentWithInterWordBlank() {
    val ref = buildReference(intArrayOf(3, 32), intArrayOf(11, 31))
    // Give frame 3 strong word_bar=1 score too so we verify token 1 is NOT aligned as an acoustic unit;
    // blank (0) wins at frame 3 cleanly between word 0 and word 1.
    val probs = createMatrix(6) { t, row ->
      when (t) {
        0 -> row[3] = -0.1f
        1 -> row[32] = -0.1f
        2 -> {
          row[0] = -0.1f
          row[1] = -0.01f // Word-bar separator must be ignored acoustically.
        }
        3 -> row[11] = -0.1f
        4 -> row[31] = -0.1f
        5 -> row[0] = -0.1f
      }
    }

    val result = requireSuccess(AlignmentInput(probs, 6, CLASS_COUNT, FRAME_MS, ref))
    assertEquals(4, result.unitTimings.size)
    assertTrue(result.unitTimings.none { it.tokenId == AyahTimingAligner.WORD_BAR_TOKEN_ID })

    assertEquals(WordTiming(0, 0, 2, 0, 40, 40, 2), result.wordTimings[0])
    assertEquals(WordTiming(1, 3, 5, 60, 100, 40, 2), result.wordTimings[1])
    // Frame 2 blank must not leak into either word.
    assertTrue(result.wordTimings[0].endFrameExclusive < result.wordTimings[1].startFrame)
  }

  @Test
  fun test03_interWordBlankSkippingViaJump() {
    val ref = buildReference(intArrayOf(3, 32), intArrayOf(11, 31))
    // Exactly 4 frames for 4 acoustic units forces skipping the inter-word blank (state 3).
    val probs = createMatrix(4) { t, row ->
      when (t) {
        0 -> row[3] = -0.1f
        1 -> row[32] = -0.1f
        2 -> row[11] = -0.1f
        3 -> row[31] = -0.1f
      }
    }

    val result = requireSuccess(AlignmentInput(probs, 4, CLASS_COUNT, FRAME_MS, ref))
    assertEquals(WordTiming(0, 0, 2, 0, 40, 40, 2), result.wordTimings[0])
    assertEquals(WordTiming(1, 2, 4, 40, 80, 40, 2), result.wordTimings[1])
    assertEquals(-0.4, result.totalScore, 1e-5)
  }

  @Test
  fun test04_leadingAndTrailingBlankStartAndEndVariants() {
    val ref = buildReference(intArrayOf(5, 31))

    // Variant A: starts on leading blank (0), ends on trailing blank (3).
    val blankEnds = createMatrix(4) { t, row ->
      when (t) {
        0 -> row[0] = -0.1f
        1 -> row[5] = -0.1f
        2 -> row[31] = -0.1f
        3 -> row[0] = -0.1f
      }
    }
    val resA = requireSuccess(AlignmentInput(blankEnds, 4, CLASS_COUNT, FRAME_MS, ref))
    assertEquals(WordTiming(0, 1, 3, 20, 60, 40, 2), resA.wordTimings[0])

    // Variant B: starts on first unit (1), ends on final unit (2).
    val unitEnds = createMatrix(2) { t, row ->
      when (t) {
        0 -> row[5] = -0.1f
        1 -> row[31] = -0.1f
      }
    }
    val resB = requireSuccess(AlignmentInput(unitEnds, 2, CLASS_COUNT, FRAME_MS, ref))
    assertEquals(WordTiming(0, 0, 2, 0, 40, 40, 2), resB.wordTimings[0])
  }

  @Test
  fun test05_stayTransitionMultiFrameSpan() {
    val ref = buildReference(intArrayOf(4, 34))
    val probs = createMatrix(6) { t, row ->
      when (t) {
        0, 1, 2, 3 -> row[4] = -0.2f
        4, 5 -> row[34] = -0.2f
      }
    }

    val result = requireSuccess(AlignmentInput(probs, 6, CLASS_COUNT, FRAME_MS, ref))
    assertEquals(UnitTiming(0, 0, 4, 0, 4, 0, 80), result.unitTimings[0])
    assertEquals(UnitTiming(0, 1, 34, 4, 6, 80, 120), result.unitTimings[1])
  }

  @Test
  fun test06_moveTransitionSequentialAdvance() {
    val ref = buildReference(intArrayOf(2, 31, 9, 33))
    val probs = createMatrix(4) { t, row ->
      row[intArrayOf(2, 31, 9, 33)[t]] = -0.05f
    }

    val result = requireSuccess(AlignmentInput(probs, 4, CLASS_COUNT, FRAME_MS, ref))
    for (i in 0 until 4) {
      assertEquals(i, result.unitTimings[i].startFrame)
      assertEquals(i + 1, result.unitTimings[i].endFrameExclusive)
    }
  }

  @Test
  fun test07_jumpAllowedOverBlankAndProhibitedInsideWord() {
    // Part A: jump across inter-word blank works when blank has poorer emission than immediate next word unit.
    val multi = buildReference(intArrayOf(8), intArrayOf(12))
    val jumpProbs = createMatrix(3) { t, row ->
      when (t) {
        0 -> row[8] = -0.1f
        1 -> {
          row[0] = -5.0f
          row[8] = -5.0f
          row[12] = -0.1f // Jumping over state 2 (blank) yields much higher score.
        }
        2 -> row[12] = -0.1f
      }
    }
    val jumpRes = requireSuccess(AlignmentInput(jumpProbs, 3, CLASS_COUNT, FRAME_MS, multi))
    assertEquals(WordTiming(0, 0, 1, 0, 20, 20, 1), jumpRes.wordTimings[0])
    assertEquals(WordTiming(1, 1, 3, 20, 60, 40, 1), jumpRes.wordTimings[1])

    // Part B: no jump is permitted over an acoustic unit inside a single word.
    val singleWord = buildReference(intArrayOf(8, 31, 12))
    val tooShort = createMatrix(2) { t, row ->
      when (t) {
        0 -> row[8] = -0.1f
        1 -> row[12] = -0.1f
      }
    }
    requireFailure(
      AlignmentInput(tooShort, 2, CLASS_COUNT, FRAME_MS, singleWord),
      AlignmentErrorCode.INSUFFICIENT_FRAMES,
    )

    // Even with 3 frames where frame 1 hates middle unit 31, unit 31 cannot be jumped over.
    val forcedVisit = createMatrix(3) { t, row ->
      when (t) {
        0 -> row[8] = -0.1f
        1 -> {
          row[31] = -4.0f
          row[12] = -0.1f
        }
        2 -> row[12] = -0.1f
      }
    }
    val forcedRes = requireSuccess(AlignmentInput(forcedVisit, 3, CLASS_COUNT, FRAME_MS, singleWord))
    assertEquals(UnitTiming(0, 1, 31, 1, 2, 20, 40), forcedRes.unitTimings[1])
  }

  @Test
  fun test08_deterministicTieBreaking() {
    // 8A: stay > move
    // Word 0 has [6, 31] across 3 frames:
    // t=0 -> 6 (-1), t=1 -> 6 (-1) AND 31 (-1), t=2 -> 31 (-1)
    // Candidate 1 (path [6, 31, 31], score -3): arrives at state 2 at t=2 via STAY (2@1 -> 2@2).
    // Candidate 2 (path [6, 6, 31], score -3): arrives at state 2 at t=2 via MOVE (1@1 -> 2@2).
    // Under stay > move at (t=2, state=2), stay wins -> u0=[0,1), u1=[1,3).
    val singleRef = buildReference(intArrayOf(6, 31))
    val stayVsMoveProbs = createMatrix(3) { t, row ->
      when (t) {
        0 -> row[6] = -1.0f
        1 -> {
          row[6] = -1.0f
          row[31] = -1.0f
        }
        2 -> row[31] = -1.0f
      }
    }
    repeat(10) {
      val res = requireSuccess(AlignmentInput(stayVsMoveProbs, 3, CLASS_COUNT, FRAME_MS, singleRef))
      assertEquals(UnitTiming(0, 0, 6, 0, 1, 0, 20), res.unitTimings[0])
      assertEquals(UnitTiming(0, 1, 31, 1, 3, 20, 60), res.unitTimings[1])
    }

    // 8B: move > jump (when stay is worse)
    // States: [0(s0), 6(s1), 0(s2), 14(s3), 0(s4)]
    // t=0: s1(6)=-1
    // t=1: s2(0)=-1 (via move from s1) OR s3(14)=-1 (via jump from s1); s1(6)=-50 (stay eliminated)
    // t=2: s3(14)=-1 (if s2->s3 move, total=-3) AND stay on s3 (-1 if jumped at t=1, total=-3).
    // At t=2 evaluating state s3(14):
    //   stay (from s3@t=1, score -2) vs move (from s2@t=1, score -2) -> stay wins!
    // Wait: to test move > jump directly at the SAME state s3 on t=1:
    // Give t=0 equal s1(6)=-1 and s2(0)=-1... s2 isn't reachable at t=0.
    // To tie move vs jump INTO s3 at t=2 while stay@s3@t=1 is impossible (s3@t=1 = -Infinity):
    // Wait: s3 IS reachable at t=1 via jump, so at t=2 stay on s3 would beat move into s3 unless we test at t=1?
    // At t=1 s2 has ONLY move (not jump), s3 has ONLY jump (not move).
    // At t=2, state s3 CAN receive stay (from s3@t=1), move (from s2@t=1), wait: to eliminate stay on s3@t=1:
    // What state has BOTH move AND jump as valid predecessors on the SAME frame when stay is -Infinity?
    // Wait: s3 has move (from s2) and jump (from s1). If t=1 did NOT reach s3 (not possible if s1@t=0 finite unless wait - if s3 at t=1 has -1 and s2 at t=1 has -1, stay@s3 wins at t=2).
    // What if at t=0: s0(blank) has -1, s1(6) has -Infinity (impossible!)? Then at t=1 only s1 has -1 (via move from s0), s2 unreachable.
    // What if we compare two 4-frame paths on [6] bar [14] bar [20]:
    // Wait: if at t=2 evaluating s3(14), at t=1 s1(6) stayed (-2) vs s2(0) moved (-2) vs s3(14) had -Infinity at t=1:
    // YES! At t=1, make emit(1, 14) = -Infinity so s3 is NOT reachable at t=1 (stay = -Infinity!), while at t=1 BOTH s1(stay) and s2(move from s0->s1? No: if t=0 s1(6)=-1, at t=1 emit(1,6)=-1 (stay s1, score -2) and emit(1,0)=-1 (move s2, score -2))!
    // Then at t=2 evaluating state s3(14):
    //   stay (s3@t=1) = -Infinity (because emit(1, 14) = -Infinity!)
    //   move (s2@t=1) = -2.0
    //   jump (s1@t=1) = -2.0
    // Ties move vs jump into s3@t=2 cleanly -> MOVE MUST WIN (meaning t=1 was blank s2, NOT s1)!
    val twoWordRef = buildReference(intArrayOf(6), intArrayOf(14))
    val moveVsJumpProbs = createMatrix(3) { t, row ->
      when (t) {
        0 -> row[6] = -1.0f
        1 -> {
          row[6] = -1.0f
          row[0] = -1.0f
          row[14] = Float.NEGATIVE_INFINITY // Blocks stay at s3 on t=2.
        }
        2 -> row[14] = -1.0f
      }
    }
    repeat(10) {
      val res = requireSuccess(AlignmentInput(moveVsJumpProbs, 3, CLASS_COUNT, FRAME_MS, twoWordRef))
      // Move won over jump -> frame 1 was blank (state 2), NOT word 0 stay!
      assertEquals(WordTiming(0, 0, 1, 0, 20, 20, 1), res.wordTimings[0])
      assertEquals(WordTiming(1, 2, 3, 40, 60, 20, 1), res.wordTimings[1])
    }

    // 8C: stay > jump (when move is -Infinity)
    // Same setup at t=2 for s3(14), except block s2(0) at t=1 (-Infinity) and allow s3(14) at t=1 (-1):
    // At t=0: s1(6) = -1
    // At t=1: s1(6) = -1 (score -2), s2(0) = -Infinity, s3(14) = -1 (via jump from s1@0, score -2)
    // At t=2 evaluating s3(14): stay(s3@1)=-2 vs move(s2@1)=-Infinity vs jump(s1@1)=-2 -> STAY wins!
    // Meaning path stayed in s3 across frames 1..3 (word 1 starts at frame 1, word 0 ends at frame 1).
    // Wait: both stay(s3@1) and jump(s1@1) give word1 start=1 unless word0 stays at t=1 (which jump gives)!
    // Wait: if stay wins at t=2 (s3@1 -> s3@2), word 0 = [0,1), word 1 = [1,3).
    // If jump won at t=2 (s1@1 -> s3@2), word 0 = [0,2), word 1 = [2,3)!
    // So they produce COMPLETELY different word boundaries -> directly observable!
    val stayVsJumpProbs = createMatrix(3) { t, row ->
      when (t) {
        0 -> row[6] = -1.0f
        1 -> {
          row[6] = -1.0f
          row[0] = Float.NEGATIVE_INFINITY // Blocks move from s2 at t=2.
          row[14] = -1.0f
        }
        2 -> row[14] = -1.0f
      }
    }
    repeat(10) {
      val res = requireSuccess(AlignmentInput(stayVsJumpProbs, 3, CLASS_COUNT, FRAME_MS, twoWordRef))
      assertEquals(WordTiming(0, 0, 1, 0, 20, 20, 1), res.wordTimings[0])
      assertEquals(WordTiming(1, 1, 3, 20, 60, 40, 1), res.wordTimings[1])
    }

    // 8D: final state tie -> lastBlank wins over lastUnit
    // Reference [6, 31], 3 frames:
    // t=0: 6=-1; t=1: 31=-1; t=2: 31=-1 (end on lastUnit, score -3) AND 0=-1 (end on lastBlank, score -3)
    val finalTieProbs = createMatrix(3) { t, row ->
      when (t) {
        0 -> row[6] = -1.0f
        1 -> row[31] = -1.0f
        2 -> {
          row[31] = -1.0f
          row[0] = -1.0f
        }
      }
    }
    repeat(10) {
      val res = requireSuccess(AlignmentInput(finalTieProbs, 3, CLASS_COUNT, FRAME_MS, singleRef))
      assertEquals(UnitTiming(0, 1, 31, 1, 2, 20, 40), res.unitTimings[1])
      assertEquals(WordTiming(0, 0, 2, 0, 40, 40, 2), res.wordTimings[0])
    }
  }

  @Test
  fun test09_repeatedIdenticalTokensInsideOneWord() {
    val ref = buildReference(intArrayOf(7, 7, 7))
    // All 3 consecutive units share token 7 across frames 1..4; at t=4, stay>move selects u2@3 -> u2@4,
    // separating the 3 identical token states deterministically across [1,2), [2,3), [3,5).
    val probs = createMatrix(5) { t, row ->
      when (t) {
        0 -> row[0] = -0.1f
        1, 2, 3, 4 -> row[7] = -0.2f
      }
    }

    val result = requireSuccess(AlignmentInput(probs, 5, CLASS_COUNT, FRAME_MS, ref))
    assertEquals(3, result.unitTimings.size)
    assertEquals(listOf(0, 1, 2), result.unitTimings.map { it.unitIndex })
    assertEquals(listOf(0, 0, 0), result.unitTimings.map { it.wordIndex })
    assertEquals(UnitTiming(0, 0, 7, 1, 2, 20, 40), result.unitTimings[0])
    assertEquals(UnitTiming(0, 1, 7, 2, 3, 40, 60), result.unitTimings[1])
    assertEquals(UnitTiming(0, 2, 7, 3, 5, 60, 100), result.unitTimings[2])
    assertEquals(WordTiming(0, 1, 5, 20, 100, 80, 3), result.wordTimings[0])
  }

  @Test
  fun test10_repeatedTokensAcrossWordsPreserveWordBoundaryOwnership() {
    val ref = buildReference(intArrayOf(7, 7), intArrayOf(7, 7))
    val probs = createMatrix(6) { t, row ->
      when (t) {
        0, 1 -> row[7] = -0.1f
        2 -> row[0] = -0.1f // Explicit blank separates word 0 and word 1.
        3, 4 -> row[7] = -0.1f
        5 -> row[0] = -0.1f
      }
    }

    val result = requireSuccess(AlignmentInput(probs, 6, CLASS_COUNT, FRAME_MS, ref))
    assertEquals(4, result.unitTimings.size)
    assertEquals(UnitTiming(0, 0, 7, 0, 1, 0, 20), result.unitTimings[0])
    assertEquals(UnitTiming(0, 1, 7, 1, 2, 20, 40), result.unitTimings[1])
    assertEquals(UnitTiming(1, 0, 7, 3, 4, 60, 80), result.unitTimings[2])
    assertEquals(UnitTiming(1, 1, 7, 4, 5, 80, 100), result.unitTimings[3])
    assertEquals(WordTiming(0, 0, 2, 0, 40, 40, 2), result.wordTimings[0])
    assertEquals(WordTiming(1, 3, 5, 60, 100, 40, 2), result.wordTimings[1])
  }

  @Test
  fun test11_insufficientFramesFailsExplicitly() {
    val ref = buildReference(intArrayOf(3, 32), intArrayOf(11, 31)) // 4 acoustic units
    val probs = createMatrix(3)
    requireFailure(
      AlignmentInput(probs, 3, CLASS_COUNT, FRAME_MS, ref),
      AlignmentErrorCode.INSUFFICIENT_FRAMES,
    )
  }

  @Test
  fun test12_invalidTensorDimensionsFailExplicitly() {
    val ref = buildReference(intArrayOf(3, 32))

    requireFailure(
      AlignmentInput(FloatArray(3 * 37), 3, 37, FRAME_MS, ref),
      AlignmentErrorCode.INVALID_CLASS_COUNT,
    )
    requireFailure(
      AlignmentInput(FloatArray(3 * CLASS_COUNT - 1), 3, CLASS_COUNT, FRAME_MS, ref),
      AlignmentErrorCode.INVALID_MATRIX_SIZE,
    )
    requireFailure(
      AlignmentInput(FloatArray(0), 2, CLASS_COUNT, FRAME_MS, ref),
      AlignmentErrorCode.EMPTY_TIMING_MATRIX,
    )
    requireFailure(
      AlignmentInput(FloatArray(CLASS_COUNT), 0, CLASS_COUNT, FRAME_MS, ref),
      AlignmentErrorCode.INVALID_FRAME_COUNT,
    )
    requireFailure(
      AlignmentInput(createMatrix(3), 3, CLASS_COUNT, 0, ref),
      AlignmentErrorCode.INVALID_FRAME_DURATION,
    )
    requireFailure(
      AlignmentInput(createMatrix(3), 3, CLASS_COUNT, -20, ref),
      AlignmentErrorCode.INVALID_FRAME_DURATION,
    )
    // Exceed explicit allocation guard (stateCount = 4, frames = 3 => 12 cells > limit 10).
    requireFailure(
      AlignmentInput(createMatrix(3), 3, CLASS_COUNT, FRAME_MS, ref),
      AlignmentErrorCode.ALLOCATION_LIMIT_EXCEEDED,
      maxDpCells = 10L,
    )
  }

  @Test
  fun test13_invalidReferenceMappingsFailExplicitly() {
    val probs = createMatrix(6)

    // Empty reference units.
    requireFailure(
      AlignmentInput(probs, 6, CLASS_COUNT, FRAME_MS, AlignmentReference(intArrayOf(), emptyList())),
      AlignmentErrorCode.EMPTY_REFERENCE,
    )
    // Empty words list.
    requireFailure(
      AlignmentInput(probs, 6, CLASS_COUNT, FRAME_MS, AlignmentReference(intArrayOf(3), emptyList())),
      AlignmentErrorCode.EMPTY_WORDS,
    )
    // Non-sequential word index.
    requireFailure(
      AlignmentInput(
        probs,
        6,
        CLASS_COUNT,
        FRAME_MS,
        AlignmentReference(intArrayOf(3), listOf(AlignmentReferenceWord(1, 0, intArrayOf(3)))),
      ),
      AlignmentErrorCode.INVALID_REFERENCE_MAPPING,
    )
    // Overlapping / wrong offset between words.
    requireFailure(
      AlignmentInput(
        probs,
        6,
        CLASS_COUNT,
        FRAME_MS,
        AlignmentReference(
          intArrayOf(3, 5, 1, 7),
          listOf(
            AlignmentReferenceWord(0, 0, intArrayOf(3, 5)),
            AlignmentReferenceWord(1, 1, intArrayOf(5)),
          ),
        ),
      ),
      AlignmentErrorCode.INVALID_REFERENCE_MAPPING,
    )
    // Missing word-bar separator between words (token 2 instead of 1 at index 1).
    requireFailure(
      AlignmentInput(
        probs,
        6,
        CLASS_COUNT,
        FRAME_MS,
        AlignmentReference(
          intArrayOf(3, 2, 5),
          listOf(
            AlignmentReferenceWord(0, 0, intArrayOf(3)),
            AlignmentReferenceWord(1, 2, intArrayOf(5)),
          ),
        ),
      ),
      AlignmentErrorCode.INVALID_REFERENCE_MAPPING,
    )
    // Word-bar token inside a word's unit array.
    requireFailure(
      AlignmentInput(
        probs,
        6,
        CLASS_COUNT,
        FRAME_MS,
        AlignmentReference(
          intArrayOf(3, 1),
          listOf(AlignmentReferenceWord(0, 0, intArrayOf(3, 1))),
        ),
      ),
      AlignmentErrorCode.WORD_BAR_IN_WORD_UNITS,
    )
    // Blank token 0 in flattened units.
    requireFailure(
      AlignmentInput(
        probs,
        6,
        CLASS_COUNT,
        FRAME_MS,
        AlignmentReference(
          intArrayOf(0),
          listOf(AlignmentReferenceWord(0, 0, intArrayOf(0))),
        ),
      ),
      AlignmentErrorCode.INVALID_TOKEN_ID,
    )
    // Out-of-range token >= 38.
    requireFailure(
      AlignmentInput(
        probs,
        6,
        CLASS_COUNT,
        FRAME_MS,
        AlignmentReference(
          intArrayOf(38),
          listOf(AlignmentReferenceWord(0, 0, intArrayOf(38))),
        ),
      ),
      AlignmentErrorCode.INVALID_TOKEN_ID,
    )
    // Empty word units.
    requireFailure(
      AlignmentInput(
        probs,
        6,
        CLASS_COUNT,
        FRAME_MS,
        AlignmentReference(
          intArrayOf(3),
          listOf(AlignmentReferenceWord(0, 0, intArrayOf())),
        ),
      ),
      AlignmentErrorCode.INVALID_REFERENCE_MAPPING,
    )
    // Unmapped trailing tokens in reference.units.
    requireFailure(
      AlignmentInput(
        probs,
        6,
        CLASS_COUNT,
        FRAME_MS,
        AlignmentReference(
          intArrayOf(3, 1),
          listOf(AlignmentReferenceWord(0, 0, intArrayOf(3))),
        ),
      ),
      AlignmentErrorCode.INVALID_REFERENCE_MAPPING,
    )
  }

  @Test
  fun test14_nonFiniteLogProbabilitySemantics() {
    val ref = buildReference(intArrayOf(3, 32))

    // NaN must be rejected explicitly.
    val withNaN = createMatrix(3)
    withNaN[5] = Float.NaN
    requireFailure(
      AlignmentInput(withNaN, 3, CLASS_COUNT, FRAME_MS, ref),
      AlignmentErrorCode.NON_FINITE_LOG_PROB,
    )

    // +Infinity must be rejected explicitly (log(p) cannot be +Infinity).
    val withPosInf = createMatrix(3)
    withPosInf[7] = Float.POSITIVE_INFINITY
    requireFailure(
      AlignmentInput(withPosInf, 3, CLASS_COUNT, FRAME_MS, ref),
      AlignmentErrorCode.NON_FINITE_LOG_PROB,
    )

    // -Infinity on unused classes is valid and succeeds along finite path.
    val withNegInfUnused = createMatrix(3, fill = Float.NEGATIVE_INFINITY) { t, row ->
      when (t) {
        0 -> row[3] = -0.2f
        1 -> row[32] = -0.2f
        2 -> row[0] = -0.2f
      }
    }
    val validRes = requireSuccess(AlignmentInput(withNegInfUnused, 3, CLASS_COUNT, FRAME_MS, ref))
    assertEquals(WordTiming(0, 0, 2, 0, 40, 40, 2), validRes.wordTimings[0])

    // -Infinity blocking all paths to an acoustic unit fails explicitly with NO_VALID_PATH.
    val blockedPath = createMatrix(3) { _, row ->
      row[32] = Float.NEGATIVE_INFINITY
    }
    requireFailure(
      AlignmentInput(blockedPath, 3, CLASS_COUNT, FRAME_MS, ref),
      AlignmentErrorCode.NO_VALID_PATH,
    )
  }

  @Test
  fun test15_largeAyah282SyntheticDimensionsAndTiming() {
    // Verified Ayah 2:282 dimensions: 128 words, 802 acoustic units, 127 separators, 929 flattened units.
    val wordCount = 128
    val totalAcousticUnits = 802
    val baseLen = totalAcousticUnits / wordCount // 6
    val remainder = totalAcousticUnits % wordCount // 34 -> 34 words of len 7, 94 words of len 6 (34*7 + 94*6 = 802).

    val wordArrays = Array(wordCount) { wIdx ->
      val len = if (wIdx < remainder) baseLen + 1 else baseLen
      IntArray(len) { uPos -> 2 + ((wIdx * 7 + uPos) % 35) }
    }
    val ref = buildReference(*wordArrays)
    assertEquals(128, ref.words.size)
    assertEquals(802, ref.words.sumOf { it.units.size })
    assertEquals(929, ref.units.size)

    // Use 2000 frames (40s audio at 20 ms/frame):
    // 1 leading blank + 2 frames per acoustic unit (~1604 frames) + 1 blank per boundary (127 frames) + trailing silence.
    val frameCount = 2000
    val probs = createMatrix(frameCount, fill = -8.0f) { _, _ -> }
    var cursor = 0
    // Frame 0: leading blank.
    probs[cursor * CLASS_COUNT + 0] = -0.05f
    cursor++
    for (wIdx in 0 until wordCount) {
      for (token in wordArrays[wIdx]) {
        if (cursor < frameCount - 1) {
          probs[cursor * CLASS_COUNT + token] = -0.05f
          cursor++
        }
        if (cursor < frameCount - 1 && (wIdx % 2 == 0)) {
          probs[cursor * CLASS_COUNT + token] = -0.05f
          cursor++
        }
      }
      if (wIdx < wordCount - 1 && cursor < frameCount - 1) {
        probs[cursor * CLASS_COUNT + 0] = -0.05f
        cursor++
      }
    }
    for (t in cursor until frameCount) {
      probs[t * CLASS_COUNT + 0] = -0.05f
    }

    val startNs = System.nanoTime()
    val result = requireSuccess(AlignmentInput(probs, frameCount, CLASS_COUNT, FRAME_MS, ref))
    val elapsedMs = (System.nanoTime() - startNs) / 1_000_000.0

    val expectedStates = totalAcousticUnits + wordCount + 1 // 802 + 128 + 1 = 931
    assertEquals(expectedStates, result.diagnostics.stateCount)
    assertEquals(802, result.diagnostics.acousticUnitCount)
    assertEquals(frameCount.toLong() * expectedStates.toLong(), result.diagnostics.dpCellCount)
    assertEquals(1_862_000L, result.diagnostics.backpointerBytes)

    assertEquals(802, result.unitTimings.size)
    assertEquals(128, result.wordTimings.size)
    for (wIdx in 0 until wordCount) {
      val wt = result.wordTimings[wIdx]
      assertEquals(wIdx, wt.wordIndex)
      assertEquals(wordArrays[wIdx].size, wt.unitCount)
      assertTrue(wt.endFrameExclusive > wt.startFrame)
      assertEquals((wt.endFrameExclusive - wt.startFrame) * FRAME_MS, wt.durationMs)
      if (wIdx > 0) {
        assertTrue(result.wordTimings[wIdx - 1].endFrameExclusive <= wt.startFrame)
      }
    }

    println(
      "[Ayah282Benchmark] frames=$frameCount states=${result.diagnostics.stateCount} " +
        "dpCells=${result.diagnostics.dpCellCount} backpointerBytes=${result.diagnostics.backpointerBytes} " +
        "elapsedMs=${String.format("%.2f", elapsedMs)}",
    )
  }
}
