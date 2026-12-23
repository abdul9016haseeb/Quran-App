package com.tamilquran.tajweedengine

/**
 * Experimental candidate families for whole-take CTC hypothesis scoring (M1.3a Stage 2).
 * Raw scores across different families are uncalibrated and must never be compared directly.
 */
enum class CandidateFamily {
  REFERENCE,
  OMISSION,
  REPETITION,
  SUBSTITUTION,
  WRONG_AYAH,
}

data class SubstitutionSpec(
  val wordIndex: Int,
  val replacementId: String,
  val replacementUnits: IntArray,
  val sourceSurah: Int? = null,
  val sourceAyah: Int? = null,
  val sourceWordIndex: Int? = null,
  val isOracleAlternative: Boolean = false,
)

data class WrongAyahSpec(
  val candidateId: String,
  val surah: Int,
  val ayah: Int,
  val words: List<SnapshotReferenceWordData>,
  val isOracleAlternative: Boolean = false,
)

data class AyahKey(
  val surah: Int,
  val ayah: Int,
)

/**
 * An ayah resolved from the SDK's authoritative Quran reference pack.
 * Words come from `TajweedReference.words(surah, ayah)` and keep the SDK's word identity and acoustic units.
 */
data class AuthoritativeAyahReference(
  val surah: Int,
  val ayah: Int,
  val words: List<SnapshotReferenceWordData>,
)

data class CandidateBankConfig(
  val bankId: String = DEFAULT_BANK_ID,
  val substitutions: List<SubstitutionSpec> = emptyList(),
  val wrongAyahs: List<WrongAyahSpec> = emptyList(),
  /**
   * Authoritative reference-pack ayahs selected as structural alternatives for this take.
   * They feed bank-search substitution and wrong-ayah candidates only; oracle alternatives stay explicit.
   */
  val structuralReferenceAyahs: List<AuthoritativeAyahReference> = emptyList(),
) {
  companion object {
    const val DEFAULT_BANK_ID = "coverage_balanced_structural_bank_v1"
  }
}

data class DetectionCandidate(
  val candidateId: String,
  val family: CandidateFamily,
  val isOracleAlternative: Boolean,
  val sdkWordIndex: Int?,
  val sourceSurah: Int?,
  val sourceAyah: Int?,
  val tokenSequence: IntArray,
  val canonicalKey: String,
  val invalidReason: String? = null,
  val sourceWordIndex: Int? = null,
)

data class CandidateGenerationResult(
  val referenceSequence: IntArray,
  val referenceCanonicalKey: String,
  val candidates: List<DetectionCandidate>,
  val deduplicatedCount: Int,
)

/**
 * Deterministic candidate sequence builder using SDK reference word indices and acoustic units.
 * Sequence convention: `u1, 1, u2, 1, ..., un` with `1` as word-bar separator and no leading/trailing `1`.
 */
object DetectionCandidateGenerator {
  const val BLANK_TOKEN_ID = AyahTimingAligner.BLANK_TOKEN_ID
  const val WORD_BAR_TOKEN_ID = AyahTimingAligner.WORD_BAR_TOKEN_ID
  const val MIN_ACOUSTIC_TOKEN_ID = AyahTimingAligner.MIN_ACOUSTIC_TOKEN_ID
  const val EXPECTED_CLASS_COUNT = AyahTimingAligner.EXPECTED_CLASS_COUNT

  fun generate(
    surah: Int,
    ayah: Int,
    words: List<SnapshotReferenceWordData>,
    bank: CandidateBankConfig = CandidateBankConfig(),
  ): CandidateGenerationResult {
    val refSeq = joinWordsWithSeparators(words.map { it.units })
    val refKey = canonicalKey(refSeq)

    val indexCounts = HashMap<Int, Int>(words.size)
    val positionBySdkIndex = HashMap<Int, Int>(words.size)
    for (position in words.indices) {
      val sdkIdx = words[position].index
      indexCounts[sdkIdx] = (indexCounts[sdkIdx] ?: 0) + 1
      positionBySdkIndex.putIfAbsent(sdkIdx, position)
    }

    val rawCandidates = ArrayList<DetectionCandidate>()

    // 1. Omissions: remove word at list position and record its authoritative SDK word.index.
    for (position in words.indices) {
      val sdkIdx = words[position].index
      val isDuplicateIndex = (indexCounts[sdkIdx] ?: 0) > 1
      val remaining = words.filterIndexed { index, _ -> index != position }.map { it.units }
      val seq = joinWordsWithSeparators(remaining)
      val invalidReason = when {
        sdkIdx < 0 -> "negative_word_index:$sdkIdx"
        isDuplicateIndex -> "duplicate_word_index:$sdkIdx"
        seq.isEmpty() -> "empty_sequence_after_omission"
        else -> validateAcousticSequence(seq)
      }
      rawCandidates.add(
        DetectionCandidate(
          candidateId = if (isDuplicateIndex) "omit_w${sdkIdx}_p$position" else "omit_w$sdkIdx",
          family = CandidateFamily.OMISSION,
          isOracleAlternative = false,
          sdkWordIndex = sdkIdx,
          sourceSurah = surah,
          sourceAyah = ayah,
          tokenSequence = seq,
          canonicalKey = canonicalKey(seq),
          invalidReason = invalidReason,
        ),
      )
    }

    // 2. Repetitions: duplicate word at list position and record its authoritative SDK word.index.
    for (position in words.indices) {
      val sdkIdx = words[position].index
      val isDuplicateIndex = (indexCounts[sdkIdx] ?: 0) > 1
      val expanded = ArrayList<IntArray>(words.size + 1)
      for (i in words.indices) {
        expanded.add(words[i].units)
        if (i == position) expanded.add(words[i].units)
      }
      val seq = joinWordsWithSeparators(expanded)
      val invalidReason = when {
        sdkIdx < 0 -> "negative_word_index:$sdkIdx"
        isDuplicateIndex -> "duplicate_word_index:$sdkIdx"
        else -> validateAcousticSequence(seq)
      }
      rawCandidates.add(
        DetectionCandidate(
          candidateId = if (isDuplicateIndex) "repeat_w${sdkIdx}_p$position" else "repeat_w$sdkIdx",
          family = CandidateFamily.REPETITION,
          isOracleAlternative = false,
          sdkWordIndex = sdkIdx,
          sourceSurah = surah,
          sourceAyah = ayah,
          tokenSequence = seq,
          canonicalKey = canonicalKey(seq),
          invalidReason = invalidReason,
        ),
      )
    }

    // 3. Substitutions: explicit caller-supplied specs plus bank candidates derived from authoritative
    // reference donors (same SDK word.index, provenance-bearing, never oracle unless explicitly supplied).
    val substitutionSpecs = bank.substitutions + SubstitutionCandidateBuilder.build(
      surah = surah,
      ayah = ayah,
      targetWords = words,
      donors = bank.structuralReferenceAyahs,
    )
    for (spec in substitutionSpecs) {
      val indexCount = indexCounts[spec.wordIndex] ?: 0
      val targetPosition = if (spec.wordIndex >= 0 && indexCount == 1) {
        positionBySdkIndex[spec.wordIndex]
      } else {
        null
      }
      val invalidSpecReason = when {
        spec.wordIndex < 0 -> "word_index_out_of_range:${spec.wordIndex}"
        indexCount > 1 -> "duplicate_word_index:${spec.wordIndex}"
        targetPosition == null -> "word_index_out_of_range:${spec.wordIndex}"
        spec.replacementUnits.isEmpty() -> "empty_replacement_units"
        else -> validateAcousticUnitsOnly(spec.replacementUnits)
      }
      val seq = if (invalidSpecReason == null && targetPosition != null) {
        val replaced = words.mapIndexed { position, word ->
          if (position == targetPosition) spec.replacementUnits else word.units
        }
        joinWordsWithSeparators(replaced)
      } else {
        IntArray(0)
      }
      rawCandidates.add(
        DetectionCandidate(
          candidateId = "sub_w${spec.wordIndex}_${spec.replacementId}",
          family = CandidateFamily.SUBSTITUTION,
          isOracleAlternative = spec.isOracleAlternative,
          sdkWordIndex = spec.wordIndex,
          sourceSurah = spec.sourceSurah,
          sourceAyah = spec.sourceAyah,
          sourceWordIndex = spec.sourceWordIndex,
          tokenSequence = seq,
          canonicalKey = canonicalKey(seq),
          invalidReason = invalidSpecReason ?: validateAcousticSequence(seq),
        ),
      )
    }

    // 4. Wrong-ayah controls: explicit specs plus bank candidates selected from authoritative same-surah
    // structural neighbor ayahs (never oracle unless explicitly supplied).
    val wrongAyahSpecs = bank.wrongAyahs + WrongAyahCandidateBuilder.build(bank.structuralReferenceAyahs)
    for (spec in wrongAyahSpecs) {
      val invalidSpecReason = if (spec.words.isEmpty()) "empty_wrong_ayah_words" else null
      val seq = if (invalidSpecReason == null) {
        joinWordsWithSeparators(spec.words.map { it.units })
      } else {
        IntArray(0)
      }
      rawCandidates.add(
        DetectionCandidate(
          candidateId = spec.candidateId,
          family = CandidateFamily.WRONG_AYAH,
          isOracleAlternative = spec.isOracleAlternative,
          sdkWordIndex = null,
          sourceSurah = spec.surah,
          sourceAyah = spec.ayah,
          sourceWordIndex = null,
          tokenSequence = seq,
          canonicalKey = canonicalKey(seq),
          invalidReason = invalidSpecReason ?: validateAcousticSequence(seq),
        ),
      )
    }

    // Canonicalize and deduplicate valid sequences per (family, isOracleAlternative), skipping exact reference matches.
    val seen = HashSet<String>(rawCandidates.size)
    val deduplicated = ArrayList<DetectionCandidate>(rawCandidates.size)
    var deduplicatedCount = 0

    for (candidate in rawCandidates) {
      if (candidate.invalidReason != null) {
        deduplicated.add(candidate)
        continue
      }
      if (candidate.canonicalKey == refKey) {
        deduplicatedCount += 1
        continue
      }
      val dedupKey = "${candidate.family.name}:${candidate.isOracleAlternative}:${candidate.canonicalKey}"
      if (seen.add(dedupKey)) {
        deduplicated.add(candidate)
      } else {
        deduplicatedCount += 1
      }
    }

    return CandidateGenerationResult(
      referenceSequence = refSeq,
      referenceCanonicalKey = refKey,
      candidates = deduplicated,
      deduplicatedCount = deduplicatedCount,
    )
  }

  fun joinWordsWithSeparators(wordUnits: List<IntArray>): IntArray {
    if (wordUnits.isEmpty()) return IntArray(0)
    var totalSize = 0
    for (i in wordUnits.indices) {
      totalSize += wordUnits[i].size
      if (i > 0) totalSize += 1
    }
    val out = IntArray(totalSize)
    var cursor = 0
    for (i in wordUnits.indices) {
      if (i > 0) {
        out[cursor++] = WORD_BAR_TOKEN_ID
      }
      val units = wordUnits[i]
      System.arraycopy(units, 0, out, cursor, units.size)
      cursor += units.size
    }
    return out
  }

  fun canonicalKey(sequence: IntArray): String {
    if (sequence.isEmpty()) return "<empty>"
    val sb = StringBuilder(sequence.size * 3)
    for (i in sequence.indices) {
      if (i > 0) sb.append(',')
      sb.append(sequence[i])
    }
    return sb.toString()
  }

  private fun validateAcousticUnitsOnly(units: IntArray): String? {
    for (token in units) {
      if (token == BLANK_TOKEN_ID || token == WORD_BAR_TOKEN_ID || token !in MIN_ACOUSTIC_TOKEN_ID until EXPECTED_CLASS_COUNT) {
        return "invalid_acoustic_unit:$token"
      }
    }
    return null
  }

  private fun validateAcousticSequence(sequence: IntArray): String? {
    if (sequence.isEmpty()) return "empty_sequence"
    if (sequence.first() == WORD_BAR_TOKEN_ID || sequence.last() == WORD_BAR_TOKEN_ID) {
      return "boundary_word_bar"
    }
    for (i in sequence.indices) {
      val token = sequence[i]
      if (token == BLANK_TOKEN_ID || token !in 1 until EXPECTED_CLASS_COUNT) {
        return "invalid_sequence_token:$token"
      }
      if (token == WORD_BAR_TOKEN_ID && i > 0 && sequence[i - 1] == WORD_BAR_TOKEN_ID) {
        return "adjacent_word_bars"
      }
    }
    return null
  }
}
