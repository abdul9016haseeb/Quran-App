package com.tamilquran.tajweedengine

/**
 * Pure-Kotlin token-level comparison between the SDK's CTC decoded acoustic token stream
 * and authoritative SDK reference words (`TajweedReference.words`).
 *
 * Kept strictly separate from the structural candidate bank:
 * - Aligns acoustic unit IDs directly (filtering out blank=0 and wordBar=1), so it does NOT
 *   depend on the decoder emitting `|` word-bar tokens (observed absent in SDK 4.1.2 `decoded.tokens`).
 * - Preserves repeated acoustic tokens after CTC decoding (never collapses valid doubles like `ل ل`).
 * - Maps edits back to authoritative SDK `word.index` values, including sparse/non-contiguous indices.
 * - Never invents Arabic words, confidence values, or Tajweed correctness verdicts.
 */
data class DecodedAcousticToken(
  val id: Int,
  val firstMs: Long,
  val lastMs: Long,
  val confidence: Float,
)

enum class UnitEditOp {
  MATCH,
  SUBSTITUTE,
  OMIT,
  INSERT,
}

data class UnitEditStep(
  val op: UnitEditOp,
  val sdkWordIndex: Int?,
  val referenceTokenId: Int?,
  val decodedTokenId: Int?,
  val decodedFirstMs: Long?,
  val decodedLastMs: Long?,
  val decodedConfidence: Float?,
)

data class DecoderWordDiff(
  val sdkWordIndex: Int,
  val referenceUnits: IntArray,
  val decodedUnits: IntArray,
  val substitutions: Int,
  val omissions: Int,
  val insertions: Int,
  val firstMs: Long?,
  val lastMs: Long?,
  val minConfidence: Float?,
) {
  val isChanged: Boolean get() = substitutions > 0 || omissions > 0 || insertions > 0
}

data class DecoderHypothesisComparison(
  val exactMatch: Boolean,
  val ambiguousAlignment: Boolean,
  val tiedStepCount: Int,
  val editDistance: Int,
  val referenceUnitCount: Int,
  val decodedUnitCount: Int,
  val substitutions: Int,
  val omissions: Int,
  val insertions: Int,
  val filteredNonAcousticCount: Int,
  val wordDiffs: List<DecoderWordDiff>,
  val leadingInsertions: Int,
  val editSteps: List<UnitEditStep>,
)

object DecoderHypothesisAnalyzer {
  const val VERSION = "decoder-hyp-v1"
  const val BLANK_TOKEN_ID = AyahTimingAligner.BLANK_TOKEN_ID
  const val WORD_BAR_TOKEN_ID = AyahTimingAligner.WORD_BAR_TOKEN_ID

  fun compare(
    referenceWords: List<SnapshotReferenceWordData>,
    decodedTokens: List<DecodedAcousticToken>,
    blankToken: Int = BLANK_TOKEN_ID,
    wordBarToken: Int = WORD_BAR_TOKEN_ID,
  ): DecoderHypothesisComparison {
    val refTokenIds = ArrayList<Int>()
    val refWordIndices = ArrayList<Int>()
    val wordOrder = ArrayList<SnapshotReferenceWordData>(referenceWords.size)
    for (word in referenceWords) {
      wordOrder.add(word)
      for (unit in word.units) {
        if (unit == blankToken || unit == wordBarToken) continue
        refTokenIds.add(unit)
        refWordIndices.add(word.index)
      }
    }

    val acousticDecoded = ArrayList<DecodedAcousticToken>(decodedTokens.size)
    var filtered = 0
    for (tok in decodedTokens) {
      if (tok.id == blankToken || tok.id == wordBarToken) {
        filtered += 1
      } else {
        acousticDecoded.add(tok)
      }
    }

    val m = refTokenIds.size
    val n = acousticDecoded.size

    // Standard Levenshtein DP with deterministic tie-breaking: MATCH/SUBSTITUTE > OMIT > INSERT.
    val dp = Array(m + 1) { IntArray(n + 1) }
    val back = Array(m + 1) { ByteArray(n + 1) } // 0=diag, 1=up(omit), 2=left(insert)
    for (i in 1..m) {
      dp[i][0] = i
      back[i][0] = 1
    }
    for (j in 1..n) {
      dp[0][j] = j
      back[0][j] = 2
    }
    for (i in 1..m) {
      val refId = refTokenIds[i - 1]
      for (j in 1..n) {
        val decId = acousticDecoded[j - 1].id
        val subCost = dp[i - 1][j - 1] + if (refId == decId) 0 else 1
        val omitCost = dp[i - 1][j] + 1
        val insCost = dp[i][j - 1] + 1

        var best = subCost
        var op: Byte = 0
        if (omitCost < best) {
          best = omitCost
          op = 1
        }
        if (insCost < best) {
          best = insCost
          op = 2
        }
        dp[i][j] = best
        back[i][j] = op
      }
    }

    val reversedSteps = ArrayList<UnitEditStep>(m + n)
    var i = m
    var j = n
    var tiedStepCount = 0
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0) {
        val cur = dp[i][j]
        val refId = refTokenIds[i - 1]
        val decId = acousticDecoded[j - 1].id
        val subCost = dp[i - 1][j - 1] + if (refId == decId) 0 else 1
        val omitCost = dp[i - 1][j] + 1
        val insCost = dp[i][j - 1] + 1
        var tieCount = 0
        if (subCost == cur) tieCount += 1
        if (omitCost == cur) tieCount += 1
        if (insCost == cur) tieCount += 1
        if (tieCount > 1) tiedStepCount += 1
      }
      val op = back[i][j]
      when {
        op.toInt() == 0 && i > 0 && j > 0 -> {
          val refId = refTokenIds[i - 1]
          val dec = acousticDecoded[j - 1]
          reversedSteps.add(
            UnitEditStep(
              op = if (refId == dec.id) UnitEditOp.MATCH else UnitEditOp.SUBSTITUTE,
              sdkWordIndex = refWordIndices[i - 1],
              referenceTokenId = refId,
              decodedTokenId = dec.id,
              decodedFirstMs = dec.firstMs,
              decodedLastMs = dec.lastMs,
              decodedConfidence = dec.confidence,
            ),
          )
          i -= 1
          j -= 1
        }
        op.toInt() == 1 && i > 0 -> {
          reversedSteps.add(
            UnitEditStep(
              op = UnitEditOp.OMIT,
              sdkWordIndex = refWordIndices[i - 1],
              referenceTokenId = refTokenIds[i - 1],
              decodedTokenId = null,
              decodedFirstMs = null,
              decodedLastMs = null,
              decodedConfidence = null,
            ),
          )
          i -= 1
        }
        else -> {
          val dec = acousticDecoded[j - 1]
          val ownerWordIndex = if (i > 0) refWordIndices[i - 1] else null
          reversedSteps.add(
            UnitEditStep(
              op = UnitEditOp.INSERT,
              sdkWordIndex = ownerWordIndex,
              referenceTokenId = null,
              decodedTokenId = dec.id,
              decodedFirstMs = dec.firstMs,
              decodedLastMs = dec.lastMs,
              decodedConfidence = dec.confidence,
            ),
          )
          j -= 1
        }
      }
    }
    reversedSteps.reverse()

    var totalSubs = 0
    var totalOmits = 0
    var totalIns = 0
    var leadingInsertions = 0

    class WordAccum(val word: SnapshotReferenceWordData) {
      val refUnits = word.units.filter { it != blankToken && it != wordBarToken }.toIntArray()
      val decUnits = ArrayList<Int>()
      var subs = 0
      var omits = 0
      var ins = 0
      var firstMs: Long? = null
      var lastMs: Long? = null
      var minConf: Float? = null
    }

    val accumByIndex = LinkedHashMap<Int, WordAccum>(wordOrder.size)
    for (word in wordOrder) {
      accumByIndex.putIfAbsent(word.index, WordAccum(word))
    }

    for (step in reversedSteps) {
      when (step.op) {
        UnitEditOp.MATCH -> {}
        UnitEditOp.SUBSTITUTE -> totalSubs += 1
        UnitEditOp.OMIT -> totalOmits += 1
        UnitEditOp.INSERT -> {
          totalIns += 1
          if (step.sdkWordIndex == null) leadingInsertions += 1
        }
      }
      val wordIdx = step.sdkWordIndex ?: continue
      val accum = accumByIndex[wordIdx] ?: continue
      if (step.decodedTokenId != null) {
        accum.decUnits.add(step.decodedTokenId)
      }
      when (step.op) {
        UnitEditOp.MATCH -> {}
        UnitEditOp.SUBSTITUTE -> accum.subs += 1
        UnitEditOp.OMIT -> accum.omits += 1
        UnitEditOp.INSERT -> accum.ins += 1
      }
      val fMs = step.decodedFirstMs
      val lMs = step.decodedLastMs
      val conf = step.decodedConfidence
      if (fMs != null) accum.firstMs = minOf(accum.firstMs ?: fMs, fMs)
      if (lMs != null) accum.lastMs = maxOf(accum.lastMs ?: lMs, lMs)
      if (conf != null && conf.isFinite()) accum.minConf = minOf(accum.minConf ?: conf, conf)
    }

    val wordDiffs = accumByIndex.values.map { accum ->
      DecoderWordDiff(
        sdkWordIndex = accum.word.index,
        referenceUnits = accum.refUnits,
        decodedUnits = accum.decUnits.toIntArray(),
        substitutions = accum.subs,
        omissions = accum.omits,
        insertions = accum.ins,
        firstMs = accum.firstMs,
        lastMs = accum.lastMs,
        minConfidence = accum.minConf,
      )
    }

    val distance = dp[m][n]
    return DecoderHypothesisComparison(
      exactMatch = distance == 0,
      ambiguousAlignment = tiedStepCount > 0,
      tiedStepCount = tiedStepCount,
      editDistance = distance,
      referenceUnitCount = m,
      decodedUnitCount = n,
      substitutions = totalSubs,
      omissions = totalOmits,
      insertions = totalIns,
      filteredNonAcousticCount = filtered,
      wordDiffs = wordDiffs,
      leadingInsertions = leadingInsertions,
      editSteps = reversedSteps,
    )
  }

  fun toWireMap(
    comparison: DecoderHypothesisComparison,
    recordId: String,
    surah: Int,
    ayah: Int,
  ): Map<String, Any?> = mapOf(
    "version" to VERSION,
    "recordId" to recordId,
    "surah" to surah,
    "ayah" to ayah,
    "exactMatch" to comparison.exactMatch,
    "ambiguousAlignment" to comparison.ambiguousAlignment,
    "tiedStepCount" to comparison.tiedStepCount,
    "editDistance" to comparison.editDistance,
    "referenceUnitCount" to comparison.referenceUnitCount,
    "decodedUnitCount" to comparison.decodedUnitCount,
    "substitutions" to comparison.substitutions,
    "omissions" to comparison.omissions,
    "insertions" to comparison.insertions,
    "filteredNonAcousticCount" to comparison.filteredNonAcousticCount,
    "leadingInsertions" to comparison.leadingInsertions,
    "changedWords" to comparison.wordDiffs.filter { it.isChanged }.map { wd ->
      mapOf(
        "sdkWordIndex" to wd.sdkWordIndex,
        "referenceUnits" to wd.referenceUnits.toList(),
        "decodedUnits" to wd.decodedUnits.toList(),
        "substitutions" to wd.substitutions,
        "omissions" to wd.omissions,
        "insertions" to wd.insertions,
        "firstMs" to wd.firstMs,
        "lastMs" to wd.lastMs,
        "minConfidence" to wd.minConfidence?.toDouble(),
      )
    },
    "edits" to comparison.editSteps.filter { it.op != UnitEditOp.MATCH }.map { step ->
      mapOf(
        "op" to step.op.name,
        "sdkWordIndex" to step.sdkWordIndex,
        "referenceTokenId" to step.referenceTokenId,
        "decodedTokenId" to step.decodedTokenId,
        "decodedFirstMs" to step.decodedFirstMs,
        "decodedLastMs" to step.decodedLastMs,
        "decodedConfidence" to step.decodedConfidence?.toDouble(),
      )
    },
  )

  fun toJson(
    comparison: DecoderHypothesisComparison,
    recordId: String,
    surah: Int,
    ayah: Int,
  ): String {
    val sb = StringBuilder(256)
    sb.append('{')
    sb.append("\"version\":\"").append(VERSION).append('"')
    sb.append(",\"recordId\":\"").append(escapeJson(recordId)).append('"')
    sb.append(",\"surah\":").append(surah)
    sb.append(",\"ayah\":").append(ayah)
    sb.append(",\"exactMatch\":").append(comparison.exactMatch)
    sb.append(",\"ambiguousAlignment\":").append(comparison.ambiguousAlignment)
    sb.append(",\"tiedStepCount\":").append(comparison.tiedStepCount)
    sb.append(",\"editDistance\":").append(comparison.editDistance)
    sb.append(",\"referenceUnitCount\":").append(comparison.referenceUnitCount)
    sb.append(",\"decodedUnitCount\":").append(comparison.decodedUnitCount)
    sb.append(",\"substitutions\":").append(comparison.substitutions)
    sb.append(",\"omissions\":").append(comparison.omissions)
    sb.append(",\"insertions\":").append(comparison.insertions)
    sb.append(",\"filteredNonAcousticCount\":").append(comparison.filteredNonAcousticCount)
    sb.append(",\"leadingInsertions\":").append(comparison.leadingInsertions)

    sb.append(",\"changedWords\":[")
    val changed = comparison.wordDiffs.filter { it.isChanged }
    changed.forEachIndexed { idx, wd ->
      if (idx > 0) sb.append(',')
      sb.append('{')
      sb.append("\"sdkWordIndex\":").append(wd.sdkWordIndex)
      sb.append(",\"referenceUnits\":[").append(wd.referenceUnits.joinToString(",")).append(']')
      sb.append(",\"decodedUnits\":[").append(wd.decodedUnits.joinToString(",")).append(']')
      sb.append(",\"substitutions\":").append(wd.substitutions)
      sb.append(",\"omissions\":").append(wd.omissions)
      sb.append(",\"insertions\":").append(wd.insertions)
      sb.append(",\"firstMs\":").append(wd.firstMs?.toString() ?: "null")
      sb.append(",\"lastMs\":").append(wd.lastMs?.toString() ?: "null")
      val minConf = wd.minConfidence?.toDouble()
      sb.append(",\"minConfidence\":").append(if (minConf == null || !minConf.isFinite()) "null" else minConf.toString())
      sb.append('}')
    }
    sb.append(']')

    sb.append(",\"edits\":[")
    val edits = comparison.editSteps.filter { it.op != UnitEditOp.MATCH }
    edits.forEachIndexed { idx, step ->
      if (idx > 0) sb.append(',')
      sb.append('{')
      sb.append("\"op\":\"").append(step.op.name).append('"')
      sb.append(",\"sdkWordIndex\":").append(step.sdkWordIndex?.toString() ?: "null")
      sb.append(",\"referenceTokenId\":").append(step.referenceTokenId?.toString() ?: "null")
      sb.append(",\"decodedTokenId\":").append(step.decodedTokenId?.toString() ?: "null")
      sb.append(",\"decodedFirstMs\":").append(step.decodedFirstMs?.toString() ?: "null")
      sb.append(",\"decodedLastMs\":").append(step.decodedLastMs?.toString() ?: "null")
      val dConf = step.decodedConfidence?.toDouble()
      sb.append(",\"decodedConfidence\":").append(if (dConf == null || !dConf.isFinite()) "null" else dConf.toString())
      sb.append('}')
    }
    sb.append("]}")
    return sb.toString()
  }

  private fun escapeJson(value: String): String {
    val sb = StringBuilder(value.length)
    for (ch in value) {
      when (ch) {
        '"' -> sb.append("\\\"")
        '\\' -> sb.append("\\\\")
        '\n' -> sb.append("\\n")
        '\r' -> sb.append("\\r")
        '\t' -> sb.append("\\t")
        else -> sb.append(if (ch.code < 0x20) String.format("\\u%04x", ch.code) else ch)
      }
    }
    return sb.toString()
  }
}
