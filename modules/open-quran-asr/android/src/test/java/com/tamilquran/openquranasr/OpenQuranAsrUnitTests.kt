package com.tamilquran.openquranasr

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

class OpenQuranAsrUnitTests {

  @Test
  fun textVocabPreservesLiteralSpaceTokenAndDetectsNamedBlank() {
    val raw = "<pad> 0\n  1\na 2\nb 3\n"
    val vocab = CtcDecoder.parseVocabString(raw, isJson = false)
    assertEquals(0, vocab.blankId)
    assertEquals(" ", vocab.idToToken[1])
    assertEquals("a", vocab.idToToken[2])
    assertEquals("b", vocab.idToToken[3])
    assertEquals(4, vocab.idToToken.size)
  }

  @Test
  fun wav2VecSpecialAndBoundaryTokensDecodeCleanly() {
    val tokens = listOf("<s>", "ب", "|", "ا", "</s>", "<unk>")
    assertEquals("ب ا", CtcDecoder.reconstructTranscript(tokens))
  }

  @Test
  fun sentencePieceJsonVocabDecodesArabicWordsCleanly() {
    val json = "{\"\\u2581\\u0628\\u0633\\u0645\": 0, \"\\u2581\\u0627\\u0644\\u0644\\u0647\": 1}"
    val vocab = CtcDecoder.parseVocabString(json, isJson = true)
    assertEquals(-1, vocab.blankId)
    assertEquals(2, vocab.idToToken.size)
    // With NeMo +1 trailing blank (outputVocabSize = 3), blank resolves to index 2.
    assertEquals(2, CtcDecoder.resolveEffectiveBlankId(vocab, outputVocabSize = 3))
    assertEquals("بسم الله", CtcDecoder.reconstructTranscript(vocab.idToToken))
  }

  @Test
  fun rejectsMissingBlankMappingWhenVocabMatchesOutputSize() {
    val vocab = CtcDecoder.parseVocabString("[\"ب\", \"ا\"]", isJson = true)
    try {
      CtcDecoder.resolveEffectiveBlankId(vocab, outputVocabSize = 2)
      fail("Expected missing blank rejection")
    } catch (expected: IllegalArgumentException) {
      assertTrue(expected.message!!.contains("Cannot determine CTC blankId"))
    }
  }

  @Test
  fun collapsedRepeatedTokensAverageFrameProbabilitiesAcrossRun() {
    val vocab = CtcDecoder.parseVocabString("[\"<blk>\", \"ب\", \"ا\"]", isJson = true)
    // 3 frames x 3 classes:
    // t=0: token 1 wins with probs (~0.88) -> logits [0, 3, 0]
    // t=1: token 1 wins again with lower probs (~0.58) -> logits [0, 1, 0]
    // t=2: blank 0 wins -> logits [5, 0, 0]
    val logits = floatArrayOf(
      0f, 3f, 0f,
      0f, 1f, 0f,
      5f, 0f, 0f,
    )
    val res = CtcDecoder.decodeGreedy(
      logitsOrLogProbs = FloatBuffer.wrap(logits),
      frames = 3,
      vocabSize = 3,
      vocab = vocab,
      audioDurationMs = 300L,
      timeFirst = true,
    )
    assertEquals("ب", res.rawText)
    assertEquals(1, res.tokens.size)
    val tok = res.tokens.first()
    assertEquals(0L, tok.startMs)
    assertEquals(200L, tok.endMs)
    // Frame 0 softmax max ~0.909, Frame 1 ~0.576 -> average ~0.742 (strictly < 0.90 and > 0.60)
    assertTrue("Expected averaged run prob, got ${tok.rawProbability}", tok.rawProbability in 0.70f..0.78f)
  }

  @Test
  fun supportsChannelFirstTransposedOutputLayout() {
    val vocab = CtcDecoder.parseVocabString("[\"<blk>\", \"ق\", \"ل\"]", isJson = true)
    // Shape [1, V=3, T=2] -> [blk_t0, blk_t1, tok1_t0, tok1_t1, tok2_t0, tok2_t1]
    val channelFirst = floatArrayOf(
      0f, 0f,
      5f, 0f,
      0f, 5f,
    )
    val validated = TensorContractValidator.validateConcreteCtcOutput(
      outputName = "logits",
      scalarType = ModelScalarType.FLOAT,
      concreteShape = longArrayOf(1L, 3L, 2L),
      loadedVocab = vocab,
    )
    assertFalse(validated.timeFirst)
    assertEquals(2, validated.frames)
    assertEquals(3, validated.vocabSize)

    val out = CtcDecoder.decodeGreedy(
      logitsOrLogProbs = FloatBuffer.wrap(channelFirst),
      frames = validated.frames,
      vocabSize = validated.vocabSize,
      vocab = vocab,
      audioDurationMs = 200L,
      timeFirst = validated.timeFirst,
    )
    assertEquals("قل", out.rawText)
  }

  @Test
  fun tensorContractRejectsInvalidInputsAndSelectsValidCtcOutput() {
    // Reject extra unsupported encoder-decoder input
    try {
      TensorContractValidator.validateInputs(
        listOf(
          TensorContractDescriptor("audio_signal", ModelScalarType.FLOAT, longArrayOf(1L, -1L)),
          TensorContractDescriptor("length", ModelScalarType.INT64, longArrayOf(1L)),
          TensorContractDescriptor("decoder_ids", ModelScalarType.INT64, longArrayOf(1L, -1L)),
        ),
      )
      fail("Expected extra input rejection")
    } catch (expected: IllegalArgumentException) {
      assertTrue(expected.message!!.contains("extra required inputs"))
    }

    // Select CTC output over encoded_len
    val selected = TensorContractValidator.selectCtcOutputName(
      outputs = listOf(
        TensorContractDescriptor("encoded_len", ModelScalarType.INT64, longArrayOf(1L)),
        TensorContractDescriptor("logprobs", ModelScalarType.FLOAT, longArrayOf(1L, -1L, 1025L)),
      ),
      vocabSize = 1024,
    )
    assertEquals("logprobs", selected)

    // Reject vocab dimension mismatch
    val vocab = CtcDecoder.parseVocabString("[\"<blk>\", \"ا\"]", isJson = true)
    try {
      TensorContractValidator.validateConcreteCtcOutput(
        outputName = "logprobs",
        scalarType = ModelScalarType.FLOAT,
        concreteShape = longArrayOf(1L, 10L, 99L),
        loadedVocab = vocab,
      )
      fail("Expected vocab mismatch rejection")
    } catch (expected: IllegalArgumentException) {
      assertTrue(expected.message!!.contains("mismatch"))
    }
  }

  @Test
  fun wavReaderStreamsValidPcmAndRejectsCompressedFormats() {
    val validFile = File.createTempFile("valid_16k_", ".wav")
    val invalidFile = File.createTempFile("alaw_", ".wav")
    try {
      validFile.writeBytes(buildWavBytes(audioFormat = 1, channels = 1, sampleRate = 16_000, samples = shortArrayOf(16384, -16384)))
      val parsed = WavAudioReader.load16kMono(validFile)
      assertEquals(16_000, parsed.originalSampleRateHz)
      assertEquals(1, parsed.originalChannels)
      assertEquals(2, parsed.samples16kMono.size)
      assertEquals(0.5f, parsed.peakAmplitude, 0.001f)

      invalidFile.writeBytes(buildWavBytes(audioFormat = 6, channels = 1, sampleRate = 16_000, samples = shortArrayOf(0, 0)))
      try {
        WavAudioReader.load16kMono(invalidFile)
        fail("Expected compressed WAV rejection")
      } catch (expected: IllegalArgumentException) {
        assertTrue(expected.message!!.contains("A-law"))
      }
    } finally {
      validFile.delete()
      invalidFile.delete()
    }
  }

  @Test
  fun lifecycleControllerSupportsLockFreePollingTerminationAndDeferredClose() {
    val terminated = AtomicBoolean(false)
    val closeCount = AtomicInteger(0)
    val runEntered = CountDownLatch(1)
    val allowRunExit = CountDownLatch(1)

    val controller = SessionLifecycleController<String, LoadedVocab, AtomicBoolean>(
      terminateRunOptions = { opts ->
        opts.set(true)
        terminated.set(true)
      },
      closeRunOptions = {},
      closeSession = { _ -> closeCount.incrementAndGet() },
    )

    val vocab = CtcDecoder.parseVocabString("[\"<blk>\", \"ا\"]", isJson = true)
    controller.replaceSession(
      newSession = "mock-session",
      newVocab = vocab,
      validatedInputs = ValidatedModelInputs("audio_signal", null, null),
      outputName = "logprobs",
      metadata = AsrLifecycleSnapshot(loaded = true, modelPath = "m.onnx", vocabPath = "v.json"),
    )

    val worker = Thread {
      val lease = controller.acquireInferenceLease { AtomicBoolean(false) }
      runEntered.countDown()
      allowRunExit.await(2, TimeUnit.SECONDS)
      controller.releaseInferenceLease(lease)
    }
    worker.start()
    assertTrue(runEntered.await(2, TimeUnit.SECONDS))

    // Status snapshot stays immediately readable while worker is blocked inside active inference.
    assertTrue(controller.snapshot.isInferring)

    // Unload/OnDestroy during active inference must terminate RunOptions without closing session prematurely.
    controller.unloadOrDestroy()
    assertTrue(terminated.get())
    assertEquals("Session must NOT close while inference lease is still active", 0, closeCount.get())

    allowRunExit.countDown()
    worker.join(2_000)

    assertEquals("Session must close once active inference exits", 1, closeCount.get())
    assertFalse(controller.snapshot.loaded)
    assertFalse(controller.snapshot.isInferring)
    assertFalse(controller.snapshot.closePending)
  }

  @Test
  fun h1RejectedReplacementClosesNewSessionWithoutClosingInstalledSession() {
    val closedSessions = mutableListOf<String>()
    val controller = SessionLifecycleController<String, LoadedVocab, AtomicBoolean>(
      terminateRunOptions = { it.set(true) },
      closeRunOptions = {},
      closeSession = { s -> closedSessions.add(s) },
    )
    val vocab = CtcDecoder.parseVocabString("[\"<blk>\", \"ا\"]", isJson = true)

    controller.replaceSession(
      newSession = "installed-session-1",
      newVocab = vocab,
      validatedInputs = ValidatedModelInputs("audio_signal", null, null),
      outputName = "logprobs",
      metadata = AsrLifecycleSnapshot(loaded = true, modelPath = "m1.onnx", vocabPath = "v.json"),
    )
    assertTrue(closedSessions.isEmpty())

    val lease = controller.acquireInferenceLease { AtomicBoolean(false) }
    try {
      controller.replaceSession(
        newSession = "rejected-session-2",
        newVocab = vocab,
        validatedInputs = ValidatedModelInputs("audio_signal", null, null),
        outputName = "logprobs",
        metadata = AsrLifecycleSnapshot(loaded = true, modelPath = "m2.onnx", vocabPath = "v.json"),
      )
      fail("Expected replacement rejection while inference is active")
    } catch (expected: IllegalStateException) {
      assertEquals(listOf("rejected-session-2"), closedSessions)
    } finally {
      controller.releaseInferenceLease(lease)
    }

    assertFalse("installed-session-1 must remain unclosed", closedSessions.contains("installed-session-1"))
    controller.replaceSession(
      newSession = "installed-session-3",
      newVocab = vocab,
      validatedInputs = ValidatedModelInputs("audio_signal", null, null),
      outputName = "logprobs",
      metadata = AsrLifecycleSnapshot(loaded = true, modelPath = "m3.onnx", vocabPath = "v.json"),
    )
    assertEquals(listOf("rejected-session-2", "installed-session-1"), closedSessions)
  }

  @Test
  fun m4UnloadDuringInferencePreservesIsInferringClosePendingAndBlocksReloadUntilDone() {
    val closedSessions = mutableListOf<String>()
    val controller = SessionLifecycleController<String, LoadedVocab, AtomicBoolean>(
      terminateRunOptions = { it.set(true) },
      closeRunOptions = {},
      closeSession = { s -> closedSessions.add(s) },
    )
    val vocab = CtcDecoder.parseVocabString("[\"<blk>\", \"ا\"]", isJson = true)
    controller.replaceSession(
      newSession = "active-session",
      newVocab = vocab,
      validatedInputs = ValidatedModelInputs("audio_signal", null, null),
      outputName = "logprobs",
      metadata = AsrLifecycleSnapshot(loaded = true, modelPath = "m.onnx", vocabPath = "v.json"),
    )

    val lease = controller.acquireInferenceLease { AtomicBoolean(false) }
    val unloadSnap = controller.unloadOrDestroy()

    assertFalse(unloadSnap.loaded)
    assertTrue("isInferring must remain true until active lease releases", unloadSnap.isInferring)
    assertTrue("closePending must remain true until active lease releases", unloadSnap.closePending)
    assertTrue(unloadSnap.cancelRequested)
    assertTrue(closedSessions.isEmpty())

    try {
      controller.assertCanLoadModel()
      fail("Expected assertCanLoadModel to reject while closePending is true")
    } catch (expected: IllegalStateException) {
      assertTrue(expected.message!!.contains("pending"))
    }

    try {
      controller.replaceSession(
        newSession = "premature-reload",
        newVocab = vocab,
        validatedInputs = ValidatedModelInputs("audio_signal", null, null),
        outputName = "logprobs",
        metadata = AsrLifecycleSnapshot(loaded = true, modelPath = "m2.onnx", vocabPath = "v.json"),
      )
      fail("Expected replaceSession to reject while closePending is true")
    } catch (expected: IllegalStateException) {
      assertEquals(listOf("premature-reload"), closedSessions)
    }

    controller.releaseInferenceLease(lease)
    assertEquals(listOf("premature-reload", "active-session"), closedSessions)
    assertFalse(controller.snapshot.isInferring)
    assertFalse(controller.snapshot.closePending)
    assertFalse(controller.snapshot.loaded)

    controller.assertCanLoadModel()
  }

  @Test
  fun m1CancellationSemanticsCoverBeforeDuringAfterInference() {
    val terminatedFlags = mutableListOf<AtomicBoolean>()
    val controller = SessionLifecycleController<String, LoadedVocab, AtomicBoolean>(
      terminateRunOptions = { opts -> opts.set(true) },
      closeRunOptions = {},
      closeSession = {},
    )
    val vocab = CtcDecoder.parseVocabString("[\"<blk>\", \"ا\"]", isJson = true)
    controller.replaceSession(
      newSession = "session",
      newVocab = vocab,
      validatedInputs = ValidatedModelInputs("audio_signal", null, null),
      outputName = "logprobs",
      metadata = AsrLifecycleSnapshot(loaded = true, modelPath = "m.onnx", vocabPath = "v.json"),
    )

    // Before inference: no active run -> returns false
    assertFalse(controller.cancelActiveInference())

    // Cancelled immediately after lease acquisition (before native run / immediately after native run)
    val lease = controller.acquireInferenceLease {
      AtomicBoolean(false).also { terminatedFlags.add(it) }
    }
    assertTrue(controller.cancelActiveInference())
    assertTrue(terminatedFlags.last().get())
    assertTrue("Authoritative lease flag must prevent result delivery", controller.isLeaseCancelled(lease))
    controller.releaseInferenceLease(lease)

    // After lease finishes: cancel returns false again, and a fresh lease starts uncancelled
    assertFalse(controller.cancelActiveInference())
    val freshLease = controller.acquireInferenceLease { AtomicBoolean(false) }
    assertFalse(controller.isLeaseCancelled(freshLease))
    controller.releaseInferenceLease(freshLease)
  }

  @Test
  fun m3WavReaderEnforcesBoundsAndMultiChunkStereoResampling() {
    val highRate = File.createTempFile("rate_192k_", ".wav")
    val highCh = File.createTempFile("ch_6_", ".wav")
    val stereo48k = File.createTempFile("stereo_48k_", ".wav")
    try {
      highRate.writeBytes(buildWavBytes(audioFormat = 1, channels = 1, sampleRate = 192_000, samples = shortArrayOf(100, 200)))
      try {
        WavAudioReader.load16kMono(highRate)
        fail("Expected sample rate > 96 kHz rejection")
      } catch (expected: IllegalArgumentException) {
        assertTrue(expected.message!!.contains("sample rate"))
      }

      highCh.writeBytes(buildWavBytes(audioFormat = 1, channels = 6, sampleRate = 16_000, samples = shortArrayOf(1, 2, 3, 4, 5, 6)))
      try {
        WavAudioReader.load16kMono(highCh)
        fail("Expected > 4 channel rejection")
      } catch (expected: IllegalArgumentException) {
        assertTrue(expected.message!!.contains("channel count"))
      }

      // 12,000 stereo frames at 48 kHz spans 3 streaming read chunks (4096 frames) -> 4,000 mono 16 kHz frames
      val totalFrames = 12_000
      val stereoSamples = ShortArray(totalFrames * 2) { idx ->
        if (idx % 2 == 0) 16384 else 0 // L=0.5, R=0.0 -> mono=0.25
      }
      stereo48k.writeBytes(buildWavBytes(audioFormat = 1, channels = 2, sampleRate = 48_000, samples = stereoSamples))
      val resampled = WavAudioReader.load16kMono(stereo48k)
      assertEquals(48_000, resampled.originalSampleRateHz)
      assertEquals(2, resampled.originalChannels)
      assertEquals(4_000, resampled.samples16kMono.size)
      assertEquals(0.25f, resampled.peakAmplitude, 0.002f)
      assertEquals(250L, resampled.durationMs)
    } finally {
      highRate.delete()
      highCh.delete()
      stereo48k.delete()
    }
  }

  private fun buildWavBytes(
    audioFormat: Int,
    channels: Int,
    sampleRate: Int,
    samples: ShortArray,
  ): ByteArray {
    val dataSize = samples.size * 2
    val buf = ByteBuffer.allocate(44 + dataSize).order(ByteOrder.LITTLE_ENDIAN)
    buf.put("RIFF".toByteArray(Charsets.US_ASCII))
    buf.putInt(36 + dataSize)
    buf.put("WAVE".toByteArray(Charsets.US_ASCII))
    buf.put("fmt ".toByteArray(Charsets.US_ASCII))
    buf.putInt(16)
    buf.putShort(audioFormat.toShort())
    buf.putShort(channels.toShort())
    buf.putInt(sampleRate)
    buf.putInt(sampleRate * channels * 2)
    buf.putShort((channels * 2).toShort())
    buf.putShort(16)
    buf.put("data".toByteArray(Charsets.US_ASCII))
    buf.putInt(dataSize)
    for (s in samples) buf.putShort(s)
    return buf.array()
  }
}
