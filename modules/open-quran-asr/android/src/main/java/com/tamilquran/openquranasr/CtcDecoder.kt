package com.tamilquran.openquranasr

import java.io.File
import java.nio.FloatBuffer
import kotlin.math.exp

internal data class LoadedVocab(
  val idToToken: List<String>,
  val blankId: Int,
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
  private val STRIPPED_SPECIAL_TOKENS = setOf("<unk>", "<s>", "</s>", "<bos>", "<eos>", "[cls]", "[sep]")
  private val TEXT_VOCAB_TRAILING_ID_RE = Regex("^(.*)\\s+(-?\\d+)\\r?$")

  fun loadVocab(file: File, explicitBlankId: Int? = null): LoadedVocab {
    if (!file.exists() || !file.isFile) {
      throw IllegalArgumentException("Vocabulary file does not exist: ${file.absolutePath}")
    }
    val raw = file.readText(Charsets.UTF_8)
    if (raw.isBlank()) {
      throw IllegalArgumentException("Vocabulary file is empty: ${file.name}")
    }
    return parseVocabString(raw, isJson = file.name.endsWith(".json", ignoreCase = true), explicitBlankId = explicitBlankId)
  }

  internal fun parseVocabString(
    raw: String,
    isJson: Boolean,
    explicitBlankId: Int? = null,
  ): LoadedVocab {
    val trimmed = raw.trim()
    val tokens: List<String> = if (isJson || trimmed.startsWith("[") || trimmed.startsWith("{")) {
      parseJsonVocab(trimmed)
    } else {
      parseTextVocab(raw)
    }

    if (tokens.isEmpty()) {
      throw IllegalArgumentException("Parsed empty vocabulary")
    }

    val detectedBlank = resolveNamedOrExplicitBlank(tokens, explicitBlankId)
    return LoadedVocab(idToToken = tokens, blankId = detectedBlank)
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

  private fun parseJsonVocab(raw: String): List<String> {
    var cursor = 0
    fun skipWs() {
      while (cursor < raw.length && raw[cursor].isWhitespace()) cursor++
    }

    fun readString(): String {
      skipWs()
      if (cursor >= raw.length || raw[cursor] != '"') {
        throw IllegalArgumentException("Expected '\"' at JSON offset $cursor")
      }
      cursor++
      val sb = StringBuilder()
      while (cursor < raw.length) {
        val ch = raw[cursor++]
        when (ch) {
          '"' -> return sb.toString()
          '\\' -> {
            if (cursor >= raw.length) throw IllegalArgumentException("Unterminated escape in JSON vocab")
            when (val esc = raw[cursor++]) {
              '"', '\\', '/' -> sb.append(esc)
              'b' -> sb.append('\b')
              'f' -> sb.append('\u000C')
              'n' -> sb.append('\n')
              'r' -> sb.append('\r')
              't' -> sb.append('\t')
              'u' -> {
                if (cursor + 4 > raw.length) throw IllegalArgumentException("Invalid \\u escape in JSON vocab")
                val hex = raw.substring(cursor, cursor + 4)
                sb.append(hex.toInt(16).toChar())
                cursor += 4
              }
              else -> throw IllegalArgumentException("Invalid escape \\$esc in JSON vocab")
            }
          }
          else -> sb.append(ch)
        }
      }
      throw IllegalArgumentException("Unterminated JSON string")
    }

    fun readInt(): Int {
      skipWs()
      val start = cursor
      if (cursor < raw.length && raw[cursor] == '-') cursor++
      while (cursor < raw.length && raw[cursor].isDigit()) cursor++
      if (cursor == start) {
        throw IllegalArgumentException("Expected integer in JSON vocab at offset $cursor")
      }
      return raw.substring(start, cursor).toInt()
    }

    skipWs()
    if (cursor >= raw.length) throw IllegalArgumentException("Empty JSON vocabulary")

    return when (raw[cursor]) {
      '[' -> {
        cursor++
        val list = mutableListOf<String>()
        skipWs()
        if (cursor < raw.length && raw[cursor] == ']') return emptyList()
        while (cursor < raw.length) {
          list.add(readString())
          skipWs()
          if (cursor < raw.length && raw[cursor] == ',') {
            cursor++
            continue
          }
          if (cursor < raw.length && raw[cursor] == ']') {
            cursor++
            return list
          }
          throw IllegalArgumentException("Malformed JSON array vocab at offset $cursor")
        }
        throw IllegalArgumentException("Unterminated JSON array vocab")
      }
      '{' -> {
        cursor++
        val entries = mutableListOf<Pair<String, String>>()
        var numericKeysOnly = true
        var numericValuesOnly = true
        skipWs()
        if (cursor < raw.length && raw[cursor] == '}') return emptyList()
        while (cursor < raw.length) {
          val k = readString()
          skipWs()
          if (cursor >= raw.length || raw[cursor] != ':') {
            throw IllegalArgumentException("Expected ':' in JSON vocab at offset $cursor")
          }
          cursor++
          skipWs()
          val vStr: String
          if (cursor < raw.length && raw[cursor] == '"') {
            vStr = readString()
            numericValuesOnly = false
          } else {
            vStr = readInt().toString()
          }
          if (k.toIntOrNull() == null) numericKeysOnly = false
          entries.add(k to vStr)

          skipWs()
          if (cursor < raw.length && raw[cursor] == ',') {
            cursor++
            continue
          }
          if (cursor < raw.length && raw[cursor] == '}') {
            cursor++
            break
          }
          throw IllegalArgumentException("Malformed JSON object vocab at offset $cursor")
        }

        val idToToken = mutableMapOf<Int, String>()
        if (numericValuesOnly) {
          for ((tok, idStr) in entries) {
            idToToken[idStr.toInt()] = tok
          }
        } else if (numericKeysOnly) {
          for ((idStr, tok) in entries) {
            idToToken[idStr.toInt()] = tok
          }
        } else {
          throw IllegalArgumentException("JSON object vocabulary must map either token->id or id->token")
        }
        val maxId = idToToken.keys.maxOrNull() ?: -1
        List(maxId + 1) { id -> idToToken[id] ?: "" }
      }
      else -> throw IllegalArgumentException("Expected JSON array or object vocabulary")
    }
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
    val maxId = indexedPairs.maxOfOrNull { it.first } ?: -1
    val out = MutableList(maxId + 1) { "" }
    for ((id, tok) in indexedPairs) {
      if (id in 0..maxId) out[id] = tok
    }
    return out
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
