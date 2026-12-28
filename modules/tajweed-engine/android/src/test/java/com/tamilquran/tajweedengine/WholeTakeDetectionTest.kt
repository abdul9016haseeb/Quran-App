package com.tamilquran.tajweedengine

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files
import kotlin.math.ln

class WholeTakeDetectionTest {
  private val identity = SnapshotModelIdentity(
    modelId = "v4.0",
    modelBuild = "build-1",
    calibrationSha256 = "cal-1",
  )

  private fun sampleWords(): List<SnapshotReferenceWordData> = listOf(
    SnapshotReferenceWordData(index = 0, offset = 0, units = intArrayOf(2, 3)),
    SnapshotReferenceWordData(index = 1, offset = 3, units = intArrayOf(4, 5)),
    SnapshotReferenceWordData(index = 2, offset = 6, units = intArrayOf(6, 7)),
  )

  private fun normalizedMatrix(frames: Int, classes: Int = 38, favoredPath: IntArray? = null): FloatArray {
    val matrix = FloatArray(frames * classes)
    for (t in 0 until frames) {
      val favored = if (favoredPath != null && t < favoredPath.size) favoredPath[t] else 0
      val pFavored = 0.70
      val pOther = (1.0 - pFavored) / (classes - 1)
      val logFav = ln(pFavored).toFloat()
      val logOther = ln(pOther).toFloat()
      val base = t * classes
      for (c in 0 until classes) {
        matrix[base + c] = if (c == favored) logFav else logOther
      }
    }
    return matrix
  }

  private fun unnormalizedMatrix(frames: Int, classes: Int = 38): FloatArray =
    FloatArray(frames * classes) { -0.5f }

  @Test
  fun generatesCorrectReferenceOmissionRepetitionAndSubstitutionSequences() {
    val words = sampleWords()
    val bank = CandidateBankConfig(
      bankId = "test_bank",
      substitutions = listOf(
        SubstitutionSpec(
          wordIndex = 1,
          replacementId = "altA",
          replacementUnits = intArrayOf(8, 9),
          sourceSurah = 2,
          sourceAyah = 2,
          sourceWordIndex = 0,
        ),
      ),
      wrongAyahs = listOf(
        WrongAyahSpec(
          candidateId = "wrong_1_2",
          surah = 1,
          ayah = 2,
          words = listOf(
            SnapshotReferenceWordData(0, 0, intArrayOf(10, 11)),
            SnapshotReferenceWordData(1, 3, intArrayOf(12)),
          ),
        ),
      ),
    )

    val generated = DetectionCandidateGenerator.generate(1, 1, words, bank)

    // Reference: u1, 1, u2, 1, u3
    assertArrayEquals(intArrayOf(2, 3, 1, 4, 5, 1, 6, 7), generated.referenceSequence)

    val omitW1 = generated.candidates.first { it.candidateId == "omit_w1" }
    assertEquals(CandidateFamily.OMISSION, omitW1.family)
    assertEquals(1, omitW1.sdkWordIndex)
    assertArrayEquals(intArrayOf(2, 3, 1, 6, 7), omitW1.tokenSequence)

    val repeatW0 = generated.candidates.first { it.candidateId == "repeat_w0" }
    assertEquals(CandidateFamily.REPETITION, repeatW0.family)
    assertEquals(0, repeatW0.sdkWordIndex)
    assertArrayEquals(intArrayOf(2, 3, 1, 2, 3, 1, 4, 5, 1, 6, 7), repeatW0.tokenSequence)

    val subW1 = generated.candidates.first { it.candidateId == "sub_w1_altA" }
    assertEquals(CandidateFamily.SUBSTITUTION, subW1.family)
    assertEquals(1, subW1.sdkWordIndex)
    assertArrayEquals(intArrayOf(2, 3, 1, 8, 9, 1, 6, 7), subW1.tokenSequence)

    val wrong = generated.candidates.first { it.candidateId == "wrong_1_2" }
    assertEquals(CandidateFamily.WRONG_AYAH, wrong.family)
    assertNull(wrong.sdkWordIndex)
    assertArrayEquals(intArrayOf(10, 11, 1, 12), wrong.tokenSequence)
  }

  @Test
  fun autoGeneratesStructuralSubstitutionAndWrongAyahCandidatesWithProvenance() {
    val words = sampleWords()
    val neighbor = AuthoritativeAyahReference(
      surah = 1,
      ayah = 2,
      words = listOf(
        SnapshotReferenceWordData(0, 0, intArrayOf(8, 9)),
        SnapshotReferenceWordData(1, 3, intArrayOf(10, 11)),
        SnapshotReferenceWordData(2, 6, intArrayOf(12, 13)),
      ),
    )
    val generated = DetectionCandidateGenerator.generate(
      surah = 1,
      ayah = 1,
      words = words,
      bank = CandidateBankConfig(structuralReferenceAyahs = listOf(neighbor)),
    )
    val subs = generated.candidates.filter { it.family == CandidateFamily.SUBSTITUTION }
    assertEquals(3, subs.size)
    assertTrue(subs.all { !it.isOracleAlternative })
    assertEquals("sub_w0_auto_s1a2w0", subs[0].candidateId)
    assertEquals(1, subs[0].sourceSurah)
    assertEquals(2, subs[0].sourceAyah)
    assertEquals(0, subs[0].sourceWordIndex)

    val wrong = generated.candidates.single { it.family == CandidateFamily.WRONG_AYAH }
    assertEquals("auto_wrong_s1a2", wrong.candidateId)
    assertEquals(1, wrong.sourceSurah)
    assertEquals(2, wrong.sourceAyah)
    assertTrue(wrong.tokenSequence.contentEquals(intArrayOf(8, 9, 1, 10, 11, 1, 12, 13)))
  }

  @Test
  fun deduplicatesIdenticalCandidatesAndSkipsReferenceDuplicates() {
    val words = listOf(
      SnapshotReferenceWordData(0, 0, intArrayOf(2, 3)),
      SnapshotReferenceWordData(1, 3, intArrayOf(2, 3)),
    )
    val bank = CandidateBankConfig(
      bankId = "dedup_bank",
      substitutions = listOf(
        SubstitutionSpec(wordIndex = 0, replacementId = "same_as_ref", replacementUnits = intArrayOf(2, 3)),
      ),
    )

    val generated = DetectionCandidateGenerator.generate(1, 1, words, bank)
    // omit_w0 and omit_w1 both yield [2, 3] -> deduplicated to 1 omission; same_as_ref matches reference -> skipped.
    val omissions = generated.candidates.filter { it.family == CandidateFamily.OMISSION }
    val subs = generated.candidates.filter { it.family == CandidateFamily.SUBSTITUTION }
    assertEquals(1, omissions.size)
    assertEquals(0, subs.size)
    assertEquals(3, generated.deduplicatedCount)
  }

  @Test
  fun handlesSingleWordEmptyOmissionAndInvalidCandidateSpecsExplicitly() {
    val singleWord = listOf(SnapshotReferenceWordData(0, 0, intArrayOf(2, 3)))
    val bank = CandidateBankConfig(
      bankId = "invalid_bank",
      substitutions = listOf(
        SubstitutionSpec(wordIndex = 4, replacementId = "bad_idx", replacementUnits = intArrayOf(5)),
        SubstitutionSpec(wordIndex = 0, replacementId = "has_bar", replacementUnits = intArrayOf(1, 5)),
      ),
    )

    val generated = DetectionCandidateGenerator.generate(112, 1, singleWord, bank)
    val omitW0 = generated.candidates.first { it.candidateId == "omit_w0" }
    assertEquals("empty_sequence_after_omission", omitW0.invalidReason)

    val badIdx = generated.candidates.first { it.candidateId == "sub_w4_bad_idx" }
    assertTrue(badIdx.invalidReason!!.startsWith("word_index_out_of_range"))

    val hasBar = generated.candidates.first { it.candidateId == "sub_w0_has_bar" }
    assertEquals("invalid_acoustic_unit:1", hasBar.invalidReason)
  }

  @Test
  fun integratesForwardViterbiNormalizationAndBankSearchScoring() {
    val words = sampleWords()
    // 10 frames favoring omission of word 1: [2, 3, 1, 6, 7]
    val path = intArrayOf(2, 3, 1, 6, 7, 0, 0, 0, 0, 0)
    val head = SnapshotTimingHeadData(
      frameMs = 20,
      frames = 10,
      classes = 38,
      values = normalizedMatrix(10, 38, path),
    )

    val outcome = WholeTakeDetectionAnalyzer.analyze(
      takeId = 1L,
      expectedTakeId = 1L,
      snapshotIdentity = identity,
      activeIdentity = identity,
      timingHead = head,
      missingHeads = emptyList(),
      surah = 1,
      ayah = 1,
      referenceWords = words,
      bank = CandidateBankConfig(
        bankId = "exp_bank",
        substitutions = listOf(
          SubstitutionSpec(wordIndex = 1, replacementId = "oracle_alt", replacementUnits = intArrayOf(9, 10), isOracleAlternative = true),
        ),
      ),
    )

    assertTrue(outcome is WholeTakeAnalysisOutcome.Success)
    val res = (outcome as WholeTakeAnalysisOutcome.Success).result
    assertTrue(res.normalization.normalized)
    assertEquals("log_probabilities", res.normalization.scoreScaleLabel)
    assertTrue(res.reference.validPath)
    assertNotNull(res.reference.forwardLogScore)
    assertNotNull(res.reference.viterbiLogScore)
    assertTrue(res.reference.forwardLogScore!! >= res.reference.viterbiLogScore!!)

    val omissionFamily = res.familyResults.first { it.family == CandidateFamily.OMISSION }
    assertEquals("omit_w1", omissionFamily.bestCandidateId)
    assertEquals(1, omissionFamily.bestSdkWordIndex)
    assertTrue(omissionFamily.bankSearchScore!! > 0.0)

    // Oracle alternative must be kept separate from bank-search SUBSTITUTION family score.
    val subFamily = res.familyResults.first { it.family == CandidateFamily.SUBSTITUTION }
    assertEquals(0, subFamily.totalCandidates)
    assertNull(subFamily.bankSearchScore)
    assertEquals(1, res.oracleResults.size)
  }

  @Test
  fun labelsUnnormalizedLogPotentialsAccurately() {
    val words = sampleWords()
    val head = SnapshotTimingHeadData(
      frameMs = 20,
      frames = 10,
      classes = 38,
      values = unnormalizedMatrix(10, 38),
    )

    val outcome = WholeTakeDetectionAnalyzer.analyze(
      takeId = 2L,
      expectedTakeId = 2L,
      snapshotIdentity = identity,
      activeIdentity = identity,
      timingHead = head,
      missingHeads = emptyList(),
      surah = 1,
      ayah = 1,
      referenceWords = words,
    )

    assertTrue(outcome is WholeTakeAnalysisOutcome.Success)
    val res = (outcome as WholeTakeAnalysisOutcome.Success).result
    assertFalse(res.normalization.normalized)
    assertEquals("unnormalized_log_potentials", res.normalization.scoreScaleLabel)
    assertTrue(res.normalization.maxAbsRowSumError > 0.1)
  }

  @Test
  fun reportsNoValidPathExplicitlyWithoutTurningInvalidCandidatesIntoDetections() {
    val words = sampleWords() // ref length = 8, repetition length = 11
    // Only 8 frames: reference [2,3,1,4,5,1,6,7] fits (8 frames), repetitions (11 frames) -> NO_VALID_PATH!
    val head = SnapshotTimingHeadData(
      frameMs = 20,
      frames = 8,
      classes = 38,
      values = normalizedMatrix(8, 38),
    )

    val outcome = WholeTakeDetectionAnalyzer.analyze(
      takeId = 3L,
      expectedTakeId = 3L,
      snapshotIdentity = identity,
      activeIdentity = identity,
      timingHead = head,
      missingHeads = emptyList(),
      surah = 1,
      ayah = 1,
      referenceWords = words,
    )

    assertTrue(outcome is WholeTakeAnalysisOutcome.Success)
    val res = (outcome as WholeTakeAnalysisOutcome.Success).result
    assertTrue(res.reference.validPath)

    val repFamily = res.familyResults.first { it.family == CandidateFamily.REPETITION }
    assertEquals(0, repFamily.validCandidates)
    assertEquals(3, repFamily.invalidCandidates)
    assertNull(repFamily.bankSearchScore)

    val repCand = res.candidates.first { it.family == CandidateFamily.REPETITION }
    assertFalse(repCand.validPath)
    assertEquals("NO_VALID_PATH", repCand.failureCode)
    assertNull(repCand.forwardLogScore)
    assertNull(repCand.viterbiLogScore)
  }

  @Test
  fun serializesCompactJsonlAndRespectsPrivacyAndClearBoundaries() {
    val tempDir: File = Files.createTempDirectory("whole-take-store-test").toFile()
    try {
      val store = WholeTakeExperimentStore(tempDir)
      val head = SnapshotTimingHeadData(20, 10, 38, normalizedMatrix(10, 38))
      val outcome = WholeTakeDetectionAnalyzer.analyze(
        takeId = 4L,
        expectedTakeId = 4L,
        snapshotIdentity = identity,
        activeIdentity = identity,
        timingHead = head,
        missingHeads = emptyList(),
        surah = 1,
        ayah = 1,
        referenceWords = sampleWords(),
      ) as WholeTakeAnalysisOutcome.Success

      val jsonLine = WholeTakeDetectionAnalyzer.toJsonLine(outcome.result, recordedAtMs = 123456789L)
      assertFalse(jsonLine.contains("values"))
      assertFalse(jsonLine.contains("QURANLAB_KEY"))
      assertTrue(jsonLine.contains("\"scoringVersion\":\"m1.3a-stage2-v1\""))
      assertTrue(jsonLine.contains("\"scoreScaleLabel\":\"log_probabilities\""))

      val summary = store.append(jsonLine)
      assertEquals(1, summary.lineCount)
      assertTrue(summary.bytes > 0L)

      val exported = store.exportAll()
      assertEquals(1, exported.lineCount)
      assertTrue(exported.content.endsWith("\n"))
      assertEquals(64, exported.sha256.length)

      val inspected = store.inspectFile()
      assertTrue(inspected.exists)
      assertEquals(exported.lineCount, inspected.lineCount)
      assertEquals(exported.bytes, inspected.bytes)
      assertEquals(exported.sha256, inspected.sha256)
      assertEquals(
        "whole_take_results_20261223-120000_${exported.sha256.take(8)}.jsonl",
        WholeTakeExperimentStore.buildExportFileName("20261223-120000", exported.sha256),
      )
      // inspectFile and exportAll must not modify the underlying private file.
      assertEquals(exported.sha256, WholeTakeExperimentStore.sha256Hex(inspected.file.readBytes()))

      val cleared = store.clear()
      assertEquals(0, cleared.lineCount)
      assertEquals(0L, cleared.bytes)
      assertEquals("", store.exportAll().content)
    } finally {
      tempDir.deleteRecursively()
    }
  }

  @Test
  fun candidateToWireMapPreservesIsOracleAlternativeForOracleAndBankResults() {
    val words = sampleWords()
    val head = SnapshotTimingHeadData(20, 10, 38, normalizedMatrix(10, 38))
    val outcome = WholeTakeDetectionAnalyzer.analyze(
      takeId = 10L,
      expectedTakeId = 10L,
      snapshotIdentity = identity,
      activeIdentity = identity,
      timingHead = head,
      missingHeads = emptyList(),
      surah = 1,
      ayah = 1,
      referenceWords = words,
      bank = CandidateBankConfig(
        substitutions = listOf(
          SubstitutionSpec(
            wordIndex = 1,
            replacementId = "oracle_sub",
            replacementUnits = intArrayOf(9, 10),
            sourceSurah = 1,
            sourceAyah = 2,
            sourceWordIndex = 1,
            isOracleAlternative = true,
          ),
          SubstitutionSpec(
            wordIndex = 1,
            replacementId = "bank_sub",
            replacementUnits = intArrayOf(11, 12),
            sourceSurah = 1,
            sourceAyah = 3,
            sourceWordIndex = 1,
            isOracleAlternative = false,
          ),
        ),
      ),
    ) as WholeTakeAnalysisOutcome.Success

    val oracleMaps = outcome.result.oracleResults.map(WholeTakeDetectionAnalyzer::candidateToWireMap)
    assertEquals(1, oracleMaps.size)
    assertEquals("sub_w1_oracle_sub", oracleMaps[0]["candidateId"])
    assertEquals(true, oracleMaps[0]["isOracleAlternative"])
    assertEquals(1, oracleMaps[0]["sourceWordIndex"])

    val candidateMaps = outcome.result.candidates.map(WholeTakeDetectionAnalyzer::candidateToWireMap)
    val bankSubMap = candidateMaps.single { it["candidateId"] == "sub_w1_bank_sub" }
    assertEquals(false, bankSubMap["isOracleAlternative"])
    val oracleInCandidatesMap = candidateMaps.single { it["candidateId"] == "sub_w1_oracle_sub" }
    assertEquals(oracleInCandidatesMap, oracleMaps[0])
  }

  @Test
  fun optionsParserRejectsMalformedSubstitutionsAndWrongAyahs() {
    assertTrue(WholeTakeOptionsParser.parseSubstitutions("not-a-list") is OptionParseResult.Failure)
    assertTrue(WholeTakeOptionsParser.parseSubstitutions(listOf("not-a-map")) is OptionParseResult.Failure)
    assertTrue(
      WholeTakeOptionsParser.parseSubstitutions(
        listOf(mapOf("replacementUnits" to listOf(2, 3))),
      ) is OptionParseResult.Failure,
    )
    assertTrue(
      WholeTakeOptionsParser.parseSubstitutions(
        listOf(mapOf("wordIndex" to 1.5, "replacementUnits" to listOf(2, 3))),
      ) is OptionParseResult.Failure,
    )
    assertTrue(
      WholeTakeOptionsParser.parseSubstitutions(
        listOf(mapOf("wordIndex" to -1, "replacementUnits" to listOf(2, 3))),
      ) is OptionParseResult.Failure,
    )
    assertTrue(
      WholeTakeOptionsParser.parseSubstitutions(
        listOf(mapOf("wordIndex" to Double.NaN, "replacementUnits" to listOf(2, 3))),
      ) is OptionParseResult.Failure,
    )
    assertTrue(
      WholeTakeOptionsParser.parseSubstitutions(
        listOf(mapOf("wordIndex" to 0, "replacementUnits" to listOf(2, "bad", 3))),
      ) is OptionParseResult.Failure,
    )
    assertTrue(
      WholeTakeOptionsParser.parseSubstitutions(
        listOf(mapOf("wordIndex" to 0, "replacementUnits" to emptyList<Int>())),
      ) is OptionParseResult.Failure,
    )
    assertTrue(
      WholeTakeOptionsParser.parseSubstitutions(
        listOf(mapOf("wordIndex" to 0, "replacementId" to 123, "replacementUnits" to listOf(2))),
      ) is OptionParseResult.Failure,
    )
    assertTrue(
      WholeTakeOptionsParser.parseSubstitutions(
        listOf(mapOf("wordIndex" to 0, "replacementUnits" to listOf(2), "sourceSurah" to 115)),
      ) is OptionParseResult.Failure,
    )
    assertTrue(
      WholeTakeOptionsParser.parseSubstitutions(
        listOf(mapOf("wordIndex" to 0, "replacementUnits" to listOf(2), "sourceAyah" to 0)),
      ) is OptionParseResult.Failure,
    )
    assertTrue(
      WholeTakeOptionsParser.parseSubstitutions(
        listOf(mapOf("wordIndex" to 0, "replacementUnits" to listOf(2), "sourceWordIndex" to -1)),
      ) is OptionParseResult.Failure,
    )
    assertTrue(
      WholeTakeOptionsParser.parseSubstitutions(
        listOf(mapOf("wordIndex" to 0, "replacementUnits" to listOf(2), "isOracleAlternative" to "yes")),
      ) is OptionParseResult.Failure,
    )
    assertTrue(
      WholeTakeOptionsParser.parseSubstitutions(
        listOf(
          mapOf("wordIndex" to 0, "replacementId" to "dup", "replacementUnits" to listOf(2)),
          mapOf("wordIndex" to 0, "replacementId" to "dup", "replacementUnits" to listOf(3)),
        ),
      ) is OptionParseResult.Failure,
    )

    val counts = IntArray(114) { 7 }
    assertTrue(WholeTakeOptionsParser.parseWrongAyahs("bad", counts) is OptionParseResult.Failure)
    assertTrue(WholeTakeOptionsParser.parseWrongAyahs(listOf(42), counts) is OptionParseResult.Failure)
    assertTrue(WholeTakeOptionsParser.parseWrongAyahs(listOf(mapOf("surah" to 1)), counts) is OptionParseResult.Failure)
    assertTrue(WholeTakeOptionsParser.parseWrongAyahs(listOf(mapOf("surah" to 1.5, "ayah" to 1)), counts) is OptionParseResult.Failure)
    assertTrue(WholeTakeOptionsParser.parseWrongAyahs(listOf(mapOf("surah" to 1, "ayah" to 8)), counts) is OptionParseResult.Failure)
    assertTrue(
      WholeTakeOptionsParser.parseWrongAyahs(
        listOf(mapOf("surah" to 1, "ayah" to 2, "candidateId" to 99)),
        counts,
      ) is OptionParseResult.Failure,
    )
    assertTrue(
      WholeTakeOptionsParser.parseWrongAyahs(
        listOf(mapOf("surah" to 1, "ayah" to 2, "isOracleAlternative" to 1)),
        counts,
      ) is OptionParseResult.Failure,
    )
    assertTrue(
      WholeTakeOptionsParser.parseWrongAyahs(
        listOf(
          mapOf("surah" to 1, "ayah" to 2, "candidateId" to "same"),
          mapOf("surah" to 1, "ayah" to 3, "candidateId" to "same"),
        ),
        counts,
      ) is OptionParseResult.Failure,
    )
  }

  @Test
  fun optionsParserGeneratesCollisionResistantDeterministicDefaultIds() {
    val first = WholeTakeOptionsParser.parseSubstitutions(
      listOf(
        mapOf("wordIndex" to 1.0, "replacementUnits" to listOf(8.0, 9.0)),
        mapOf("wordIndex" to 1, "replacementId" to "   ", "replacementUnits" to listOf(10, 11)),
        mapOf("wordIndex" to 1, "replacementUnits" to listOf(8, 9)),
      ),
    ) as OptionParseResult.Success
    val second = WholeTakeOptionsParser.parseSubstitutions(
      listOf(
        mapOf("wordIndex" to 1.0, "replacementUnits" to listOf(8.0, 9.0)),
        mapOf("wordIndex" to 1, "replacementId" to "   ", "replacementUnits" to listOf(10, 11)),
        mapOf("wordIndex" to 1, "replacementUnits" to listOf(8, 9)),
      ),
    ) as OptionParseResult.Success

    val ids = first.value.map { it.replacementId }
    assertEquals(3, ids.toSet().size)
    assertEquals(ids, second.value.map { it.replacementId })

    val counts = IntArray(114) { 7 }
    val wrong = WholeTakeOptionsParser.parseWrongAyahs(
      listOf(
        mapOf("surah" to 1, "ayah" to 2),
        mapOf("surah" to 1, "ayah" to 2, "isOracleAlternative" to true),
      ),
      counts,
    ) as OptionParseResult.Success
    assertEquals(2, wrong.value.map { it.candidateId }.toSet().size)
    assertFalse(wrong.value[0].isOracleAlternative)
    assertTrue(wrong.value[1].isOracleAlternative)
  }

  @Test
  fun candidateGeneratorUsesAuthoritativeSdkWordIndexIncludingSparseAndDuplicateIndices() {
    val sparseWords = listOf(
      SnapshotReferenceWordData(index = 2, offset = 0, units = intArrayOf(2, 3)),
      SnapshotReferenceWordData(index = 5, offset = 3, units = intArrayOf(4, 5)),
      SnapshotReferenceWordData(index = 9, offset = 6, units = intArrayOf(6, 7)),
    )
    val donor = AuthoritativeAyahReference(
      surah = 1,
      ayah = 2,
      words = listOf(
        SnapshotReferenceWordData(index = 5, offset = 0, units = intArrayOf(14, 15)),
      ),
    )
    val generated = DetectionCandidateGenerator.generate(
      surah = 1,
      ayah = 1,
      words = sparseWords,
      bank = CandidateBankConfig(
        substitutions = listOf(
          SubstitutionSpec(wordIndex = 5, replacementId = "explicit_w5", replacementUnits = intArrayOf(20, 21)),
          SubstitutionSpec(wordIndex = 1, replacementId = "list_pos_not_sdk_idx", replacementUnits = intArrayOf(22, 23)),
        ),
        structuralReferenceAyahs = listOf(donor),
      ),
    )

    val omissions = generated.candidates.filter { it.family == CandidateFamily.OMISSION }
    assertEquals(listOf("omit_w2", "omit_w5", "omit_w9"), omissions.map { it.candidateId })
    assertEquals(listOf(2, 5, 9), omissions.map { it.sdkWordIndex })
    assertArrayEquals(intArrayOf(2, 3, 1, 6, 7), omissions[1].tokenSequence)

    val repetitions = generated.candidates.filter { it.family == CandidateFamily.REPETITION }
    assertEquals(listOf("repeat_w2", "repeat_w5", "repeat_w9"), repetitions.map { it.candidateId })
    assertEquals(listOf(2, 5, 9), repetitions.map { it.sdkWordIndex })

    val explicitW5 = generated.candidates.single { it.candidateId == "sub_w5_explicit_w5" }
    assertNull(explicitW5.invalidReason)
    assertEquals(5, explicitW5.sdkWordIndex)
    assertArrayEquals(intArrayOf(2, 3, 1, 20, 21, 1, 6, 7), explicitW5.tokenSequence)

    val autoW5 = generated.candidates.single { it.candidateId == "sub_w5_auto_s1a2w5" }
    assertNull(autoW5.invalidReason)
    assertEquals(5, autoW5.sdkWordIndex)
    assertEquals(5, autoW5.sourceWordIndex)
    assertArrayEquals(intArrayOf(2, 3, 1, 14, 15, 1, 6, 7), autoW5.tokenSequence)

    val badListPos = generated.candidates.single { it.candidateId == "sub_w1_list_pos_not_sdk_idx" }
    assertEquals("word_index_out_of_range:1", badListPos.invalidReason)

    val duplicateAndNegative = DetectionCandidateGenerator.generate(
      surah = 1,
      ayah = 1,
      words = listOf(
        SnapshotReferenceWordData(index = 3, offset = 0, units = intArrayOf(2, 3)),
        SnapshotReferenceWordData(index = 3, offset = 3, units = intArrayOf(4, 5)),
        SnapshotReferenceWordData(index = -1, offset = 6, units = intArrayOf(6, 7)),
      ),
      bank = CandidateBankConfig(
        substitutions = listOf(
          SubstitutionSpec(wordIndex = 3, replacementId = "dup_target", replacementUnits = intArrayOf(8, 9)),
        ),
      ),
    )
    assertEquals(
      "duplicate_word_index:3",
      duplicateAndNegative.candidates.single { it.candidateId == "sub_w3_dup_target" }.invalidReason,
    )
    assertEquals(
      "negative_word_index:-1",
      duplicateAndNegative.candidates.single { it.candidateId == "omit_w-1" }.invalidReason,
    )
    assertEquals(
      2,
      duplicateAndNegative.candidates.count { it.family == CandidateFamily.OMISSION && it.invalidReason == "duplicate_word_index:3" },
    )
  }

  @Test
  fun defaultBankIdReflectsCoverageBalancedPolicy() {
    assertEquals("coverage_balanced_structural_bank_v1", CandidateBankConfig().bankId)
  }

  @Test
  fun preparedMatrixScoringMatchesSingleCallScoreBitForBit() {
    val values = normalizedMatrix(12, 38, intArrayOf(2, 3, 1, 4, 5, 1, 6, 7, 0, 0, 0, 0))
    val sequence = intArrayOf(2, 3, 1, 4, 5, 1, 6, 7)

    val single = AlignmentHypothesisScorer.score(
      HypothesisScoreInput(logValues = values, frameCount = 12, classCount = 38, tokenSequence = sequence, blankToken = 0),
    ) as HypothesisScoreOutcome.Success
    val prepared = AlignmentHypothesisScorer.prepareMatrix(
      logValues = values,
      frameCount = 12,
      classCount = 38,
      blankToken = 0,
    ) as PreparedMatrixOutcome.Success
    val batched = AlignmentHypothesisScorer.scorePrepared(
      prepared = prepared.matrix,
      tokenSequence = sequence,
    ) as HypothesisScoreOutcome.Success

    assertEquals(single.result.forwardLogScore, batched.result.forwardLogScore, 0.0)
    assertEquals(single.result.viterbiLogScore, batched.result.viterbiLogScore, 0.0)
    assertEquals(single.result.normalization, batched.result.normalization)
  }

  @Test
  fun identityModelSeparatesSessionsRepeatedAnalysesAndExports() {
    val head = SnapshotTimingHeadData(20, 10, 38, normalizedMatrix(10, 38))
    val words = sampleWords()

    val run1 = WholeTakeDetectionAnalyzer.analyze(
      takeId = 1L,
      expectedTakeId = 1L,
      snapshotIdentity = identity,
      activeIdentity = identity,
      timingHead = head,
      missingHeads = emptyList(),
      surah = 1,
      ayah = 1,
      referenceWords = words,
      sessionId = "session-a",
    ) as WholeTakeAnalysisOutcome.Success

    // Same take analyzed a second time must keep takeKey but get a distinct recordId.
    val run2SameTake = WholeTakeDetectionAnalyzer.analyze(
      takeId = 1L,
      expectedTakeId = 1L,
      snapshotIdentity = identity,
      activeIdentity = identity,
      timingHead = head,
      missingHeads = emptyList(),
      surah = 1,
      ayah = 1,
      referenceWords = words,
      sessionId = "session-a",
      experimentConfigId = "alt_config",
    ) as WholeTakeAnalysisOutcome.Success

    // Simulated process restart: takeId resets to 1, new sessionId yields a distinct takeKey.
    val run3NewSession = WholeTakeDetectionAnalyzer.analyze(
      takeId = 1L,
      expectedTakeId = 1L,
      snapshotIdentity = identity,
      activeIdentity = identity,
      timingHead = head,
      missingHeads = emptyList(),
      surah = 1,
      ayah = 1,
      referenceWords = words,
      sessionId = "session-b",
    ) as WholeTakeAnalysisOutcome.Success

    assertEquals("session-a:1", run1.result.takeKey)
    assertEquals(run1.result.takeKey, run2SameTake.result.takeKey)
    assertTrue(run1.result.recordId != run2SameTake.result.recordId)
    assertEquals("session-b:1", run3NewSession.result.takeKey)
    assertTrue(run1.result.takeKey != run3NewSession.result.takeKey)
    assertTrue(run1.result.recordId != run3NewSession.result.recordId)

    // Re-serializing the same analysis retains the original recordId and takeKey.
    val jsonFirst = WholeTakeDetectionAnalyzer.toJsonLine(run1.result, recordedAtMs = 1L)
    val jsonSecond = WholeTakeDetectionAnalyzer.toJsonLine(run1.result, recordedAtMs = 1L)
    assertEquals(jsonFirst, jsonSecond)
    assertTrue(jsonFirst.contains("\"recordId\":\"${run1.result.recordId}\""))
    assertTrue(jsonFirst.contains("\"sessionId\":\"session-a\""))
    assertTrue(jsonFirst.contains("\"takeKey\":\"session-a:1\""))
  }
}
