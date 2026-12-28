package com.tamilquran.tajweedengine

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DecoderHypothesisAnalyzerTest {
  // Real v4_tokens.txt IDs from ai.quranlab:tajweedformer:4.1.2:
  // 22=ق, 33=u, 24=ل, 27=ه, 28=و, 31=a, 34=aa, 2=ء, 7=ح, 9=د, 3=ب, 32=i, 11=ر
  private fun surah112Ayah1Words(): List<SnapshotReferenceWordData> = listOf(
    SnapshotReferenceWordData(index = 0, offset = 0, units = intArrayOf(22, 33, 24)),       // ق u ل
    SnapshotReferenceWordData(index = 1, offset = 4, units = intArrayOf(27, 33, 28, 31)),   // ه u و a
    SnapshotReferenceWordData(index = 2, offset = 9, units = intArrayOf(24, 34, 27, 33)),   // ل aa ه u
    SnapshotReferenceWordData(index = 3, offset = 14, units = intArrayOf(2, 31, 7, 31, 9)),   // ء a ح a د
  )

  private fun tokensOf(ids: IntArray, conf: Float = 0.9f): List<DecodedAcousticToken> =
    ids.mapIndexed { idx, id ->
      DecodedAcousticToken(
        id = id,
        firstMs = (idx * 200).toLong(),
        lastMs = (idx * 200 + 120).toLong(),
        confidence = conf,
      )
    }

  @Test
  fun cleanHusary112001StreamMatchesExactReferenceWithoutWordBars() {
    val cleanIds = intArrayOf(22, 33, 24, 27, 33, 28, 31, 24, 34, 27, 33, 2, 31, 7, 31, 9)
    val result = DecoderHypothesisAnalyzer.compare(surah112Ayah1Words(), tokensOf(cleanIds))

    assertTrue(result.exactMatch)
    assertEquals(0, result.editDistance)
    assertEquals(16, result.referenceUnitCount)
    assertEquals(16, result.decodedUnitCount)
    assertEquals(0, result.substitutions)
    assertEquals(0, result.omissions)
    assertEquals(0, result.insertions)
    assertTrue(result.wordDiffs.none { it.isChanged })
  }

  @Test
  fun plantedHusary112001Vsub2LocalizesArbitrarySubstitutionToSdkWordIndex1() {
    // Observed on physical Oppo A15s: ق u ل [ب i ر] a ل aa ه u ء a ح a د
    val plantedIds = intArrayOf(22, 33, 24, 3, 32, 11, 31, 24, 34, 27, 33, 2, 31, 7, 31, 9)
    val result = DecoderHypothesisAnalyzer.compare(surah112Ayah1Words(), tokensOf(plantedIds))

    assertFalse(result.exactMatch)
    assertEquals(3, result.editDistance)
    assertEquals(3, result.substitutions)
    assertEquals(0, result.omissions)
    assertEquals(0, result.insertions)

    val changed = result.wordDiffs.filter { it.isChanged }
    assertEquals(1, changed.size)
    val word1 = changed.single()
    assertEquals(1, word1.sdkWordIndex)
    assertArrayEquals(intArrayOf(27, 33, 28, 31), word1.referenceUnits)
    assertArrayEquals(intArrayOf(3, 32, 11, 31), word1.decodedUnits)
    assertEquals(3, word1.substitutions)
    assertEquals(600L, word1.firstMs)
    assertEquals(1320L, word1.lastMs)
    assertEquals(0.9f, word1.minConfidence)
  }

  @Test
  fun handlesSparseWordIndicesOmissionsInsertionsAndPreservesRepeatedTokens() {
    val sparseWords = listOf(
      SnapshotReferenceWordData(index = 2, offset = 0, units = intArrayOf(24, 24, 31)), // double ل preserved
      SnapshotReferenceWordData(index = 7, offset = 4, units = intArrayOf(25, 32, 9)),
    )
    // Include blank(0) and wordBar(1) to confirm filtering, omit unit 9 in word 7, insert extra token 5 after word 2.
    val decoded = tokensOf(intArrayOf(0, 24, 24, 1, 31, 5, 25, 32))
    val result = DecoderHypothesisAnalyzer.compare(sparseWords, decoded)

    assertEquals(2, result.filteredNonAcousticCount)
    assertEquals(2, result.editDistance)
    assertEquals(1, result.insertions)
    assertEquals(1, result.omissions)
    assertEquals(listOf(2, 7), result.wordDiffs.map { it.sdkWordIndex })
    assertEquals(1, result.wordDiffs[0].insertions)
    assertArrayEquals(intArrayOf(24, 24, 31, 5), result.wordDiffs[0].decodedUnits)
    assertEquals(1, result.wordDiffs[1].omissions)
    assertArrayEquals(intArrayOf(25, 32), result.wordDiffs[1].decodedUnits)
  }

  @Test
  fun flagsAmbiguousAlignmentAndSerializesCompactJsonWithTimingAndConfidence() {
    // Omitting one of two identical tokens [24, 24] creates tied minimum-cost paths.
    val words = listOf(SnapshotReferenceWordData(index = 0, offset = 0, units = intArrayOf(24, 24)))
    val decoded = tokensOf(intArrayOf(24), conf = 0.75f)
    val cmp = DecoderHypothesisAnalyzer.compare(words, decoded)

    assertTrue(cmp.ambiguousAlignment)
    assertTrue(cmp.tiedStepCount > 0)
    assertEquals(1, cmp.editDistance)

    val json = DecoderHypothesisAnalyzer.toJson(cmp, recordId = "rec-abc", surah = 1, ayah = 1)
    assertTrue(json.contains("\"version\":\"decoder-hyp-v1\""))
    assertTrue(json.contains("\"recordId\":\"rec-abc\""))
    assertTrue(json.contains("\"ambiguousAlignment\":true"))
    assertTrue(json.contains("\"minConfidence\":0.75"))
    assertTrue(json.contains("\"firstMs\":0"))

    val wire = DecoderHypothesisAnalyzer.toWireMap(cmp, recordId = "rec-abc", surah = 1, ayah = 1)
    assertEquals("decoder-hyp-v1", wire["version"])
    assertEquals("rec-abc", wire["recordId"])
    assertEquals(true, wire["ambiguousAlignment"])
  }
}
