package com.tamilquran.openquranasr

import java.io.File
import java.nio.FloatBuffer
import kotlin.math.exp

internal data class LoadedVocab(
  val idToToken: List<String>,
  val blankId: Int,
  val hasExplicitBlankId: Boolean = false,
)

internal data class DecodedTokenSpan(
  val id: Int,
  val token: String,
  val startMs: Long,
  val endMs: Long,
  /** Uncalibrated frame-averaged greedy softmax score (not calibrated accuracy). */
  val rawProbability: Float,
)

internal data class CtcDecodeOutput(
  val rawText: String,
  /** Uncalibrated mean of collapsed token greedy softmax probabilities. */
  val meanRawProbability: Float,
  val tokens: List<DecodedTokenSpan>,
)

/**
 * Pure-Kotlin greedy CTC decoder + SentencePiece/Wav2Vec2 vocabulary loader.
 * Has zero Android framework dependencies so it can be unit-tested directly on JVM.
 */
internal object CtcDecoder {
  private val KNOWN_BLANK_TOKENS = setOf("<blk>", "<blank>", "[blank]", "<pad>", "<eps>")
  private val STRIPPED_SPECIAL_TOKENS = setOf(
    "<unk>",
    "[unk]",
    "<s>",
    "</s>",
    "<bos>",
    "<eos>",
    "[cls]",
    "[sep]",
    "<mask>",
    "[mask]",
  )
  private val TEXT_VOCAB_TRAILING_ID_RE = Regex("^(.*)\\s+(-?\\d+)\\r?$")

  fun loadVocab(
    file: File,
    explicitBlankId: Int? = null,
    addedTokensFile: File? = null,
  ): LoadedVocab {
    if (!file.exists() || !file.isFile) {
      throw IllegalArgumentException("Vocabulary file does not exist: ${file.absolutePath}")
    }
    val raw = file.readText(Charsets.UTF_8)
    if (raw.isBlank()) {
      throw IllegalArgumentException("Vocabulary file is empty: ${file.name}")
    }

    val isJson = file.name.endsWith(".json", ignoreCase = true)
    val resolvedAddedFile: File? = when {
      addedTokensFile != null -> {
        if (!addedTokensFile.exists() || !addedTokensFile.isFile) {
          throw IllegalArgumentException("Added tokens file does not exist: ${addedTokensFile.absolutePath}")
        }
        addedTokensFile
      }
      isJson -> file.parentFile
        ?.let { File(it, "added_tokens.json") }
        ?.takeIf { it.exists() && it.isFile }
      else -> null
    }

    val addedRaw = resolvedAddedFile
      ?.readText(Charsets.UTF_8)
      ?.takeIf { it.isNotBlank() || addedTokensFile != null }
    if (addedTokensFile != null && addedRaw.isNullOrBlank()) {
      throw IllegalArgumentException("Added tokens file is empty: ${addedTokensFile.name}")
    }

    return parseVocabString(
      raw = raw,
      isJson = isJson,
      explicitBlankId = explicitBlankId,
      addedTokensRaw = addedRaw,
    )
  }

  internal fun parseVocabString(
    raw: String,
    isJson: Boolean,
    explicitBlankId: Int? = null,
    addedTokensRaw: String? = null,
  ): LoadedVocab {
    val trimmed = raw.trim()
    val baseTokens: List<String> = if (isJson || trimmed.startsWith("[") || trimmed.startsWith("{")) {
      parseJsonVocab(trimmed)
    } else {
      parseTextVocab(raw)
    }

    if (baseTokens.isEmpty()) {
      throw IllegalArgumentException("Parsed empty vocabulary")
    }

    val mergedTokens = if (addedTokensRaw != null) {
      val addedMap = parseJsonObjectVocab(addedTokensRaw.trim(), sourceLabel = "added_tokens.json")
      mergeAddedTokens(baseTokens, addedMap)
    } else {
      baseTokens
    }

    val detectedBlank = resolveNamedOrExplicitBlank(mergedTokens, explicitBlankId)
    return LoadedVocab(
      idToToken = mergedTokens,
      blankId = detectedBlank,
      hasExplicitBlankId = explicitBlankId != null,
    )
  }

  /**
   * Resolves explicit blankId or named blank token; returns -1 when vocab metadata
   * does not explicitly name a blank token (resolved strictly against output tensor size later).
   */
  private fun resolveNamedOrExplicitBlank(tokens: List<String>, explicitBlankId: Int?): Int {
    if (explicitBlankId != null) {
      if (explicitBlankId < 0) {
        throw IllegalArgumentException("explicitBlankId must be >= 0 (got $explicitBlankId)")
      }
      return explicitBlankId
    }
    return tokens.indexOfFirst { it.lowercase() in KNOWN_BLANK_TOKENS }
  }

  /**
   * Resolves the concrete blank token index against the validated output vocab dimension.
   * Requires explicit mapping or unambiguous +1 blank convention; fails clearly otherwise.
   */
  internal fun resolveEffectiveBlankId(vocab: LoadedVocab, outputVocabSize: Int): Int {
    if (outputVocabSize <= 0) {
      throw IllegalArgumentException("Invalid outputVocabSize=$outputVocabSize")
    }
    if (vocab.blankId >= 0) {
      if (vocab.blankId >= outputVocabSize) {
        throw IllegalArgumentException(
          "Configured blankId=${vocab.blankId} is out of bounds for model outputVocabSize=$outputVocabSize",
        )
      }
      if (!vocab.hasExplicitBlankId &&
        vocab.blankId < vocab.idToToken.size &&
        outputVocabSize != vocab.idToToken.size
      ) {
        throw IllegalArgumentException(
          "Ambiguous CTC output dimension: vocabulary already defines named blank at id=${vocab.blankId} " +
            "(vocabSize=${vocab.idToToken.size}), but model outputVocabSize=$outputVocabSize has extra class(es). " +
            "Pass explicit ctcBlankId and expectedOutputDim.",
        )
      }
      return vocab.blankId
    }
    if (outputVocabSize == vocab.idToToken.size + 1) {
      return vocab.idToToken.size
    }
    throw IllegalArgumentException(
      "Cannot determine CTC blankId: vocabulary (${vocab.idToToken.size} entries) has no recognized blank symbol " +
        "(<blk>, <blank>, [blank], <pad>, <eps>) and outputVocabSize=$outputVocabSize matches vocab size. Pass explicit blankId.",
    )
  }

  private class VocabJsonReader(
    private val raw: String,
    private val sourceLabel: String,
  ) {
    private var cursor = 0

    fun skipWs() {
      while (cursor < raw.length && raw[cursor].isWhitespace()) cursor++
    }

    fun peek(): Char? {
      skipWs()
      return if (cursor < raw.length) raw[cursor] else null
    }

    fun expectNext(expected: Char) {
      skipWs()
      if (cursor >= raw.length || raw[cursor] != expected) {
        throw IllegalArgumentException("Expected '$expected' in $sourceLabel at JSON offset $cursor")
      }
      cursor++
    }

    fun readString(): String {
      skipWs()
      if (cursor >= raw.length || raw[cursor] != '"') {
        throw IllegalArgumentException("Expected '\"' in $sourceLabel at JSON offset $cursor")
      }
      cursor++
      val sb = StringBuilder()
      while (cursor < raw.length) {
        val ch = raw[cursor++]
        when (ch) {
          '"' -> return sb.toString()
          '\\' -> {
            if (cursor >= raw.length) throw IllegalArgumentException("Unterminated escape in $sourceLabel")
            when (val esc = raw[cursor++]) {
              '"', '\\', '/' -> sb.append(esc)
              'b' -> sb.append('\b')
              'f' -> sb.append('\u000C')
              'n' -> sb.append('\n')
              'r' -> sb.append('\r')
              't' -> sb.append('\t')
              'u' -> {
                if (cursor + 4 > raw.length) throw IllegalArgumentException("Invalid \\u escape in $sourceLabel")
                val hex = raw.substring(cursor, cursor + 4)
                sb.append(hex.toInt(16).toChar())
                cursor += 4
              }
              else -> throw IllegalArgumentException("Invalid escape \\$esc in $sourceLabel")
            }
          }
          else -> sb.append(ch)
        }
      }
      throw IllegalArgumentException("Unterminated JSON string in $sourceLabel")
    }

    fun readInt(): Int {
      skipWs()
      val start = cursor
      if (cursor < raw.length && raw[cursor] == '-') cursor++
      while (cursor < raw.length && raw[cursor].isDigit()) cursor++
      if (cursor == start || (cursor == start + 1 && raw[start] == '-')) {
        throw IllegalArgumentException("Expected integer in $sourceLabel at offset $cursor")
      }
      return raw.substring(start, cursor).toInt()
    }

    fun readArray(): List<String> {
      expectNext('[')
      val list = mutableListOf<String>()
      if (peek() == ']') {
        cursor++
        return emptyList()
      }
      while (cursor < raw.length) {
        list.add(readString())
        when (peek()) {
          ',' -> cursor++
          ']' -> {
            cursor++
            return list
          }
          else -> throw IllegalArgumentException("Malformed JSON array in $sourceLabel at offset $cursor")
        }
      }
      throw IllegalArgumentException("Unterminated JSON array in $sourceLabel")
    }

    fun readIdToTokenObject(): Map<Int, String> {
      expectNext('{')
      val entries = mutableListOf<Pair<String, String>>()
      var numericKeysOnly = true
      var numericValuesOnly = true
      if (peek() == '}') {
        cursor++
        return emptyMap()
      }
      while (cursor < raw.length) {
        val k = readString()
        expectNext(':')
        val vStr: String = if (peek() == '"') {
          numericValuesOnly = false
          readString()
        } else {
          readInt().toString()
        }
        if (k.toIntOrNull() == null) numericKeysOnly = false
        entries.add(k to vStr)

        when (peek()) {
          ',' -> cursor++
          '}' -> {
            cursor++
            break
          }
          else -> throw IllegalArgumentException("Malformed JSON object in $sourceLabel at offset $cursor")
        }
      }

      val idToToken = mutableMapOf<Int, String>()
      val pairs = when {
        numericValuesOnly -> entries.map { (tok, idStr) -> idStr.toInt() to tok }
        numericKeysOnly -> entries.map { (idStr, tok) -> idStr.toInt() to tok }
        else -> throw IllegalArgumentException("JSON object in $sourceLabel must map either token->id or id->token")
      }
      for ((id, tok) in pairs) {
        if (id < 0) {
          throw IllegalArgumentException("Token ID must be >= 0 in $sourceLabel (got $id for '$tok')")
        }
        val existing = idToToken[id]
        if (existing != null) {
          throw IllegalArgumentException("Duplicate token ID $id in $sourceLabel ('$existing' vs '$tok')")
        }
        idToToken[id] = tok
      }
      return idToToken
    }
  }

  private fun parseJsonVocab(raw: String): List<String> {
    val reader = VocabJsonReader(raw, sourceLabel = "vocab.json")
    return when (reader.peek()) {
      null -> throw IllegalArgumentException("Empty JSON vocabulary")
      '[' -> reader.readArray()
      '{' -> {
        val idToToken = reader.readIdToTokenObject()
        val maxId = idToToken.keys.maxOrNull() ?: -1
        if (maxId < 0) emptyList() else List(maxId + 1) { id -> idToToken[id] ?: "" }
      }
      else -> throw IllegalArgumentException("Expected JSON array or object vocabulary")
    }
  }

  private fun parseJsonObjectVocab(raw: String, sourceLabel: String): Map<Int, String> {
    if (raw.isEmpty()) return emptyMap()
    val reader = VocabJsonReader(raw, sourceLabel = sourceLabel)
    return reader.readIdToTokenObject()
  }

  private fun mergeAddedTokens(
    baseTokens: List<String>,
    addedIdToToken: Map<Int, String>,
  ): List<String> {
    if (addedIdToToken.isEmpty()) return baseTokens
    val maxAddedId = addedIdToToken.keys.maxOrNull() ?: -1
    val mergedSize = maxOf(baseTokens.size, maxAddedId + 1)
    val merged = MutableList(mergedSize) { idx ->
      if (idx < baseTokens.size) baseTokens[idx] else ""
    }
    for ((id, tok) in addedIdToToken) {
      if (id < 0) {
        throw IllegalArgumentException("Added token ID must be >= 0 (got $id for '$tok')")
      }
      val existing = merged[id]
      if (existing.isNotEmpty() && existing != tok) {
        throw IllegalArgumentException(
          "Duplicate token ID $id when merging added_tokens.json ('$existing' vs '$tok')",
        )
      }
      merged[id] = tok
    }
    return merged
  }

  private fun parseTextVocab(raw: String): List<String> {
    // Preserve literal space lines (e.g. " 4") while ignoring genuinely empty trailing lines.
    val lines = raw.split('\n').map { it.trimEnd('\r') }.filter { it.isNotEmpty() }
    if (lines.isEmpty()) return emptyList()

    val indexedPairs = mutableListOf<Pair<Int, String>>()
    var allIndexed = true

    for (line in lines) {
      val match = TEXT_VOCAB_TRAILING_ID_RE.matchEntire(line)
      if (match != null) {
        val token = match.groupValues[1]
        val id = match.groupValues[2].toIntOrNull()
        if (id != null && id >= 0) {
          indexedPairs.add(id to token)
        } else {
          allIndexed = false
          break
        }
      } else {
        allIndexed = false
        break
      }
    }

    if (!allIndexed) {
      return lines
    }
    val seen = mutableMapOf<Int, String>()
    for ((id, tok) in indexedPairs) {
      val existing = seen[id]
      if (existing != null) {
        throw IllegalArgumentException("Duplicate token ID $id in text vocabulary ('$existing' vs '$tok')")
      }
      seen[id] = tok
    }
    val maxId = seen.keys.maxOrNull() ?: -1
    return if (maxId < 0) emptyList() else List(maxId + 1) { id -> seen[id] ?: "" }
  }

  fun decodeGreedy(
    logitsOrLogProbs: FloatBuffer,
    frames: Int,
    vocabSize: Int,
    vocab: LoadedVocab,
    audioDurationMs: Long,
    timeFirst: Boolean = true,
  ): CtcDecodeOutput {
    if (frames <= 0 || vocabSize <= 0) {
      return CtcDecodeOutput(rawText = "", meanRawProbability = 0f, tokens = emptyList())
    }

    val blankId = resolveEffectiveBlankId(vocab, vocabSize)
    val msPerFrame = if (frames > 0 && audioDurationMs > 0L) {
      audioDurationMs.toDouble() / frames.toDouble()
    } else {
      80.0
    }

    val decoded = mutableListOf<DecodedTokenSpan>()
    val runProbSums = mutableListOf<Double>()
    val runFrameCounts = mutableListOf<Int>()

    var prevId = -1
    var activeRunIdx = -1

    logitsOrLogProbs.rewind()
    val flatValues = if (!timeFirst) {
      FloatArray(frames * vocabSize).also { logitsOrLogProbs.get(it) }
    } else {
      null
    }
    val row = FloatArray(vocabSize)

    for (t in 0 until frames) {
      if (timeFirst) {
        logitsOrLogProbs.get(row, 0, vocabSize)
      } else {
        val backing = flatValues!!
        for (v in 0 until vocabSize) {
          row[v] = backing[v * frames + t]
        }
      }

      var bestId = 0
      var bestScore = row[0]
      for (v in 1 until vocabSize) {
        val s = row[v]
        if (s > bestScore) {
          bestScore = s
          bestId = v
        }
      }

      val frameEndMs = ((t + 1) * msPerFrame).toLong()
      if (bestId == blankId) {
        prevId = bestId
        activeRunIdx = -1
        continue
      }

      val prob = softmaxMaxProb(row, bestScore)
      if (bestId == prevId && activeRunIdx >= 0) {
        val newSum = runProbSums[activeRunIdx] + prob.toDouble()
        val newCount = runFrameCounts[activeRunIdx] + 1
        runProbSums[activeRunIdx] = newSum
        runFrameCounts[activeRunIdx] = newCount
        decoded[activeRunIdx] = decoded[activeRunIdx].copy(
          endMs = frameEndMs,
          rawProbability = (newSum / newCount.toDouble()).toFloat(),
        )
        continue
      }

      val tokenText = vocab.idToToken.getOrNull(bestId) ?: ""
      val frameStartMs = (t * msPerFrame).toLong()
      decoded.add(
        DecodedTokenSpan(
          id = bestId,
          token = tokenText,
          startMs = frameStartMs,
          endMs = frameEndMs,
          rawProbability = prob,
        ),
      )
      runProbSums.add(prob.toDouble())
      runFrameCounts.add(1)
      activeRunIdx = decoded.size - 1
      prevId = bestId
    }

    val rawText = reconstructTranscript(decoded.map { it.token })
    val meanProb = if (decoded.isEmpty()) {
      0f
    } else {
      decoded.sumOf { it.rawProbability.toDouble() }.toFloat() / decoded.size.toFloat()
    }

    return CtcDecodeOutput(
      rawText = rawText,
      meanRawProbability = meanProb,
      tokens = decoded,
    )
  }

  private fun softmaxMaxProb(row: FloatArray, maxVal: Float): Float {
    var sumExp = 0.0
    for (v in row) {
      sumExp += exp((v - maxVal).toDouble())
    }
    return if (sumExp > 0.0) (1.0 / sumExp).toFloat().coerceIn(0f, 1f) else 0f
  }

  internal fun reconstructTranscript(tokens: List<String>): String {
    if (tokens.isEmpty()) return ""
    val usesSentencePiece = tokens.any { it.contains('\u2581') }
    val sb = StringBuilder()
    for (tok in tokens) {
      val lower = tok.lowercase()
      if (lower in KNOWN_BLANK_TOKENS || lower in STRIPPED_SPECIAL_TOKENS) continue
      val piece = when {
        tok.contains('\u2581') -> tok.replace('\u2581', ' ')
        !usesSentencePiece && tok == "|" -> " "
        !usesSentencePiece && tok.startsWith("##") -> tok.removePrefix("##")
        else -> tok
      }
      sb.append(piece)
    }
    return sb.toString().trim().replace(Regex("\\s+"), " ")
  }
}
