package com.tamilquran.tajweedengine

/**
 * Pure-Kotlin structural wrong-ayah candidate selectors and builders (M1.3a Stage 2).
 * Selection is deterministic and limited to same-surah neighboring ayahs as structural controls;
 * it never assumes arbitrary ayahs are acoustically or semantically confusable.
 */
object AuthoritativeAyahSelector {
  const val DEFAULT_NEIGHBOR_RADIUS = 2
  const val SURAH_COUNT = 114

  /**
   * Selects same-surah neighboring ayahs around [target], nearest first, previous before next.
   * [surahAyahCounts] is treated as the authoritative SDK `Quran.AYAHS`-style table
   * (one positive ayah count per surah at index `surah - 1`) and is never mutated.
   */
  fun selectNeighborAyahs(
    target: AyahKey,
    surahAyahCounts: IntArray,
    radius: Int = DEFAULT_NEIGHBOR_RADIUS,
  ): List<AyahKey> {
    if (radius <= 0) return emptyList()
    if (target.surah !in 1..SURAH_COUNT) return emptyList()
    val surahIndex = target.surah - 1
    if (surahIndex !in surahAyahCounts.indices) return emptyList()
    val count = surahAyahCounts[surahIndex]
    if (count <= 0) return emptyList()
    if (target.ayah !in 1..count) return emptyList()

    val maxDistance = minOf(radius, maxOf(target.ayah - 1, count - target.ayah))
    val out = ArrayList<AyahKey>(minOf(maxDistance * 2, count - 1).coerceAtLeast(0))
    for (distance in 1..maxDistance) {
      val previous = target.ayah - distance
      if (previous >= 1) {
        out.add(AyahKey(surah = target.surah, ayah = previous))
      }
      val next = target.ayah + distance
      if (next <= count) {
        out.add(AyahKey(surah = target.surah, ayah = next))
      }
    }
    return out
  }
}

object WrongAyahCandidateBuilder {
  fun build(references: List<AuthoritativeAyahReference>): List<WrongAyahSpec> {
    val out = ArrayList<WrongAyahSpec>(references.size)
    for (ref in references) {
      if (ref.surah !in 1..AuthoritativeAyahSelector.SURAH_COUNT || ref.ayah < 1) continue
      val copiedWords = ArrayList<SnapshotReferenceWordData>(ref.words.size)
      for (word in ref.words) {
        copiedWords.add(
          SnapshotReferenceWordData(
            index = word.index,
            offset = word.offset,
            units = word.units.copyOf(),
          ),
        )
      }
      out.add(
        WrongAyahSpec(
          candidateId = "auto_wrong_s${ref.surah}a${ref.ayah}",
          surah = ref.surah,
          ayah = ref.ayah,
          words = copiedWords,
          isOracleAlternative = false,
        ),
      )
    }
    return out
  }
}
