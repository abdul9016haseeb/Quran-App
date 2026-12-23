package com.tamilquran.tajweedengine

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertTrue
import org.junit.Test

class WrongAyahCandidateBuilderTest {
  private fun countsTable(): IntArray {
    val counts = IntArray(114) { 5 }
    counts[0] = 7
    counts[1] = 286
    counts[107] = 3
    counts[111] = 1
    counts[113] = 6
    return counts
  }

  private fun word(index: Int, offset: Int, units: IntArray) =
    SnapshotReferenceWordData(index = index, offset = offset, units = units)

  @Test
  fun selectorReturnsNearestSameSurahNeighborsPreviousBeforeNext() {
    val counts = countsTable()
    val target = AyahKey(surah = 2, ayah = 100)

    assertEquals(
      listOf(
        AyahKey(2, 99),
        AyahKey(2, 101),
        AyahKey(2, 98),
        AyahKey(2, 102),
      ),
      AuthoritativeAyahSelector.selectNeighborAyahs(target, counts),
    )
    assertEquals(
      listOf(AyahKey(2, 99), AyahKey(2, 101)),
      AuthoritativeAyahSelector.selectNeighborAyahs(target, counts, radius = 1),
    )
    assertEquals(
      listOf(AyahKey(2, 99), AyahKey(2, 101), AyahKey(2, 98), AyahKey(2, 102), AyahKey(2, 97), AyahKey(2, 103)),
      AuthoritativeAyahSelector.selectNeighborAyahs(target, counts, radius = 3),
    )
  }

  @Test
  fun selectorHandlesSurahEdgesAndSingleAyahSurah() {
    val counts = countsTable()

    assertEquals(
      listOf(AyahKey(2, 2), AyahKey(2, 3)),
      AuthoritativeAyahSelector.selectNeighborAyahs(AyahKey(2, 1), counts),
    )
    assertEquals(
      listOf(AyahKey(2, 285), AyahKey(2, 284)),
      AuthoritativeAyahSelector.selectNeighborAyahs(AyahKey(2, 286), counts),
    )
    assertEquals(
      emptyList<AyahKey>(),
      AuthoritativeAyahSelector.selectNeighborAyahs(AyahKey(112, 1), counts),
    )
    assertEquals(
      listOf(AyahKey(114, 5), AyahKey(114, 4)),
      AuthoritativeAyahSelector.selectNeighborAyahs(AyahKey(114, 6), counts),
    )
  }

  @Test
  fun selectorReturnsEmptyForInvalidTargetTableOrRadius() {
    val counts = countsTable()

    assertTrue(AuthoritativeAyahSelector.selectNeighborAyahs(AyahKey(0, 1), counts).isEmpty())
    assertTrue(AuthoritativeAyahSelector.selectNeighborAyahs(AyahKey(115, 1), counts).isEmpty())
    assertTrue(AuthoritativeAyahSelector.selectNeighborAyahs(AyahKey(2, 0), counts).isEmpty())
    assertTrue(AuthoritativeAyahSelector.selectNeighborAyahs(AyahKey(2, 287), counts).isEmpty())
    assertTrue(AuthoritativeAyahSelector.selectNeighborAyahs(AyahKey(2, 1), counts, radius = 0).isEmpty())
    assertTrue(AuthoritativeAyahSelector.selectNeighborAyahs(AyahKey(2, 1), counts, radius = -2).isEmpty())
    assertTrue(AuthoritativeAyahSelector.selectNeighborAyahs(AyahKey(114, 1), IntArray(113) { 5 }).isEmpty())
    assertTrue(AuthoritativeAyahSelector.selectNeighborAyahs(AyahKey(1, 1), IntArray(0)).isEmpty())
    assertTrue(AuthoritativeAyahSelector.selectNeighborAyahs(AyahKey(1, 1), IntArray(114)).isEmpty())
  }

  @Test
  fun selectorDoesNotMutateSurahAyahCounts() {
    val counts = countsTable()
    val snapshot = counts.copyOf()

    AuthoritativeAyahSelector.selectNeighborAyahs(AyahKey(2, 100), counts, radius = 2)
    AuthoritativeAyahSelector.selectNeighborAyahs(AyahKey(1, 1), counts, radius = 10)

    assertArrayEquals(snapshot, counts)
  }

  @Test
  fun builderPreservesCoordinatesWordIndicesAndCopiesUnitsDefensively() {
    val unitsA = intArrayOf(2, 3, 4)
    val unitsB = intArrayOf(5)
    val words = listOf(word(0, 0, unitsA), word(1, 3, unitsB))
    val refs = listOf(
      AuthoritativeAyahReference(surah = 2, ayah = 100, words = words),
      AuthoritativeAyahReference(surah = 1, ayah = 1, words = listOf(word(0, 0, intArrayOf(7)))),
    )

    val specs = WrongAyahCandidateBuilder.build(refs)

    assertEquals(2, specs.size)
    val first = specs[0]
    assertEquals("auto_wrong_s2a100", first.candidateId)
    assertEquals(2, first.surah)
    assertEquals(100, first.ayah)
    assertFalse(first.isOracleAlternative)
    assertEquals(2, first.words.size)
    assertEquals(0, first.words[0].index)
    assertEquals(0, first.words[0].offset)
    assertEquals(1, first.words[1].index)
    assertEquals(3, first.words[1].offset)
    assertArrayEquals(intArrayOf(2, 3, 4), first.words[0].units)
    assertArrayEquals(intArrayOf(5), first.words[1].units)

    // Mutating source units after build must not alter the copied candidate words.
    unitsA[0] = 99
    assertArrayEquals(intArrayOf(2, 3, 4), first.words[0].units)
    assertNotSame(unitsA, first.words[0].units)

    // Mutating returned candidate units must not alter the source reference.
    first.words[1].units[0] = 88
    assertArrayEquals(intArrayOf(5), unitsB)
  }

  @Test
  fun builderIsDeterministicAndPreservesOrderAndDuplicates() {
    val refs = listOf(
      AuthoritativeAyahReference(3, 2, listOf(word(0, 0, intArrayOf(2)))),
      AuthoritativeAyahReference(1, 2, listOf(word(0, 0, intArrayOf(3)))),
      AuthoritativeAyahReference(3, 2, listOf(word(0, 0, intArrayOf(4)))),
    )

    val firstRun = WrongAyahCandidateBuilder.build(refs)
    val secondRun = WrongAyahCandidateBuilder.build(refs)

    assertEquals(listOf("auto_wrong_s3a2", "auto_wrong_s1a2", "auto_wrong_s3a2"), firstRun.map { it.candidateId })
    assertEquals(firstRun.map { it.candidateId }, secondRun.map { it.candidateId })
    assertArrayEquals(intArrayOf(2), firstRun[0].words[0].units)
    assertArrayEquals(intArrayOf(4), firstRun[2].words[0].units)
    assertFalse(firstRun.any { it.isOracleAlternative })
  }

  @Test
  fun builderEmitsEmptyWordsAsInvalidObservableSpec() {
    val refs = listOf(
      AuthoritativeAyahReference(surah = 1, ayah = 2, words = emptyList()),
      AuthoritativeAyahReference(surah = 1, ayah = 3, words = listOf(word(0, 0, intArrayOf(8)))),
    )

    val specs = WrongAyahCandidateBuilder.build(refs)

    assertEquals(2, specs.size)
    assertEquals("auto_wrong_s1a2", specs[0].candidateId)
    assertTrue(specs[0].words.isEmpty())

    val generated = DetectionCandidateGenerator.generate(1, 1, listOf(word(0, 0, intArrayOf(2))), CandidateBankConfig(wrongAyahs = specs))
    val emptyCandidate = generated.candidates.first { it.candidateId == "auto_wrong_s1a2" }
    assertEquals("empty_wrong_ayah_words", emptyCandidate.invalidReason)
    assertEquals(CandidateFamily.WRONG_AYAH, emptyCandidate.family)
  }

  @Test
  fun builderSkipsMalformedCoordinatesAndPreservesOrder() {
    val refs = listOf(
      AuthoritativeAyahReference(surah = 0, ayah = 1, words = listOf(word(0, 0, intArrayOf(2)))),
      AuthoritativeAyahReference(surah = 115, ayah = 1, words = listOf(word(0, 0, intArrayOf(3)))),
      AuthoritativeAyahReference(surah = 1, ayah = 0, words = listOf(word(0, 0, intArrayOf(4)))),
      AuthoritativeAyahReference(surah = 1, ayah = -1, words = listOf(word(0, 0, intArrayOf(5)))),
      AuthoritativeAyahReference(surah = 2, ayah = 5, words = listOf(word(0, 0, intArrayOf(6)))),
      AuthoritativeAyahReference(surah = 114, ayah = 1, words = listOf(word(0, 0, intArrayOf(7)))),
    )

    val specs = WrongAyahCandidateBuilder.build(refs)

    assertEquals(listOf("auto_wrong_s2a5", "auto_wrong_s114a1"), specs.map { it.candidateId })
  }
}
