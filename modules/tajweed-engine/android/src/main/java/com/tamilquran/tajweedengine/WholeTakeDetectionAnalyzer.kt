package com.tamilquran.tajweedengine

import java.io.File
import java.security.MessageDigest
import java.util.UUID

data class WholeTakeCandidateResult(
  val candidateId: String,
  val family: CandidateFamily,
  val isOracleAlternative: Boolean,
  val sdkWordIndex: Int?,
  val sourceSurah: Int?,
  val sourceAyah: Int?,
  val sourceWordIndex: Int?,
  val tokenCount: Int,
  val validPath: Boolean,
  val failureCode: String?,
  val failureMessage: String?,
  val forwardLogScore: Double?,
  val viterbiLogScore: Double?,
  val deltaForwardVsReference: Double?,
)

data class WholeTakeFamilyResult(
  val family: CandidateFamily,
  val bankSearchScore: Double?,
  val bestCandidateId: String?,
  val bestSdkWordIndex: Int?,
  val validCandidates: Int,
  val invalidCandidates: Int,
  val totalCandidates: Int,
)

data class WholeTakeReferenceResult(
  val validPath: Boolean,
  val failureCode: String?,
  val failureMessage: String?,
  val tokenCount: Int,
  val forwardLogScore: Double?,
  val viterbiLogScore: Double?,
)

data class WholeTakeNormalizationSummary(
  val normalized: Boolean,
  val maxAbsRowSumError: Double,
  val tolerance: Double,
  val scoreScaleLabel: String,
)

data class WholeTakeAnalysisResult(
  val scoringVersion: String,
  val experimentConfigId: String,
  val recordId: String,
  val sessionId: String?,
  val takeId: Long,
  val takeKey: String,
  val surah: Int,
  val ayah: Int,
  val sdkWordCount: Int,
  val bankId: String,
  val frameCount: Int,
  val classCount: Int,
  val frameMs: Int,
  val blankToken: Int,
  val wordBarToken: Int,
  val normalization: WholeTakeNormalizationSummary,
  val reference: WholeTakeReferenceResult,
  val familyResults: List<WholeTakeFamilyResult>,
  val oracleResults: List<WholeTakeCandidateResult>,
  val candidates: List<WholeTakeCandidateResult>,
  val deduplicatedCount: Int,
  val decoderHypothesis: DecoderHypothesisComparison? = null,
  val untrimmedFrameCount: Int = frameCount,
  val trimmedLeadingMs: Int = 0,
  val trimmedTrailingMs: Int = 0,
)

sealed interface WholeTakeAnalysisOutcome {
  data class Success(val result: WholeTakeAnalysisResult) : WholeTakeAnalysisOutcome
  data class Failure(val code: String, val message: String) : WholeTakeAnalysisOutcome
}

/**
 * Pure-Kotlin M1.3a Stage 2 whole-take detection analyzer.
 * Evaluates fixed candidate banks against `timing_log_probs` via [AlignmentHypothesisScorer].
 */
object WholeTakeDetectionAnalyzer {
  const val SCORING_VERSION = "m1.3a-stage2-v1"
  const val DEFAULT_EXPERIMENT_CONFIG_ID = "whole_take_default"
  const val TIMING_HEAD_NAME = TakeSnapshotAligner.TIMING_HEAD_NAME
  const val EXPECTED_FRAME_MS = AyahTimingAligner.DEFAULT_FRAME_MS
  const val EXPECTED_CLASS_COUNT = AyahTimingAligner.EXPECTED_CLASS_COUNT
  const val EXPECTED_BLANK_TOKEN = DetectionCandidateGenerator.BLANK_TOKEN_ID
  const val EXPECTED_WORD_BAR_TOKEN = DetectionCandidateGenerator.WORD_BAR_TOKEN_ID

  private val BANK_FAMILIES = listOf(
    CandidateFamily.OMISSION,
    CandidateFamily.REPETITION,
    CandidateFamily.SUBSTITUTION,
    CandidateFamily.WRONG_AYAH,
  )

  fun analyze(
    takeId: Long,
    expectedTakeId: Long?,
    snapshotIdentity: SnapshotModelIdentity,
    activeIdentity: SnapshotModelIdentity,
    timingHead: SnapshotTimingHeadData?,
    missingHeads: List<String>,
    surah: Int,
    ayah: Int,
    referenceWords: List<SnapshotReferenceWordData>,
    blankToken: Int = EXPECTED_BLANK_TOKEN,
    wordBarToken: Int = EXPECTED_WORD_BAR_TOKEN,
    bank: CandidateBankConfig = CandidateBankConfig(),
    experimentConfigId: String = DEFAULT_EXPERIMENT_CONFIG_ID,
    sessionId: String? = null,
    recordId: String = UUID.randomUUID().toString(),
    decodedTokens: List<DecodedAcousticToken>? = null,
  ): WholeTakeAnalysisOutcome {
    if (expectedTakeId != null && takeId != expectedTakeId) {
      return WholeTakeAnalysisOutcome.Failure(
        code = "snapshot_take_mismatch",
        message = "Requested takeId=$expectedTakeId does not match retained snapshot takeId=$takeId.",
      )
    }
    if (
      snapshotIdentity.modelId != activeIdentity.modelId ||
      snapshotIdentity.modelBuild != activeIdentity.modelBuild
    ) {
      return WholeTakeAnalysisOutcome.Failure(
        code = "snapshot_model_mismatch",
        message = "Snapshot takeId=$takeId does not match active model.",
      )
    }
    if (
      snapshotIdentity.calibrationSha256 != null &&
      activeIdentity.calibrationSha256 != null &&
      snapshotIdentity.calibrationSha256 != activeIdentity.calibrationSha256
    ) {
      return WholeTakeAnalysisOutcome.Failure(
        code = "snapshot_model_mismatch",
        message = "Snapshot takeId=$takeId calibration does not match active model calibration.",
      )
    }
    if (timingHead == null) {
      return WholeTakeAnalysisOutcome.Failure(
        code = "timing_head_missing",
        message = "Retained snapshot takeId=$takeId has no $TIMING_HEAD_NAME head (missingHeads=$missingHeads).",
      )
    }
    if (timingHead.frameMs != EXPECTED_FRAME_MS) {
      return WholeTakeAnalysisOutcome.Failure(
        code = "invalid_timing_head",
        message = "$TIMING_HEAD_NAME frameMs must be $EXPECTED_FRAME_MS (got ${timingHead.frameMs}).",
      )
    }
    if (timingHead.classes != EXPECTED_CLASS_COUNT) {
      return WholeTakeAnalysisOutcome.Failure(
        code = "invalid_class_count",
        message = "$TIMING_HEAD_NAME classCount must be $EXPECTED_CLASS_COUNT (got ${timingHead.classes}).",
      )
    }
    if (blankToken != EXPECTED_BLANK_TOKEN || wordBarToken != EXPECTED_WORD_BAR_TOKEN) {
      return WholeTakeAnalysisOutcome.Failure(
        code = "token_convention_mismatch",
        message = "Expected blank=$EXPECTED_BLANK_TOKEN and wordBar=$EXPECTED_WORD_BAR_TOKEN (got blank=$blankToken, wordBar=$wordBarToken).",
      )
    }
    if (referenceWords.isEmpty()) {
      return WholeTakeAnalysisOutcome.Failure(
        code = "empty_words",
        message = "SDK reference words for $surah:$ayah must not be empty.",
      )
    }

    val generated = DetectionCandidateGenerator.generate(
      surah = surah,
      ayah = ayah,
      words = referenceWords,
      bank = bank,
    )

    val trimmed = SpeechWindowTrimmer.trim(
      logValues = timingHead.values,
      frameCount = timingHead.frames,
      classCount = timingHead.classes,
      blankToken = blankToken,
      frameMs = timingHead.frameMs,
    )
    val preparedOutcome = AlignmentHypothesisScorer.prepareMatrix(
      logValues = trimmed.values,
      frameCount = trimmed.window.frameCount,
      classCount = timingHead.classes,
      blankToken = blankToken,
    )
    val prepared = when (preparedOutcome) {
      is PreparedMatrixOutcome.Failure -> return WholeTakeAnalysisOutcome.Failure(
        code = preparedOutcome.code.name.lowercase(),
        message = preparedOutcome.message,
      )
      is PreparedMatrixOutcome.Success -> preparedOutcome.matrix
    }
    val norm = prepared.normalization
    val normalization = WholeTakeNormalizationSummary(
      normalized = norm.normalized,
      maxAbsRowSumError = norm.maxAbsRowSumError,
      tolerance = norm.tolerance,
      scoreScaleLabel = if (norm.normalized) "log_probabilities" else "unnormalized_log_potentials",
    )

    val refOutcome = AlignmentHypothesisScorer.scorePrepared(
      prepared = prepared,
      tokenSequence = generated.referenceSequence,
    )

    val refResult: WholeTakeReferenceResult
    when (refOutcome) {
      is HypothesisScoreOutcome.Success -> {
        refResult = WholeTakeReferenceResult(
          validPath = true,
          failureCode = null,
          failureMessage = null,
          tokenCount = generated.referenceSequence.size,
          forwardLogScore = refOutcome.result.forwardLogScore,
          viterbiLogScore = refOutcome.result.viterbiLogScore,
        )
      }
      is HypothesisScoreOutcome.Failure -> {
        if (refOutcome.code != HypothesisScoreErrorCode.NO_VALID_PATH) {
          return WholeTakeAnalysisOutcome.Failure(
            code = refOutcome.code.name.lowercase(),
            message = refOutcome.message,
          )
        }
        refResult = WholeTakeReferenceResult(
          validPath = false,
          failureCode = refOutcome.code.name,
          failureMessage = refOutcome.message,
          tokenCount = generated.referenceSequence.size,
          forwardLogScore = null,
          viterbiLogScore = null,
        )
      }
    }

    val refForward = refResult.forwardLogScore
    val candidateResults = ArrayList<WholeTakeCandidateResult>(generated.candidates.size)
    var oracleCandidateCount = 0

    for (candidate in generated.candidates) {
      if (candidate.isOracleAlternative) oracleCandidateCount++
      if (candidate.invalidReason != null) {
        candidateResults.add(
          WholeTakeCandidateResult(
            candidateId = candidate.candidateId,
            family = candidate.family,
            isOracleAlternative = candidate.isOracleAlternative,
            sdkWordIndex = candidate.sdkWordIndex,
            sourceSurah = candidate.sourceSurah,
            sourceAyah = candidate.sourceAyah,
            sourceWordIndex = candidate.sourceWordIndex,
            tokenCount = candidate.tokenSequence.size,
            validPath = false,
            failureCode = "INVALID_CANDIDATE",
            failureMessage = candidate.invalidReason,
            forwardLogScore = null,
            viterbiLogScore = null,
            deltaForwardVsReference = null,
          ),
        )
        continue
      }

      val scoreOutcome = AlignmentHypothesisScorer.scorePrepared(
        prepared = prepared,
        tokenSequence = candidate.tokenSequence,
      )

      when (scoreOutcome) {
        is HypothesisScoreOutcome.Success -> {
          val fwd = scoreOutcome.result.forwardLogScore
          candidateResults.add(
            WholeTakeCandidateResult(
              candidateId = candidate.candidateId,
              family = candidate.family,
              isOracleAlternative = candidate.isOracleAlternative,
              sdkWordIndex = candidate.sdkWordIndex,
              sourceSurah = candidate.sourceSurah,
              sourceAyah = candidate.sourceAyah,
              sourceWordIndex = candidate.sourceWordIndex,
              tokenCount = candidate.tokenSequence.size,
              validPath = true,
              failureCode = null,
              failureMessage = null,
              forwardLogScore = fwd,
              viterbiLogScore = scoreOutcome.result.viterbiLogScore,
              deltaForwardVsReference = if (refForward != null) fwd - refForward else null,
            ),
          )
        }
        is HypothesisScoreOutcome.Failure -> {
          candidateResults.add(
            WholeTakeCandidateResult(
              candidateId = candidate.candidateId,
              family = candidate.family,
              isOracleAlternative = candidate.isOracleAlternative,
              sdkWordIndex = candidate.sdkWordIndex,
              sourceSurah = candidate.sourceSurah,
              sourceAyah = candidate.sourceAyah,
              sourceWordIndex = candidate.sourceWordIndex,
              tokenCount = candidate.tokenSequence.size,
              validPath = false,
              failureCode = scoreOutcome.code.name,
              failureMessage = scoreOutcome.message,
              forwardLogScore = null,
              viterbiLogScore = null,
              deltaForwardVsReference = null,
            ),
          )
        }
      }
    }

    val bankFamilies = BANK_FAMILIES
    val familyCount = bankFamilies.size
    val familyTotals = IntArray(familyCount)
    val familyValid = IntArray(familyCount)
    val familyBestDelta = DoubleArray(familyCount)
    val familyBestCandidates = arrayOfNulls<WholeTakeCandidateResult>(familyCount)
    val oracleResults = ArrayList<WholeTakeCandidateResult>(oracleCandidateCount)

    for (candidateResult in candidateResults) {
      if (candidateResult.isOracleAlternative) {
        oracleResults.add(candidateResult)
        continue
      }
      val familyIndex = when (candidateResult.family) {
        CandidateFamily.OMISSION -> 0
        CandidateFamily.REPETITION -> 1
        CandidateFamily.SUBSTITUTION -> 2
        CandidateFamily.WRONG_AYAH -> 3
        else -> -1
      }
      if (familyIndex < 0) continue
      familyTotals[familyIndex]++
      if (candidateResult.validPath) {
        familyValid[familyIndex]++
        val delta = candidateResult.deltaForwardVsReference
        if (delta != null) {
          val currentBest = familyBestCandidates[familyIndex]
          if (currentBest == null || delta > familyBestDelta[familyIndex]) {
            familyBestDelta[familyIndex] = delta
            familyBestCandidates[familyIndex] = candidateResult
          }
        }
      }
    }

    val familyResults = ArrayList<WholeTakeFamilyResult>(familyCount)
    for (i in 0 until familyCount) {
      val best = familyBestCandidates[i]
      val totalCount = familyTotals[i]
      val validCount = familyValid[i]
      familyResults.add(
        WholeTakeFamilyResult(
          family = bankFamilies[i],
          bankSearchScore = best?.deltaForwardVsReference,
          bestCandidateId = best?.candidateId,
          bestSdkWordIndex = best?.sdkWordIndex,
          validCandidates = validCount,
          invalidCandidates = totalCount - validCount,
          totalCandidates = totalCount,
        ),
      )
    }

    val normalizedSessionId = sessionId?.trim()?.takeIf { it.isNotEmpty() }
    val resolvedTakeKey = if (normalizedSessionId != null) "$normalizedSessionId:$takeId" else "legacy:$takeId"
    val decoderHypothesis = decodedTokens?.let {
      DecoderHypothesisAnalyzer.compare(
        referenceWords = referenceWords,
        decodedTokens = it,
        blankToken = blankToken,
        wordBarToken = wordBarToken,
      )
    }

    return WholeTakeAnalysisOutcome.Success(
      WholeTakeAnalysisResult(
        scoringVersion = SCORING_VERSION,
        experimentConfigId = experimentConfigId,
        recordId = recordId,
        sessionId = normalizedSessionId,
        takeId = takeId,
        takeKey = resolvedTakeKey,
        surah = surah,
        ayah = ayah,
        sdkWordCount = referenceWords.size,
        bankId = bank.bankId,
        frameCount = trimmed.window.frameCount,
        classCount = timingHead.classes,
        frameMs = timingHead.frameMs,
        blankToken = blankToken,
        wordBarToken = wordBarToken,
        normalization = normalization,
        reference = refResult,
        familyResults = familyResults,
        oracleResults = oracleResults,
        candidates = candidateResults,
        deduplicatedCount = generated.deduplicatedCount,
        decoderHypothesis = decoderHypothesis,
        untrimmedFrameCount = trimmed.window.untrimmedFrameCount,
        trimmedLeadingMs = trimmed.window.trimmedLeadingMs,
        trimmedTrailingMs = trimmed.window.trimmedTrailingMs,
      ),
    )
  }

  fun candidateToWireMap(cand: WholeTakeCandidateResult): Map<String, Any?> = mapOf(
    "candidateId" to cand.candidateId,
    "family" to cand.family.name,
    "isOracleAlternative" to cand.isOracleAlternative,
    "sdkWordIndex" to cand.sdkWordIndex,
    "sourceSurah" to cand.sourceSurah,
    "sourceAyah" to cand.sourceAyah,
    "sourceWordIndex" to cand.sourceWordIndex,
    "tokenCount" to cand.tokenCount,
    "validPath" to cand.validPath,
    "failureCode" to cand.failureCode,
    "failureMessage" to cand.failureMessage,
    "forwardLogScore" to cand.forwardLogScore,
    "viterbiLogScore" to cand.viterbiLogScore,
    "deltaForwardVsReference" to cand.deltaForwardVsReference,
  )

  fun toJsonLine(
    result: WholeTakeAnalysisResult,
    recordedAtMs: Long = System.currentTimeMillis(),
    errorCode: String? = null,
    errorMessage: String? = null,
  ): String {
    val sb = StringBuilder(1024)
    sb.append('{')
    sb.append("\"scoringVersion\":").append(jsonStr(result.scoringVersion))
    sb.append(",\"experimentConfigId\":").append(jsonStr(result.experimentConfigId))
    sb.append(",\"recordId\":").append(jsonStr(result.recordId))
    if (result.sessionId != null) {
      sb.append(",\"sessionId\":").append(jsonStr(result.sessionId))
      sb.append(",\"takeKey\":").append(jsonStr(result.takeKey))
    }
    sb.append(",\"recordedAtMs\":").append(recordedAtMs)
    sb.append(",\"takeId\":").append(result.takeId)
    sb.append(",\"surah\":").append(result.surah)
    sb.append(",\"ayah\":").append(result.ayah)
    sb.append(",\"sdkWordCount\":").append(result.sdkWordCount)
    sb.append(",\"bankId\":").append(jsonStr(result.bankId))
    sb.append(",\"frameCount\":").append(result.frameCount)
    sb.append(",\"untrimmedFrameCount\":").append(result.untrimmedFrameCount)
    sb.append(",\"trimmedLeadingMs\":").append(result.trimmedLeadingMs)
    sb.append(",\"trimmedTrailingMs\":").append(result.trimmedTrailingMs)
    sb.append(",\"classCount\":").append(result.classCount)
    sb.append(",\"frameMs\":").append(result.frameMs)
    sb.append(",\"blankToken\":").append(result.blankToken)
    sb.append(",\"wordBarToken\":").append(result.wordBarToken)
    sb.append(",\"deduplicatedCount\":").append(result.deduplicatedCount)

    sb.append(",\"normalization\":{")
    sb.append("\"normalized\":").append(result.normalization.normalized)
    sb.append(",\"maxAbsRowSumError\":").append(jsonDouble(result.normalization.maxAbsRowSumError))
    sb.append(",\"tolerance\":").append(jsonDouble(result.normalization.tolerance))
    sb.append(",\"scoreScaleLabel\":").append(jsonStr(result.normalization.scoreScaleLabel))
    sb.append('}')

    sb.append(",\"reference\":{")
    sb.append("\"validPath\":").append(result.reference.validPath)
    sb.append(",\"failureCode\":").append(jsonNullableStr(result.reference.failureCode))
    sb.append(",\"failureMessage\":").append(jsonNullableStr(result.reference.failureMessage))
    sb.append(",\"tokenCount\":").append(result.reference.tokenCount)
    sb.append(",\"forwardLogScore\":").append(jsonDouble(result.reference.forwardLogScore))
    sb.append(",\"viterbiLogScore\":").append(jsonDouble(result.reference.viterbiLogScore))
    sb.append('}')

    sb.append(",\"familyResults\":[")
    result.familyResults.forEachIndexed { idx, fam ->
      if (idx > 0) sb.append(',')
      sb.append('{')
      sb.append("\"family\":").append(jsonStr(fam.family.name))
      sb.append(",\"bankSearchScore\":").append(jsonDouble(fam.bankSearchScore))
      sb.append(",\"bestCandidateId\":").append(jsonNullableStr(fam.bestCandidateId))
      sb.append(",\"bestSdkWordIndex\":").append(fam.bestSdkWordIndex?.toString() ?: "null")
      sb.append(",\"validCandidates\":").append(fam.validCandidates)
      sb.append(",\"invalidCandidates\":").append(fam.invalidCandidates)
      sb.append(",\"totalCandidates\":").append(fam.totalCandidates)
      sb.append('}')
    }
    sb.append(']')

    sb.append(",\"candidates\":[")
    result.candidates.forEachIndexed { idx, cand ->
      if (idx > 0) sb.append(',')
      sb.append('{')
      sb.append("\"candidateId\":").append(jsonStr(cand.candidateId))
      sb.append(",\"family\":").append(jsonStr(cand.family.name))
      sb.append(",\"isOracleAlternative\":").append(cand.isOracleAlternative)
      sb.append(",\"sdkWordIndex\":").append(cand.sdkWordIndex?.toString() ?: "null")
      sb.append(",\"sourceSurah\":").append(cand.sourceSurah?.toString() ?: "null")
      sb.append(",\"sourceAyah\":").append(cand.sourceAyah?.toString() ?: "null")
      sb.append(",\"sourceWordIndex\":").append(cand.sourceWordIndex?.toString() ?: "null")
      sb.append(",\"tokenCount\":").append(cand.tokenCount)
      sb.append(",\"validPath\":").append(cand.validPath)
      sb.append(",\"failureCode\":").append(jsonNullableStr(cand.failureCode))
      sb.append(",\"failureMessage\":").append(jsonNullableStr(cand.failureMessage))
      sb.append(",\"forwardLogScore\":").append(jsonDouble(cand.forwardLogScore))
      sb.append(",\"viterbiLogScore\":").append(jsonDouble(cand.viterbiLogScore))
      sb.append(",\"deltaForwardVsReference\":").append(jsonDouble(cand.deltaForwardVsReference))
      sb.append('}')
    }
    sb.append(']')

    result.decoderHypothesis?.let { dh ->
      sb.append(",\"decoderHypothesis\":").append(
        DecoderHypothesisAnalyzer.toJson(dh, result.recordId, result.surah, result.ayah),
      )
    }

    if (errorCode != null || errorMessage != null) {
      sb.append(",\"error\":{")
      sb.append("\"code\":").append(jsonNullableStr(errorCode))
      sb.append(",\"message\":").append(jsonNullableStr(errorMessage))
      sb.append('}')
    }
    sb.append('}')
    return sb.toString()
  }

  private fun jsonDouble(value: Double?): String =
    if (value == null || !value.isFinite()) "null" else value.toString()

  private fun jsonNullableStr(value: String?): String =
    if (value == null) "null" else jsonStr(value)

  private fun jsonStr(value: String): String {
    val sb = StringBuilder(value.length + 2)
    sb.append('"')
    for (ch in value) {
      when (ch) {
        '"' -> sb.append("\\\"")
        '\\' -> sb.append("\\\\")
        '\n' -> sb.append("\\n")
        '\r' -> sb.append("\\r")
        '\t' -> sb.append("\\t")
        else -> {
          if (ch.code < 0x20) {
            sb.append(String.format("\\u%04x", ch.code))
          } else {
            sb.append(ch)
          }
        }
      }
    }
    sb.append('"')
    return sb.toString()
  }
}

data class WrongAyahRequest(
  val candidateId: String,
  val surah: Int,
  val ayah: Int,
  val isOracleAlternative: Boolean,
)

sealed interface OptionParseResult<out T> {
  data class Success<T>(val value: T) : OptionParseResult<T>
  data class Failure(val message: String) : OptionParseResult<Nothing>
}

/**
 * Strict, pure-Kotlin parser for bridge-supplied Stage 2 candidate options.
 * Rejects malformed explicit entries instead of dropping or coercing them, and assigns
 * deterministic, collision-resistant default IDs when `replacementId` or `candidateId` is omitted/blank.
 */
object WholeTakeOptionsParser {
  fun toStrictInt(value: Any?): Int? = when (value) {
    is Int -> value
    is Short -> value.toInt()
    is Byte -> value.toInt()
    is Long -> if (value in Int.MIN_VALUE..Int.MAX_VALUE) value.toInt() else null
    is Double -> if (value.isFinite() && value % 1.0 == 0.0 && value >= Int.MIN_VALUE.toDouble() && value <= Int.MAX_VALUE.toDouble()) value.toInt() else null
    is Float -> if (value.isFinite() && value % 1.0f == 0.0f && value >= Int.MIN_VALUE.toFloat() && value <= Int.MAX_VALUE.toFloat()) value.toInt() else null
    else -> null
  }

  fun toStrictLong(value: Any?): Long? = when (value) {
    is Long -> value
    is Int -> value.toLong()
    is Short -> value.toLong()
    is Byte -> value.toLong()
    is Double -> if (value.isFinite() && value % 1.0 == 0.0 && value >= Long.MIN_VALUE.toDouble() && value < 9223372036854775808.0) value.toLong() else null
    is Float -> if (value.isFinite() && value % 1.0f == 0.0f && value >= Long.MIN_VALUE.toFloat() && value < 9223372036854775808.0f) value.toLong() else null
    else -> null
  }

  fun parseSubstitutions(raw: Any?): OptionParseResult<List<SubstitutionSpec>> {
    if (raw == null) return OptionParseResult.Success(emptyList())
    val items = raw as? List<*>
      ?: return OptionParseResult.Failure("substitutions must be an array.")

    data class PendingSub(
      val index: Int,
      val wordIndex: Int,
      val explicitReplacementId: String?,
      val units: IntArray,
      val sourceSurah: Int?,
      val sourceAyah: Int?,
      val sourceWordIndex: Int?,
      val isOracleAlternative: Boolean,
    )

    val pending = ArrayList<PendingSub>(items.size)
    val explicitCandidateIds = HashSet<String>(items.size)

    for (idx in items.indices) {
      val map = items[idx] as? Map<*, *>
        ?: return OptionParseResult.Failure("substitutions[$idx] must be an object.")
      val wordIndex = toStrictInt(map["wordIndex"])
        ?: return OptionParseResult.Failure("substitutions[$idx].wordIndex must be an integer.")
      if (wordIndex < 0) {
        return OptionParseResult.Failure("substitutions[$idx].wordIndex must be non-negative (got $wordIndex).")
      }

      val rawReplacementId = map["replacementId"]
      val explicitReplacementId = when {
        rawReplacementId == null -> null
        rawReplacementId is String -> rawReplacementId.trim().takeIf { it.isNotEmpty() }
        else -> return OptionParseResult.Failure("substitutions[$idx].replacementId must be a string when provided.")
      }

      val rawUnits = map["replacementUnits"] as? List<*>
        ?: return OptionParseResult.Failure("substitutions[$idx].replacementUnits must be an array of integers.")
      if (rawUnits.isEmpty()) {
        return OptionParseResult.Failure("substitutions[$idx].replacementUnits must not be empty.")
      }
      val units = IntArray(rawUnits.size)
      for (unitIdx in rawUnits.indices) {
        units[unitIdx] = toStrictInt(rawUnits[unitIdx])
          ?: return OptionParseResult.Failure("substitutions[$idx].replacementUnits[$unitIdx] must be an integer.")
      }

      val sourceSurah = if (map["sourceSurah"] != null) {
        val value = toStrictInt(map["sourceSurah"])
          ?: return OptionParseResult.Failure("substitutions[$idx].sourceSurah must be an integer when provided.")
        if (value !in 1..AuthoritativeAyahSelector.SURAH_COUNT) {
          return OptionParseResult.Failure("substitutions[$idx].sourceSurah must be in 1..114 (got $value).")
        }
        value
      } else {
        null
      }

      val sourceAyah = if (map["sourceAyah"] != null) {
        val value = toStrictInt(map["sourceAyah"])
          ?: return OptionParseResult.Failure("substitutions[$idx].sourceAyah must be an integer when provided.")
        if (value < 1) {
          return OptionParseResult.Failure("substitutions[$idx].sourceAyah must be >= 1 (got $value).")
        }
        value
      } else {
        null
      }

      val sourceWordIndex = if (map["sourceWordIndex"] != null) {
        val value = toStrictInt(map["sourceWordIndex"])
          ?: return OptionParseResult.Failure("substitutions[$idx].sourceWordIndex must be an integer when provided.")
        if (value < 0) {
          return OptionParseResult.Failure("substitutions[$idx].sourceWordIndex must be >= 0 (got $value).")
        }
        value
      } else {
        null
      }

      val rawOracle = map["isOracleAlternative"]
      val isOracle = when {
        rawOracle == null -> false
        rawOracle is Boolean -> rawOracle
        else -> return OptionParseResult.Failure("substitutions[$idx].isOracleAlternative must be a boolean when provided.")
      }

      if (explicitReplacementId != null) {
        val fullId = "sub_w${wordIndex}_$explicitReplacementId"
        if (!explicitCandidateIds.add(fullId)) {
          return OptionParseResult.Failure("substitutions[$idx] duplicates explicit candidateId '$fullId'.")
        }
      }

      pending.add(
        PendingSub(
          index = idx,
          wordIndex = wordIndex,
          explicitReplacementId = explicitReplacementId,
          units = units,
          sourceSurah = sourceSurah,
          sourceAyah = sourceAyah,
          sourceWordIndex = sourceWordIndex,
          isOracleAlternative = isOracle,
        ),
      )
    }

    val usedCandidateIds = HashSet<String>(explicitCandidateIds)
    val result = ArrayList<SubstitutionSpec>(pending.size)
    for (item in pending) {
      val replacementId = item.explicitReplacementId ?: run {
        val fingerprint = shortHash(
          "${item.index}|${item.wordIndex}|${item.units.joinToString(",")}|" +
            "${item.sourceSurah ?: ""}|${item.sourceAyah ?: ""}|${item.sourceWordIndex ?: ""}|${item.isOracleAlternative}",
        )
        uniqueReplacementId(
          wordIndex = item.wordIndex,
          baseId = "alt_${item.index}_$fingerprint",
          usedCandidateIds = usedCandidateIds,
        )
      }
      result.add(
        SubstitutionSpec(
          wordIndex = item.wordIndex,
          replacementId = replacementId,
          replacementUnits = item.units,
          sourceSurah = item.sourceSurah,
          sourceAyah = item.sourceAyah,
          sourceWordIndex = item.sourceWordIndex,
          isOracleAlternative = item.isOracleAlternative,
        ),
      )
    }

    return OptionParseResult.Success(result)
  }

  fun parseWrongAyahs(
    raw: Any?,
    surahAyahCounts: IntArray? = null,
  ): OptionParseResult<List<WrongAyahRequest>> {
    if (raw == null) return OptionParseResult.Success(emptyList())
    val items = raw as? List<*>
      ?: return OptionParseResult.Failure("wrongAyahs must be an array.")

    data class PendingWrongAyah(
      val index: Int,
      val surah: Int,
      val ayah: Int,
      val explicitCandidateId: String?,
      val isOracleAlternative: Boolean,
    )

    val pending = ArrayList<PendingWrongAyah>(items.size)
    val explicitCandidateIds = HashSet<String>(items.size)

    for (idx in items.indices) {
      val map = items[idx] as? Map<*, *>
        ?: return OptionParseResult.Failure("wrongAyahs[$idx] must be an object.")
      val surah = toStrictInt(map["surah"])
        ?: return OptionParseResult.Failure("wrongAyahs[$idx].surah must be an integer.")
      val ayah = toStrictInt(map["ayah"])
        ?: return OptionParseResult.Failure("wrongAyahs[$idx].ayah must be an integer.")
      if (surah !in 1..AuthoritativeAyahSelector.SURAH_COUNT) {
        return OptionParseResult.Failure("wrongAyahs[$idx].surah must be in 1..114 (got $surah).")
      }
      if (ayah < 1) {
        return OptionParseResult.Failure("wrongAyahs[$idx].ayah must be >= 1 (got $ayah).")
      }
      if (surahAyahCounts != null) {
        val surahIdx = surah - 1
        if (surahIdx !in surahAyahCounts.indices || ayah > surahAyahCounts[surahIdx]) {
          return OptionParseResult.Failure(
            "wrongAyahs[$idx] ayah $surah:$ayah is out of range for the Quran reference table.",
          )
        }
      }

      val rawCandidateId = map["candidateId"]
      val explicitCandidateId = when {
        rawCandidateId == null -> null
        rawCandidateId is String -> rawCandidateId.trim().takeIf { it.isNotEmpty() }
        else -> return OptionParseResult.Failure("wrongAyahs[$idx].candidateId must be a string when provided.")
      }

      val rawOracle = map["isOracleAlternative"]
      val isOracle = when {
        rawOracle == null -> false
        rawOracle is Boolean -> rawOracle
        else -> return OptionParseResult.Failure("wrongAyahs[$idx].isOracleAlternative must be a boolean when provided.")
      }

      if (explicitCandidateId != null && !explicitCandidateIds.add(explicitCandidateId)) {
        return OptionParseResult.Failure("wrongAyahs[$idx] duplicates explicit candidateId '$explicitCandidateId'.")
      }

      pending.add(
        PendingWrongAyah(
          index = idx,
          surah = surah,
          ayah = ayah,
          explicitCandidateId = explicitCandidateId,
          isOracleAlternative = isOracle,
        ),
      )
    }

    val usedCandidateIds = HashSet<String>(explicitCandidateIds)
    val result = ArrayList<WrongAyahRequest>(pending.size)
    for (item in pending) {
      val candidateId = item.explicitCandidateId ?: run {
        val fingerprint = shortHash("${item.index}|${item.surah}|${item.ayah}|${item.isOracleAlternative}")
        uniqueCandidateId(
          baseId = "wrong_${item.surah}_${item.ayah}_${item.index}_$fingerprint",
          usedCandidateIds = usedCandidateIds,
        )
      }
      result.add(
        WrongAyahRequest(
          candidateId = candidateId,
          surah = item.surah,
          ayah = item.ayah,
          isOracleAlternative = item.isOracleAlternative,
        ),
      )
    }

    return OptionParseResult.Success(result)
  }

  private fun uniqueReplacementId(
    wordIndex: Int,
    baseId: String,
    usedCandidateIds: MutableSet<String>,
  ): String {
    var candidate = baseId
    var suffix = 2
    while (!usedCandidateIds.add("sub_w${wordIndex}_$candidate")) {
      candidate = "${baseId}_$suffix"
      suffix += 1
    }
    return candidate
  }

  private fun uniqueCandidateId(
    baseId: String,
    usedCandidateIds: MutableSet<String>,
  ): String {
    var candidate = baseId
    var suffix = 2
    while (!usedCandidateIds.add(candidate)) {
      candidate = "${baseId}_$suffix"
      suffix += 1
    }
    return candidate
  }

  private fun shortHash(value: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8))
    val sb = StringBuilder(8)
    for (i in 0 until 4) {
      sb.append(String.format("%02x", digest[i].toInt() and 0xff))
    }
    return sb.toString()
  }
}

data class ExperimentStoreSummary(
  val path: String,
  val lineCount: Int,
  val bytes: Long,
)

data class ExperimentStoreExport(
  val path: String,
  val lineCount: Int,
  val bytes: Long,
  val sha256: String,
  val content: String,
)

data class ExperimentStoreFileSnapshot(
  val file: File,
  val path: String,
  val exists: Boolean,
  val lineCount: Int,
  val bytes: Long,
  val sha256: String,
)

/**
 * App-private compact JSONL persistence for Stage 2 experimental records.
 * Never persists raw audio, full timing matrices, credentials, or personal data.
 */
class WholeTakeExperimentStore(
  private val directory: File,
  private val fileName: String = DEFAULT_FILE_NAME,
) {
  companion object {
    const val DEFAULT_FILE_NAME = "whole_take_results.jsonl"

    fun sha256Hex(bytes: ByteArray): String {
      val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
      val sb = StringBuilder(digest.size * 2)
      for (b in digest) {
        sb.append(String.format("%02x", b.toInt() and 0xff))
      }
      return sb.toString()
    }

    fun buildExportFileName(timestampUtc: String, sha256: String): String {
      val shortSha = sha256.take(8).ifEmpty { "00000000" }
      return "whole_take_results_${timestampUtc}_${shortSha}.jsonl"
    }
  }

  private val file: File
    get() = File(directory, fileName)

  @Synchronized
  fun append(jsonLine: String): ExperimentStoreSummary {
    if (!directory.exists()) {
      directory.mkdirs()
    }
    val line = jsonLine.trimEnd('\r', '\n') + "\n"
    file.appendText(line, Charsets.UTF_8)
    return summary()
  }

  @Synchronized
  fun summary(): ExperimentStoreSummary {
    val target = file
    if (!target.exists()) {
      return ExperimentStoreSummary(path = target.absolutePath, lineCount = 0, bytes = 0L)
    }
    val text = target.readText(Charsets.UTF_8)
    val lines = if (text.isEmpty()) 0 else text.lineSequence().count { it.isNotEmpty() }
    return ExperimentStoreSummary(
      path = target.absolutePath,
      lineCount = lines,
      bytes = target.length(),
    )
  }

  @Synchronized
  fun inspectFile(): ExperimentStoreFileSnapshot {
    val target = file
    if (!target.exists()) {
      val emptyHash = sha256Hex(ByteArray(0))
      return ExperimentStoreFileSnapshot(
        file = target,
        path = target.absolutePath,
        exists = false,
        lineCount = 0,
        bytes = 0L,
        sha256 = emptyHash,
      )
    }
    val rawBytes = target.readBytes()
    val content = rawBytes.toString(Charsets.UTF_8)
    val lines = if (content.isEmpty()) 0 else content.lineSequence().count { it.isNotEmpty() }
    return ExperimentStoreFileSnapshot(
      file = target,
      path = target.absolutePath,
      exists = true,
      lineCount = lines,
      bytes = rawBytes.size.toLong(),
      sha256 = sha256Hex(rawBytes),
    )
  }

  @Synchronized
  fun exportAll(): ExperimentStoreExport {
    val target = file
    if (!target.exists()) {
      return ExperimentStoreExport(
        path = target.absolutePath,
        lineCount = 0,
        bytes = 0L,
        sha256 = sha256Hex(ByteArray(0)),
        content = "",
      )
    }
    val rawBytes = target.readBytes()
    val content = rawBytes.toString(Charsets.UTF_8)
    val lines = if (content.isEmpty()) 0 else content.lineSequence().count { it.isNotEmpty() }
    return ExperimentStoreExport(
      path = target.absolutePath,
      lineCount = lines,
      bytes = rawBytes.size.toLong(),
      sha256 = sha256Hex(rawBytes),
      content = content,
    )
  }

  @Synchronized
  fun clear(): ExperimentStoreSummary {
    val target = file
    if (target.exists()) {
      target.delete()
    }
    return ExperimentStoreSummary(path = target.absolutePath, lineCount = 0, bytes = 0L)
  }
}
