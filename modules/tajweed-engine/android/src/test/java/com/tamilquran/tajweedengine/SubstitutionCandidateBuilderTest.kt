package com.tamilquran.tajweedengine

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SubstitutionCandidateBuilderTest {
  private fun word(index: Int, units: IntArray): SnapshotReferenceWordData =
    SnapshotReferenceWordData(index = index, offset = 0, units = units)

  @Test
  fun buildsAlignedSamePositionReplacementWithProvenanceAndCopiesUnits() {
    val targetUnits0 = intArrayOf(2, 3)
    val targetUnits1 = intArrayOf(4, 5)
    val donorUnits0 = intArrayOf(10, 11)
    val donorUnits1 = intArrayOf(12, 13)
    val targets = listOf(
      word(index = 0, units = targetUnits0),
      word(index = 1, units = targetUnits1),
    )
    val donor = AuthoritativeAyahReference(
      surah = 2,
      ayah = 2,
      words = listOf(
        word(index = 0, units = donorUnits0),
        word(index = 1, units = donorUnits1),
      ),
    )

    val specs = SubstitutionCandidateBuilder.build(1, 1, targets, listOf(donor))

    assertEquals(2, specs.size)
    val first = specs[0]
    assertEquals(0, first.wordIndex)
    assertEquals("auto_s2a2w0", first.replacementId)
    assertArrayEquals(intArrayOf(10, 11), first.replacementUnits)
    assertEquals(2, first.sourceSurah)
    assertEquals(2, first.sourceAyah)
    assertEquals(0, first.sourceWordIndex)
    assertFalse(first.isOracleAlternative)

    val second = specs[1]
    assertEquals(1, second.wordIndex)
    assertEquals("auto_s2a2w1", second.replacementId)
    assertArrayEquals(intArrayOf(12, 13), second.replacementUnits)
    assertEquals(2, second.sourceSurah)
    assertEquals(2, second.sourceAyah)
    assertEquals(1, second.sourceWordIndex)
    assertFalse(second.isOracleAlternative)

    assertFalse(first.replacementUnits === donorUnits0)
    first.replacementUnits[0] = 99
    assertArrayEquals(intArrayOf(10, 11), donorUnits0)
    assertArrayEquals(intArrayOf(12, 13), donorUnits1)
    assertArrayEquals(intArrayOf(2, 3), targetUnits0)
    assertArrayEquals(intArrayOf(4, 5), targetUnits1)
  }

  @Test
  fun skipsSelfEmptySameUnitAndMalformedDonors() {
    val targets = listOf(word(index = 0, units = intArrayOf(2, 3)))
    val donors = listOf(
      AuthoritativeAyahReference(1, 1, listOf(word(0, intArrayOf(9, 9)))),
      AuthoritativeAyahReference(0, 2, listOf(word(0, intArrayOf(8, 8)))),
      AuthoritativeAyahReference(115, 2, listOf(word(0, intArrayOf(8, 8)))),
      AuthoritativeAyahReference(2, 0, listOf(word(0, intArrayOf(8, 8)))),
      AuthoritativeAyahReference(2, 3, emptyList()),
      AuthoritativeAyahReference(2, 4, listOf(word(0, intArrayOf(2, 3)))),
      AuthoritativeAyahReference(2, 5, listOf(word(3, intArrayOf(7, 8)))),
      AuthoritativeAyahReference(2, 6, listOf(word(0, intArrayOf(6, 7)))),
    )

    val specs = SubstitutionCandidateBuilder.build(1, 1, targets, donors)

    assertEquals(1, specs.size)
    val spec = specs.single()
    assertEquals(0, spec.wordIndex)
    assertEquals("auto_s2a6w0", spec.replacementId)
    assertArrayEquals(intArrayOf(6, 7), spec.replacementUnits)
    assertEquals(2, spec.sourceSurah)
    assertEquals(6, spec.sourceAyah)
    assertEquals(0, spec.sourceWordIndex)
    assertFalse(spec.isOracleAlternative)
  }

  @Test
  fun matchesWordIndexForOutOfOrderNonContiguousTargetAndDonorWords() {
    val targets = listOf(
      word(index = -1, units = intArrayOf(1, 2)),
      word(index = 5, units = intArrayOf(50, 51)),
      word(index = 2, units = intArrayOf(20, 21)),
    )
    val donor = AuthoritativeAyahReference(
      surah = 3,
      ayah = 4,
      words = listOf(
        word(index = 9, units = intArrayOf(90)),
        word(index = 5, units = intArrayOf(55, 56)),
        word(index = 2, units = intArrayOf(22, 23)),
      ),
    )

    val specs = SubstitutionCandidateBuilder.build(1, 1, targets, listOf(donor))

    assertEquals(listOf(2, 5), specs.map { it.wordIndex })
    assertEquals(listOf("auto_s3a4w2", "auto_s3a4w5"), specs.map { it.replacementId })
    assertEquals(listOf(2, 5), specs.map { it.sourceWordIndex })
    assertArrayEquals(intArrayOf(22, 23), specs[0].replacementUnits)
    assertArrayEquals(intArrayOf(55, 56), specs[1].replacementUnits)
  }

  @Test
  fun capsDeterministicallyInIterationOrderAndRejectsNonPositiveLimit() {
    val targets = listOf(
      word(index = 1, units = intArrayOf(4, 5)),
      word(index = 0, units = intArrayOf(2, 3)),
    )
    val donors = listOf(
      AuthoritativeAyahReference(
        surah = 2,
        ayah = 2,
        words = listOf(word(0, intArrayOf(20)), word(1, intArrayOf(21))),
      ),
      AuthoritativeAyahReference(
        surah = 3,
        ayah = 3,
        words = listOf(word(0, intArrayOf(30)), word(1, intArrayOf(31))),
      ),
    )

    val capped = SubstitutionCandidateBuilder.build(1, 1, targets, donors, maxCandidates = 3)
    assertEquals(3, capped.size)
    assertEquals(listOf(0, 1, 0), capped.map { it.wordIndex })
    assertEquals(
      listOf("auto_s2a2w0", "auto_s2a2w1", "auto_s3a3w0"),
      capped.map { it.replacementId },
    )
    assertArrayEquals(intArrayOf(30), capped[2].replacementUnits)

    val cappedAgain = SubstitutionCandidateBuilder.build(1, 1, targets, donors, maxCandidates = 3)
    assertEquals(capped.map { it.wordIndex }, cappedAgain.map { it.wordIndex })
    assertEquals(capped.map { it.replacementId }, cappedAgain.map { it.replacementId })

    assertTrue(SubstitutionCandidateBuilder.build(1, 1, targets, donors, maxCandidates = 0).isEmpty())
    assertTrue(SubstitutionCandidateBuilder.build(1, 1, targets, donors, maxCandidates = -1).isEmpty())
  }

  @Test
  fun returnsEmptyForEmptyTargetsOrDonorsAndEmitsDuplicateSequencesInOrder() {
    val donor = AuthoritativeAyahReference(2, 2, listOf(word(0, intArrayOf(8, 9))))
    assertTrue(SubstitutionCandidateBuilder.build(1, 1, emptyList(), listOf(donor)).isEmpty())
    assertTrue(
      SubstitutionCandidateBuilder.build(
        1,
        1,
        listOf(word(0, intArrayOf(2, 3))),
        emptyList(),
      ).isEmpty(),
    )

    val targets = listOf(word(index = 0, units = intArrayOf(2, 3)))
    val duplicateDonors = listOf(
      AuthoritativeAyahReference(2, 2, listOf(word(0, intArrayOf(8, 9)))),
      AuthoritativeAyahReference(2, 3, listOf(word(0, intArrayOf(8, 9)))),
    )
    val specs = SubstitutionCandidateBuilder.build(1, 1, targets, duplicateDonors)

    assertEquals(listOf("auto_s2a2w0", "auto_s2a3w0"), specs.map { it.replacementId })
    assertArrayEquals(intArrayOf(8, 9), specs[0].replacementUnits)
    assertArrayEquals(intArrayOf(8, 9), specs[1].replacementUnits)
    assertFalse(specs[0].replacementUnits === specs[1].replacementUnits)
    assertTrue(specs.all { !it.isOracleAlternative })

    val repeated = SubstitutionCandidateBuilder.build(1, 1, targets, duplicateDonors)
    assertEquals(specs.map { it.replacementId }, repeated.map { it.replacementId })
    assertEquals(specs.map { it.wordIndex }, repeated.map { it.wordIndex })
  }

  @Test
  fun balancesCoverageAcrossTwentyPlusWordsWithFourDonorsAndPreservesSparseIndices() {
    val sparseIndices = (0 until 24).map { it * 3 + 2 } // 2, 5, 8, ..., 71
    val targets = sparseIndices.reversed().map { sdkIdx ->
      word(index = sdkIdx, units = intArrayOf(2, 3))
    }
    val donors = listOf(
      // Short first donor covers only early words to verify per-target round-robin still covers late words in round 0.
      AuthoritativeAyahReference(
        surah = 2,
        ayah = 10,
        words = sparseIndices.take(4).map { sdkIdx -> word(sdkIdx, intArrayOf(10, 11)) },
      ),
      AuthoritativeAyahReference(
        surah = 2,
        ayah = 11,
        words = sparseIndices.map { sdkIdx -> word(sdkIdx, intArrayOf(12, 13)) },
      ),
      AuthoritativeAyahReference(
        surah = 2,
        ayah = 12,
        words = sparseIndices.map { sdkIdx -> word(sdkIdx, intArrayOf(14, 15)) },
      ),
      AuthoritativeAyahReference(
        surah = 2,
        ayah = 13,
        words = sparseIndices.map { sdkIdx -> word(sdkIdx, intArrayOf(16, 17)) },
      ),
    )

    val specs = SubstitutionCandidateBuilder.build(2, 9, targets, donors)
    val repeat = SubstitutionCandidateBuilder.build(2, 9, targets, donors)

    assertEquals(SubstitutionCandidateBuilder.DEFAULT_MAX_CANDIDATES, specs.size)
    // Round 0 covers every single target word (including the last word, index 71) before any word gets a 2nd donor.
    assertEquals(sparseIndices, specs.take(24).map { it.wordIndex })
    assertEquals(sparseIndices.toSet(), specs.map { it.wordIndex }.toSet())
    assertTrue(specs.all { it.sourceSurah == 2 && it.sourceAyah in 10..13 && it.sourceWordIndex == it.wordIndex })
    assertTrue(specs.all { !it.isOracleAlternative })
    assertEquals(specs.size, specs.map { "sub_w${it.wordIndex}_${it.replacementId}" }.toSet().size)

    // Balanced counts: each of the 24 words gets 2 or 3 candidates (no late-word starvation).
    val countsByWord = specs.groupingBy { it.wordIndex }.eachCount()
    assertTrue(countsByWord.values.min() >= 2)
    assertTrue(countsByWord.values.max() - countsByWord.values.min() <= 1)

    // Deterministic across repeated runs.
    assertEquals(specs.map { it.wordIndex }, repeat.map { it.wordIndex })
    assertEquals(specs.map { it.replacementId }, repeat.map { it.replacementId })
    assertEquals(specs.map { it.sourceAyah }, repeat.map { it.sourceAyah })

    // Duplicate donor entries produce collision-free candidate IDs.
    val dupDonors = listOf(donors[1], donors[1])
    val dupSpecs = SubstitutionCandidateBuilder.build(2, 9, targets.take(3), dupDonors)
    assertEquals(6, dupSpecs.size)
    assertEquals(6, dupSpecs.map { "sub_w${it.wordIndex}_${it.replacementId}" }.toSet().size)
  }
}
