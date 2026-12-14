package com.tamilquran.openquranasr

import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.min
import kotlin.math.sqrt

internal enum class PreprocessorConfigSourceKind(val wireName: String) {
  EXPLICIT_FILE("explicit_file"),
  AUTO_DISCOVERED("auto_discovered"),
  NONE("none"),
}

internal enum class NormalizeAudioSourceKind(val wireName: String) {
  EXPLICIT_OVERRIDE("explicit_override"),
  EXPLICIT_CONFIG("explicit_config"),
  AUTO_DISCOVERED_CONFIG("auto_discovered_config"),
  DEFAULT_DISABLED("default_disabled"),
}

internal data class AudioPreprocessingConfig(
  val doNormalize: Boolean = false,
  val sourceKind: PreprocessorConfigSourceKind = PreprocessorConfigSourceKind.NONE,
  val resolvedConfigPath: String? = null,
  val normalizeSourceKind: NormalizeAudioSourceKind = NormalizeAudioSourceKind.DEFAULT_DISABLED,
)

/**
 * Minimal pure-Kotlin reader for Hugging Face `preprocessor_config.json`.
 * Tracks provenance and resolves explicit override > explicit config > auto-discovered config > disabled default.
 */
internal object PreprocessorConfigParser {
  fun resolveForModel(
    vocabFile: File,
    modelFile: File,
    explicitConfigFile: File? = null,
    explicitNormalizeAudio: Boolean? = null,
  ): AudioPreprocessingConfig {
    val (targetFile, configSourceKind) = when {
      explicitConfigFile != null -> {
        if (!explicitConfigFile.exists() || !explicitConfigFile.isFile) {
          throw IllegalArgumentException("Preprocessor config file does not exist: ${explicitConfigFile.absolutePath}")
        }
        explicitConfigFile to PreprocessorConfigSourceKind.EXPLICIT_FILE
      }
      else -> {
        val discovered = listOfNotNull(
          vocabFile.parentFile?.let { File(it, "preprocessor_config.json") },
          modelFile.parentFile?.let { File(it, "preprocessor_config.json") },
        ).firstOrNull { it.exists() && it.isFile }
        if (discovered != null) {
          discovered to PreprocessorConfigSourceKind.AUTO_DISCOVERED
        } else {
          null to PreprocessorConfigSourceKind.NONE
        }
      }
    }

    val metadataConfig = if (targetFile != null) {
      val raw = targetFile.readText(Charsets.UTF_8)
      if (raw.isBlank()) {
        throw IllegalArgumentException("Preprocessor config file is empty: ${targetFile.name}")
      }
      parseJson(raw).copy(
        sourceKind = configSourceKind,
        resolvedConfigPath = targetFile.absolutePath,
      )
    } else {
      AudioPreprocessingConfig(
        doNormalize = false,
        sourceKind = PreprocessorConfigSourceKind.NONE,
        resolvedConfigPath = null,
      )
    }

    val effectiveNormalize = explicitNormalizeAudio ?: metadataConfig.doNormalize
    val normalizeSourceKind = when {
      explicitNormalizeAudio != null -> NormalizeAudioSourceKind.EXPLICIT_OVERRIDE
      metadataConfig.sourceKind == PreprocessorConfigSourceKind.EXPLICIT_FILE -> NormalizeAudioSourceKind.EXPLICIT_CONFIG
      metadataConfig.sourceKind == PreprocessorConfigSourceKind.AUTO_DISCOVERED -> NormalizeAudioSourceKind.AUTO_DISCOVERED_CONFIG
      else -> NormalizeAudioSourceKind.DEFAULT_DISABLED
    }

    return metadataConfig.copy(
      doNormalize = effectiveNormalize,
      normalizeSourceKind = normalizeSourceKind,
    )
  }

  fun parseJson(raw: String): AudioPreprocessingConfig {
    var cursor = 0
    fun skipWs() {
      while (cursor < raw.length && raw[cursor].isWhitespace()) cursor++
    }

    fun readString(): String {
      skipWs()
      if (cursor >= raw.length || raw[cursor] != '"') {
        throw IllegalArgumentException("Expected '\"' in preprocessor_config.json at offset $cursor")
      }
      cursor++
      val sb = StringBuilder()
      while (cursor < raw.length) {
        val ch = raw[cursor++]
        when (ch) {
          '"' -> return sb.toString()
          '\\' -> {
            if (cursor >= raw.length) throw IllegalArgumentException("Unterminated escape in preprocessor_config.json")
            when (val esc = raw[cursor++]) {
              '"', '\\', '/' -> sb.append(esc)
              'b' -> sb.append('\b')
              'f' -> sb.append('\u000C')
              'n' -> sb.append('\n')
              'r' -> sb.append('\r')
              't' -> sb.append('\t')
              'u' -> {
                if (cursor + 4 > raw.length) throw IllegalArgumentException("Invalid \\u escape in preprocessor_config.json")
                sb.append(raw.substring(cursor, cursor + 4).toInt(16).toChar())
                cursor += 4
              }
              else -> throw IllegalArgumentException("Invalid escape \\$esc in preprocessor_config.json")
            }
          }
          else -> sb.append(ch)
        }
      }
      throw IllegalArgumentException("Unterminated string in preprocessor_config.json")
    }

    fun readValue(): Any? {
      skipWs()
      if (cursor >= raw.length) throw IllegalArgumentException("Unexpected EOF in preprocessor_config.json")
      return when (val ch = raw[cursor]) {
        '"' -> readString()
        '{' -> {
          cursor++
          skipWs()
          if (cursor < raw.length && raw[cursor] == '}') {
            cursor++
            return emptyMap<String, Any?>()
          }
          val map = mutableMapOf<String, Any?>()
          while (cursor < raw.length) {
            val k = readString()
            skipWs()
            if (cursor >= raw.length || raw[cursor] != ':') {
              throw IllegalArgumentException("Expected ':' in preprocessor_config.json at offset $cursor")
            }
            cursor++
            map[k] = readValue()
            skipWs()
            when {
              cursor < raw.length && raw[cursor] == ',' -> cursor++
              cursor < raw.length && raw[cursor] == '}' -> {
                cursor++
                return map
              }
              else -> throw IllegalArgumentException("Malformed object in preprocessor_config.json at offset $cursor")
            }
          }
          throw IllegalArgumentException("Unterminated object in preprocessor_config.json")
        }
        '[' -> {
          cursor++
          skipWs()
          if (cursor < raw.length && raw[cursor] == ']') {
            cursor++
            return emptyList<Any?>()
          }
          while (cursor < raw.length) {
            readValue()
            skipWs()
            when {
              cursor < raw.length && raw[cursor] == ',' -> cursor++
              cursor < raw.length && raw[cursor] == ']' -> {
                cursor++
                return Unit
              }
              else -> throw IllegalArgumentException("Malformed array in preprocessor_config.json at offset $cursor")
            }
          }
          throw IllegalArgumentException("Unterminated array in preprocessor_config.json")
        }
        't' -> {
          if (!raw.startsWith("true", cursor)) throw IllegalArgumentException("Invalid literal at offset $cursor")
          cursor += 4
          true
        }
        'f' -> {
          if (!raw.startsWith("false", cursor)) throw IllegalArgumentException("Invalid literal at offset $cursor")
          cursor += 5
          false
        }
        'n' -> {
          if (!raw.startsWith("null", cursor)) throw IllegalArgumentException("Invalid literal at offset $cursor")
          cursor += 4
          null
        }
        else -> {
          if (ch != '-' && !ch.isDigit()) {
            throw IllegalArgumentException("Unexpected token '$ch' in preprocessor_config.json at offset $cursor")
          }
          val start = cursor
          while (cursor < raw.length && (raw[cursor].isDigit() || raw[cursor] in setOf('-', '+', '.', 'e', 'E'))) {
            cursor++
          }
          raw.substring(start, cursor)
        }
      }
    }

    skipWs()
    if (cursor >= raw.length || raw[cursor] != '{') {
      throw IllegalArgumentException("Expected JSON object in preprocessor_config.json")
    }
    @Suppress("UNCHECKED_CAST")
    val root = readValue() as Map<String, Any?>
    val rawNormalize = root["do_normalize"]
    val doNormalize = when (rawNormalize) {
      null -> false
      is Boolean -> rawNormalize
      else -> throw IllegalArgumentException("Expected boolean 'do_normalize' in preprocessor_config.json")
    }
    return AudioPreprocessingConfig(doNormalize = doNormalize)
  }
}

internal data class PreparedWavAudio(
  val samples16kMono: FloatArray,
  val originalSampleRateHz: Int,
  val originalChannels: Int,
  val durationMs: Long,
  val peakAmplitude: Float,
  val rmsAmplitude: Float,
  val normalized: Boolean = false,
)

/**
 * Decodes uncompressed RIFF/WAVE PCM or IEEE float audio into 16 kHz mono float32 [-1, 1]
 * samples (or optional zero-mean/unit-variance standardized features) with bounded memory.
 */
internal object WavAudioReader {
  private const val TARGET_SAMPLE_RATE = 16_000
  internal const val NORMALIZATION_EPSILON = 1e-7
  internal const val MIN_SAMPLE_RATE_HZ = 8_000
  internal const val MAX_SAMPLE_RATE_HZ = 96_000
  internal const val MAX_AUDIO_DURATION_SECONDS = 60
  internal const val MAX_CHANNELS = 4
  internal const val MAX_DATA_CHUNK_BYTES = 32L * 1024L * 1024L
  internal const val MAX_SOURCE_FRAMES = 6_000_000L
  internal const val MAX_OUTPUT_SAMPLES = TARGET_SAMPLE_RATE * MAX_AUDIO_DURATION_SECONDS
  private const val READ_CHUNK_FRAMES = 4096

  fun load16kMono(
    file: File,
    normalizeZeroMeanUnitVariance: Boolean = false,
  ): PreparedWavAudio {
    if (!file.exists() || !file.isFile) {
      throw IllegalArgumentException("Audio file does not exist: ${file.absolutePath}")
    }
    val fileLen = file.length()
    if (fileLen < 44L) {
      throw IllegalArgumentException("Invalid WAV file (smaller than 44-byte RIFF/WAVE header)")
    }

    RandomAccessFile(file, "r").use { raf ->
      val header = ByteArray(12)
      raf.readFully(header)
      val riff = String(header, 0, 4, Charsets.US_ASCII)
      val wave = String(header, 8, 4, Charsets.US_ASCII)
      if (riff != "RIFF" || wave != "WAVE") {
        throw IllegalArgumentException("Unsupported audio container ($riff/$wave): expected RIFF/WAVE")
      }

      var audioFormat = -1
      var channels = 0
      var sampleRate = 0
      var bitsPerSample = 0
      var dataOffset = -1L
      var dataSize = 0L

      val chunkHeader = ByteArray(8)
      while (raf.filePointer + 8L <= fileLen) {
        raf.readFully(chunkHeader)
        val chunkId = String(chunkHeader, 0, 4, Charsets.US_ASCII)
        val chunkSize = ByteBuffer.wrap(chunkHeader, 4, 4)
          .order(ByteOrder.LITTLE_ENDIAN)
          .int
          .toLong() and 0xFFFFFFFFL

        when (chunkId) {
          "fmt " -> {
            if (chunkSize < 16L) {
              throw IllegalArgumentException("Malformed WAV fmt chunk (size=$chunkSize < 16)")
            }
            val fmtBytes = ByteArray(min(chunkSize, 40L).toInt())
            raf.readFully(fmtBytes)
            val fmtBuf = ByteBuffer.wrap(fmtBytes).order(ByteOrder.LITTLE_ENDIAN)
            audioFormat = fmtBuf.short.toInt() and 0xFFFF
            channels = fmtBuf.short.toInt() and 0xFFFF
            sampleRate = fmtBuf.int
            fmtBuf.int // byteRate
            fmtBuf.short // blockAlign
            bitsPerSample = fmtBuf.short.toInt() and 0xFFFF
            if (audioFormat == 0xFFFE && fmtBytes.size >= 26) {
              audioFormat = fmtBuf.getShort(24).toInt() and 0xFFFF
            }
            val skip = (chunkSize - fmtBytes.size) + (chunkSize and 1L)
            if (skip > 0L) {
              raf.seek(min(fileLen, raf.filePointer + skip))
            }
          }
          "data" -> {
            dataOffset = raf.filePointer
            dataSize = min(chunkSize, fileLen - dataOffset)
            break
          }
          else -> {
            val padded = chunkSize + (chunkSize and 1L)
            raf.seek(min(fileLen, raf.filePointer + padded))
          }
        }
      }

      if (audioFormat != 1 && audioFormat != 3) {
        val label = when (audioFormat) {
          6 -> "A-law (format=6)"
          7 -> "mu-law (format=7)"
          2, 17 -> "ADPCM (format=$audioFormat)"
          else -> "format=$audioFormat"
        }
        throw IllegalArgumentException(
          "Unsupported WAV encoding ($label): only uncompressed PCM (1) or IEEE float (3) is supported",
        )
      }
      if (channels !in 1..MAX_CHANNELS) {
        throw IllegalArgumentException("Unsupported WAV channel count ($channels): expected 1..$MAX_CHANNELS")
      }
      if (sampleRate !in MIN_SAMPLE_RATE_HZ..MAX_SAMPLE_RATE_HZ) {
        throw IllegalArgumentException(
          "Unsupported WAV sample rate (${sampleRate} Hz): expected $MIN_SAMPLE_RATE_HZ..$MAX_SAMPLE_RATE_HZ Hz",
        )
      }
      if (audioFormat == 1 && bitsPerSample !in listOf(16, 24, 32)) {
        throw IllegalArgumentException("Unsupported PCM bit depth ($bitsPerSample-bit): expected 16, 24, or 32-bit PCM")
      }
      if (audioFormat == 3 && bitsPerSample != 32) {
        throw IllegalArgumentException("Unsupported IEEE float bit depth ($bitsPerSample-bit): expected 32-bit float")
      }
      if (dataOffset < 0L || dataSize <= 0L) {
        throw IllegalArgumentException("WAV file contains no playable audio data chunk")
      }
      if (dataSize > MAX_DATA_CHUNK_BYTES) {
        throw IllegalArgumentException(
          "WAV PCM data (${dataSize / (1024 * 1024)} MiB) exceeds ${MAX_DATA_CHUNK_BYTES / (1024 * 1024)} MiB memory limit",
        )
      }

      val bytesPerFrame = (bitsPerSample / 8) * channels
      val totalFramesLong = dataSize / bytesPerFrame
      if (totalFramesLong <= 0L) {
        throw IllegalArgumentException("WAV audio data chunk has zero complete frames")
      }
      if (totalFramesLong > MAX_SOURCE_FRAMES) {
        throw IllegalArgumentException(
          "WAV frame count ($totalFramesLong) exceeds safe limit ($MAX_SOURCE_FRAMES)",
        )
      }

      val durationSeconds = totalFramesLong.toDouble() / sampleRate.toDouble()
      if (durationSeconds > MAX_AUDIO_DURATION_SECONDS) {
        throw IllegalArgumentException(
          "Audio duration (${durationSeconds.toInt()}s) exceeds PoC ${MAX_AUDIO_DURATION_SECONDS}s limit",
        )
      }

      val totalFrames = totalFramesLong.toInt()
      val outSamplesCount = if (sampleRate == TARGET_SAMPLE_RATE) {
        totalFrames
      } else {
        maxOf(1, (totalFramesLong.toDouble() * TARGET_SAMPLE_RATE.toDouble() / sampleRate.toDouble()).toInt())
      }
      if (outSamplesCount > MAX_OUTPUT_SAMPLES) {
        throw IllegalArgumentException(
          "Decoded output samples ($outSamplesCount) exceed $MAX_OUTPUT_SAMPLES limit",
        )
      }

      // Single final FloatArray allocation (<= 3.66 MiB) using streaming chunk decode + streaming resample.
      val mono16k = streamDecodeAndResample16k(
        raf = raf,
        dataOffset = dataOffset,
        totalFrames = totalFrames,
        channels = channels,
        sampleRate = sampleRate,
        audioFormat = audioFormat,
        bitsPerSample = bitsPerSample,
        outLen = outSamplesCount,
      )

      var peak = 0f
      var sumSq = 0.0
      for (v in mono16k) {
        val av = abs(v)
        if (av > peak) peak = av
        sumSq += v.toDouble() * v.toDouble()
      }
      val rms = if (mono16k.isEmpty()) 0f else sqrt(sumSq / mono16k.size).toFloat()
      val durationMs = ((mono16k.size.toDouble() / TARGET_SAMPLE_RATE) * 1000.0).toLong()

      if (normalizeZeroMeanUnitVariance) {
        applyZeroMeanUnitVariance(mono16k)
      }

      return PreparedWavAudio(
        samples16kMono = mono16k,
        originalSampleRateHz = sampleRate,
        originalChannels = channels,
        durationMs = durationMs,
        peakAmplitude = peak,
        rmsAmplitude = rms,
        normalized = normalizeZeroMeanUnitVariance,
      )
    }
  }

  /**
   * Hugging Face `Wav2Vec2FeatureExtractor` zero-mean/unit-variance standardization:
   * `(x - mean) / sqrt(variance + 1e-7)`. Operates in-place in Double precision.
   */
  internal fun applyZeroMeanUnitVariance(samples: FloatArray) {
    if (samples.isEmpty()) return
    var sum = 0.0
    for (v in samples) {
      sum += v.toDouble()
    }
    val mean = sum / samples.size.toDouble()
    var sqDiffSum = 0.0
    for (v in samples) {
      val diff = v.toDouble() - mean
      sqDiffSum += diff * diff
    }
    val variance = sqDiffSum / samples.size.toDouble()
    val denom = sqrt(variance + NORMALIZATION_EPSILON)
    for (i in samples.indices) {
      samples[i] = ((samples[i].toDouble() - mean) / denom).toFloat()
    }
  }

  private fun streamDecodeAndResample16k(
    raf: RandomAccessFile,
    dataOffset: Long,
    totalFrames: Int,
    channels: Int,
    sampleRate: Int,
    audioFormat: Int,
    bitsPerSample: Int,
    outLen: Int,
  ): FloatArray {
    raf.seek(dataOffset)
    val bytesPerFrame = (bitsPerSample / 8) * channels
    val rawChunk = ByteArray(READ_CHUNK_FRAMES * bytesPerFrame)
    val monoChunk = FloatArray(READ_CHUNK_FRAMES)
    val out = FloatArray(outLen)
    val invChannels = 1.0f / channels.toFloat()

    if (sampleRate == TARGET_SAMPLE_RATE) {
      var cursor = 0
      while (cursor < totalFrames) {
        val toRead = min(READ_CHUNK_FRAMES, totalFrames - cursor)
        decodeChunkInto(raf, rawChunk, toRead, channels, bytesPerFrame, audioFormat, bitsPerSample, invChannels, out, cursor)
        cursor += toRead
      }
      return out
    }

    val ratio = sampleRate.toDouble() / TARGET_SAMPLE_RATE.toDouble()
    val lastSrcIdx = totalFrames - 1
    var srcChunkStart = 0
    var outIdx = 0
    var prevLastSample = 0.0f

    while (srcChunkStart < totalFrames && outIdx < outLen) {
      val chunkCount = min(READ_CHUNK_FRAMES, totalFrames - srcChunkStart)
      decodeChunkInto(raf, rawChunk, chunkCount, channels, bytesPerFrame, audioFormat, bitsPerSample, invChannels, monoChunk, 0)
      val srcChunkEndExclusive = srcChunkStart + chunkCount

      while (outIdx < outLen) {
        val srcPos = outIdx * ratio
        val idx0 = min(lastSrcIdx, floor(srcPos).toInt())
        val idx1 = min(lastSrcIdx, ceil(srcPos).toInt())
        if (idx1 >= srcChunkEndExclusive) {
          break
        }
        val s0 = if (idx0 < srcChunkStart) prevLastSample else monoChunk[idx0 - srcChunkStart]
        val s1 = if (idx1 < srcChunkStart) prevLastSample else monoChunk[idx1 - srcChunkStart]
        val frac = (srcPos - idx0).toFloat()
        out[outIdx++] = s0 + (s1 - s0) * frac
      }

      prevLastSample = monoChunk[chunkCount - 1]
      srcChunkStart = srcChunkEndExclusive
    }
    return out
  }

  private fun decodeChunkInto(
    raf: RandomAccessFile,
    rawChunk: ByteArray,
    frames: Int,
    channels: Int,
    bytesPerFrame: Int,
    audioFormat: Int,
    bitsPerSample: Int,
    invChannels: Float,
    dest: FloatArray,
    destOffset: Int,
  ) {
    val bytesToRead = frames * bytesPerFrame
    raf.readFully(rawChunk, 0, bytesToRead)
    val buf = ByteBuffer.wrap(rawChunk, 0, bytesToRead).order(ByteOrder.LITTLE_ENDIAN)

    for (f in 0 until frames) {
      var sum = 0.0f
      for (c in 0 until channels) {
        val sample = when {
          audioFormat == 3 && bitsPerSample == 32 -> buf.float.coerceIn(-1.0f, 1.0f)
          audioFormat == 1 && bitsPerSample == 16 -> buf.short.toFloat() / 32768.0f
          audioFormat == 1 && bitsPerSample == 24 -> {
            val b0 = buf.get().toInt() and 0xFF
            val b1 = buf.get().toInt() and 0xFF
            val b2 = buf.get().toInt()
            val signed = (b2 shl 16) or (b1 shl 8) or b0
            signed.toFloat() / 8388608.0f
          }
          audioFormat == 1 && bitsPerSample == 32 -> buf.int.toFloat() / 2147483648.0f
          else -> throw IllegalArgumentException(
            "Unsupported WAV sample format: encoding=$audioFormat bits=$bitsPerSample",
          )
        }
        sum += sample
      }
      dest[destOffset + f] = sum * invChannels
    }
  }
}
