package com.tamilquran.tajweedengine

/**
 * Pure-Kotlin aligned same-position substitution candidate builder (M1.3a Stage 2).
 * Aligned same-position replacement is a structural control, not a claim of phonetic
 * or semantic confusability.
 *
 * Uses deterministic per-target round-robin selection across valid same-surah donors so
 * later ayah words are represented before earlier words consume multiple slots under [maxCandidates].
 */
object SubstitutionCandidateBuilder {
  const val DEFAULT_MAX_CANDIDATES = 64

  fun build(
    surah: Int,
    ayah: Int,
    targetWords: List<SnapshotReferenceWordData>,
    donors: List<AuthoritativeAyahReference>,
    maxCandidates: Int = DEFAULT_MAX_CANDIDATES,
  ): List<SubstitutionSpec> {
    if (maxCandidates <= 0 || targetWords.isEmpty() || donors.isEmpty()) return emptyList()

    val orderedTargets = targetWords
      .filter { it.index >= 0 }
      .sortedBy { it.index }
    if (orderedTargets.isEmpty()) return emptyList()

    data class IndexedDonor(
      val surah: Int,
      val ayah: Int,
      val wordsByIndex: Map<Int, SnapshotReferenceWordData>,
    )

    val validDonors = ArrayList<IndexedDonor>(donors.size)
    for (donor in donors) {
      if (donor.surah !in 1..114 || donor.ayah < 1) continue
      if (donor.surah == surah && donor.ayah == ayah) continue
      if (donor.words.isEmpty()) continue
      val wordsByIndex = HashMap<Int, SnapshotReferenceWordData>(donor.words.size)
      for (word in donor.words) {
        wordsByIndex.putIfAbsent(word.index, word)
      }
      validDonors.add(IndexedDonor(donor.surah, donor.ayah, wordsByIndex))
    }
    if (validDonors.isEmpty()) return emptyList()

    val matchesByTarget = ArrayList<List<Pair<IndexedDonor, SnapshotReferenceWordData>>>(orderedTargets.size)
    var maxQueueSize = 0
    for (target in orderedTargets) {
      val matches = ArrayList<Pair<IndexedDonor, SnapshotReferenceWordData>>()
      for (donor in validDonors) {
        val donorWord = donor.wordsByIndex[target.index] ?: continue
        if (donorWord.units.contentEquals(target.units)) continue
        matches.add(donor to donorWord)
      }
      if (matches.size > maxQueueSize) maxQueueSize = matches.size
      matchesByTarget.add(matches)
    }
    if (maxQueueSize == 0) return emptyList()

    val specs = ArrayList<SubstitutionSpec>(minOf(maxCandidates, orderedTargets.size * maxQueueSize))
    val usedCandidateIds = HashSet<String>()

    for (round in 0 until maxQueueSize) {
      for (targetIdx in orderedTargets.indices) {
        val matches = matchesByTarget[targetIdx]
        if (round >= matches.size) continue
        val target = orderedTargets[targetIdx]
        val (donor, donorWord) = matches[round]
        val baseId = "auto_s${donor.surah}a${donor.ayah}w${donorWord.index}"
        var replacementId = baseId
        var suffix = 2
        while (!usedCandidateIds.add("sub_w${target.index}_$replacementId")) {
          replacementId = "${baseId}_$suffix"
          suffix += 1
        }
        specs.add(
          SubstitutionSpec(
            wordIndex = target.index,
            replacementId = replacementId,
            replacementUnits = donorWord.units.copyOf(),
            sourceSurah = donor.surah,
            sourceAyah = donor.ayah,
            sourceWordIndex = donorWord.index,
            isOracleAlternative = false,
          ),
        )
        if (specs.size >= maxCandidates) return specs
      }
    }
    return specs
  }
}
