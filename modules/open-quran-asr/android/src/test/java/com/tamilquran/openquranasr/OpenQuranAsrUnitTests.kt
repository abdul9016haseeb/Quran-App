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

  @Test
  fun mergesAddedTokensJsonAndValidatesOnnxOutputVocabDimension() {
    val baseVocabJson = """
      {
        "<pad>": 33, "<unk>": 32, "|": 0,
        "ء": 1, "ؤ": 2, "ئ": 3, "ا": 4, "ب": 5, "ت": 6, "ث": 7, "ج": 8,
        "ح": 9, "خ": 10, "د": 11, "ذ": 12, "ر": 13, "ز": 14, "س": 15, "ش": 16,
        "ص": 17, "ض": 18, "ط": 19, "ظ": 20, "ع": 21, "غ": 22, "ف": 23, "ق": 24,
        "ك": 25, "ل": 26, "م": 27, "ن": 28, "ه": 29, "و": 30, "ي": 31
      }
    """.trimIndent()
    val addedTokensJson = """{"</s>": 35, "<s>": 34}"""

    // Without added_tokens.json, 34-entry vocab rejects [1, 8, 36] statically and at concrete output validation.
    val unmerged = CtcDecoder.parseVocabString(baseVocabJson, isJson = true)
    assertEquals(34, unmerged.idToToken.size)
    try {
      TensorContractValidator.selectCtcOutputName(
        outputs = listOf(TensorContractDescriptor("logits", ModelScalarType.FLOAT, longArrayOf(1L, 8L, 36L))),
        vocabSize = unmerged.idToToken.size,
      )
      fail("Expected unmerged 34-token vocab to reject static 36-class ONNX output")
    } catch (expected: IllegalArgumentException) {
      assertTrue(expected.message!!.contains("No valid rank-2/3 FLOAT CTC output"))
    }
    try {
      TensorContractValidator.validateConcreteCtcOutput(
        outputName = "logits",
        scalarType = ModelScalarType.FLOAT,
        concreteShape = longArrayOf(1L, 8L, 36L),
        loadedVocab = unmerged,
      )
      fail("Expected unmerged 34-token vocab to reject concrete 36-class ONNX output")
    } catch (expected: IllegalArgumentException) {
      assertTrue(expected.message!!.contains("vocabulary dimension mismatch"))
    }

    // With added_tokens.json merged, vocab expands to 36 and <pad>=33 stays blank.
    val merged = CtcDecoder.parseVocabString(baseVocabJson, isJson = true, addedTokensRaw = addedTokensJson)
    assertEquals(36, merged.idToToken.size)
    assertEquals(33, merged.blankId)
    assertEquals("<s>", merged.idToToken[34])
    assertEquals("</s>", merged.idToToken[35])

    val selectedOutput = TensorContractValidator.selectCtcOutputName(
      outputs = listOf(TensorContractDescriptor("logits", ModelScalarType.FLOAT, longArrayOf(1L, -1L, 36L))),
      vocabSize = merged.idToToken.size,
    )
    assertEquals("logits", selectedOutput)

    val validated = TensorContractValidator.validateConcreteCtcOutput(
      outputName = selectedOutput,
      scalarType = ModelScalarType.FLOAT,
      concreteShape = longArrayOf(1L, 8L, 36L),
      loadedVocab = merged,
    )
    assertEquals(36, validated.vocabSize)
    assertEquals(33, CtcDecoder.resolveEffectiveBlankId(merged, validated.vocabSize))
  }

  @Test
  fun fileVocabLoaderAutoDiscoversSiblingAddedTokensAndPreservesNoAddedTokensCompatibility() {
    val tmpDir = File.createTempFile("asr_vocab_dir_", "").apply {
      delete()
      mkdirs()
    }
    try {
      val vocabFile = File(tmpDir, "vocab.json")
      vocabFile.writeText("""{"|": 0, "ب": 1, "<unk>": 2, "<pad>": 3}""")

      // Existing model without added_tokens.json works unchanged.
      val plainVocab = CtcDecoder.loadVocab(vocabFile)
      assertEquals(4, plainVocab.idToToken.size)
      assertEquals(3, plainVocab.blankId)

      // Sibling added_tokens.json is auto-discovered and merged.
      val addedFile = File(tmpDir, "added_tokens.json")
      addedFile.writeText("""{"<s>": 4, "</s>": 5}""")
      val autoMerged = CtcDecoder.loadVocab(vocabFile)
      assertEquals(6, autoMerged.idToToken.size)
      assertEquals(3, autoMerged.blankId)
      assertEquals("<s>", autoMerged.idToToken[4])
      assertEquals("</s>", autoMerged.idToToken[5])

      // Empty {} added_tokens.json does not break loading.
      addedFile.writeText("{}")
      val emptyAddedMerged = CtcDecoder.loadVocab(vocabFile)
      assertEquals(4, emptyAddedMerged.idToToken.size)
    } finally {
      tmpDir.deleteRecursively()
    }
  }

  @Test
  fun duplicateAndConflictingTokenIdsAreRejectedCleanly() {
    // Conflict within vocab.json object
    try {
      CtcDecoder.parseVocabString("""{"a": 1, "b": 1}""", isJson = true)
      fail("Expected duplicate ID inside vocab.json to throw")
    } catch (expected: IllegalArgumentException) {
      assertTrue(expected.message!!.contains("Duplicate token ID 1"))
    }

    // Conflict when merging added_tokens.json over existing ID
    try {
      CtcDecoder.parseVocabString(
        raw = """{"|": 0, "<pad>": 33}""",
        isJson = true,
        addedTokensRaw = """{"<s>": 33, "</s>": 34}""",
      )
      fail("Expected conflicting added_tokens.json ID to throw")
    } catch (expected: IllegalArgumentException) {
      assertTrue(expected.message!!.contains("Duplicate token ID 33"))
    }

    // Conflict in indexed text vocab
    try {
      CtcDecoder.parseVocabString("<pad> 0\na 1\nb 1\n", isJson = false)
      fail("Expected duplicate ID in text vocab to throw")
    } catch (expected: IllegalArgumentException) {
      assertTrue(expected.message!!.contains("Duplicate token ID 1"))
    }

    // Identical idempotent re-declaration between vocab.json and added_tokens.json succeeds
    val idempotent = CtcDecoder.parseVocabString(
      raw = """{"|": 0, "<pad>": 33}""",
      isJson = true,
      addedTokensRaw = """{"<pad>": 33, "<s>": 34, "</s>": 35}""",
    )
    assertEquals(36, idempotent.idToToken.size)
    assertEquals(33, idempotent.blankId)
  }

  @Test
  fun ctcDecodeWithMergedVocabPreservesPad33BlankAndSuppressesSpecialTokens() {
    val vocab = CtcDecoder.parseVocabString(
      raw = """{"|": 0, "ا": 4, "ب": 5, "م": 27, "<unk>": 32, "<pad>": 33}""",
      isJson = true,
      addedTokensRaw = """{"<s>": 34, "</s>": 35}""",
    )
    val vocabSize = 36
    assertEquals(vocabSize, vocab.idToToken.size)
    assertEquals(33, CtcDecoder.resolveEffectiveBlankId(vocab, vocabSize))

    // Frames: <s>(34), ب(5), ب(5), <pad>(33), ا(4), <unk>(32), |(0), م(27), </s>(35)
    val winningIds = intArrayOf(34, 5, 5, 33, 4, 32, 0, 27, 35)
    val logits = FloatArray(winningIds.size * vocabSize) { -2f }
    for (t in winningIds.indices) {
      logits[t * vocabSize + winningIds[t]] = 6f
    }

    val decoded = CtcDecoder.decodeGreedy(
      logitsOrLogProbs = FloatBuffer.wrap(logits),
      frames = winningIds.size,
      vocabSize = vocabSize,
      vocab = vocab,
      audioDurationMs = 900L,
      timeFirst = true,
    )
    assertEquals("با م", decoded.rawText)
    assertFalse(decoded.rawText.contains("<s>"))
    assertFalse(decoded.rawText.contains("</s>"))
    assertFalse(decoded.rawText.contains("<unk>"))
    assertFalse(decoded.rawText.contains("<pad>"))
  }

  @Test
  fun normalizationRemainsDisabledByDefaultUnlessConfiguredByPreprocessorMetadata() {
    val tmpDir = File.createTempFile("asr_preproc_", "").apply {
      delete()
      mkdirs()
    }
    try {
      val modelFile = File(tmpDir, "model.onnx").apply { writeBytes(byteArrayOf(0)) }
      val vocabFile = File(tmpDir, "vocab.json").apply { writeText("""{"<pad>": 0, "ا": 1}""") }

      // Default without preprocessor_config.json -> disabled
      assertFalse(PreprocessorConfigParser.resolveForModel(vocabFile, modelFile).doNormalize)

      // Config omitting do_normalize -> disabled
      val cfgFile = File(tmpDir, "preprocessor_config.json")
      cfgFile.writeText("""{"feature_size": 1, "sampling_rate": 16000}""")
      assertFalse(PreprocessorConfigParser.resolveForModel(vocabFile, modelFile).doNormalize)

      // Config with do_normalize=false -> disabled
      cfgFile.writeText("""{"do_normalize": false, "sampling_rate": 16000}""")
      assertFalse(PreprocessorConfigParser.resolveForModel(vocabFile, modelFile).doNormalize)

      // Exact onnx-community preprocessor_config.json -> enabled
      cfgFile.writeText(
        """
        {
          "do_normalize": true,
          "feature_extractor_type": "Wav2Vec2FeatureExtractor",
          "feature_size": 1,
          "padding_side": "right",
          "padding_value": 0.0,
          "return_attention_mask": true,
          "sampling_rate": 16000
        }
        """.trimIndent(),
      )
      assertTrue(PreprocessorConfigParser.resolveForModel(vocabFile, modelFile).doNormalize)

      // Check WAV reader default vs normalized exact formula: (x - mean) / sqrt(variance + 1e-7)
      val wavFile = File(tmpDir, "asymmetric.wav")
      // Samples: [16384, 3276, 0, -3276] -> approx [0.5, 0.1, 0.0, -0.1]
      val rawShorts = shortArrayOf(16384, 3276, 0, -3276)
      wavFile.writeBytes(buildWavBytes(audioFormat = 1, channels = 1, sampleRate = 16_000, samples = rawShorts))

      val unnormalized = WavAudioReader.load16kMono(wavFile)
      assertFalse(unnormalized.normalized)
      assertEquals(0.5f, unnormalized.samples16kMono[0], 0.0005f)
      assertEquals(-0.1f, unnormalized.samples16kMono[3], 0.0005f)

      val normalized = WavAudioReader.load16kMono(wavFile, normalizeZeroMeanUnitVariance = true)
      assertTrue(normalized.normalized)
      // Verify physical peak/rms stats remain from decoded audio while tensor samples are standardized.
      assertEquals(0.5f, normalized.peakAmplitude, 0.0005f)

      val expectedMean = unnormalized.samples16kMono.map { it.toDouble() }.average()
      val expectedVar = unnormalized.samples16kMono.map {
        val d = it.toDouble() - expectedMean
        d * d
      }.average()
      val expectedDenom = kotlin.math.sqrt(expectedVar + 1e-7)
      for (i in rawShorts.indices) {
        val expected = ((unnormalized.samples16kMono[i].toDouble() - expectedMean) / expectedDenom).toFloat()
        assertEquals(expected, normalized.samples16kMono[i], 1e-5f)
      }

      // Constant / silence audio must produce finite zeros without NaN or Infinity.
      val silence = floatArrayOf(0f, 0f, 0f, 0f)
      WavAudioReader.applyZeroMeanUnitVariance(silence)
      for (v in silence) {
        assertTrue(v.isFinite())
        assertEquals(0f, v, 1e-6f)
      }

      val dcOffset = floatArrayOf(0.5f, 0.5f, 0.5f, 0.5f)
      WavAudioReader.applyZeroMeanUnitVariance(dcOffset)
      for (v in dcOffset) {
        assertTrue(v.isFinite())
        assertEquals(0f, v, 1e-6f)
      }
    } finally {
      tmpDir.deleteRecursively()
    }
  }

  @Test
  fun f1CandidateContractEnforces36ClassBlank33AndRejects37ClassExtraDim() {
    val vocabJson = """{"|": 0, "ا": 4, "ب": 5, "<unk>": 32, "<pad>": 33}"""
    val addedJson = """{"<s>": 34, "</s>": 35}"""

    val candidateVocab = CtcDecoder.parseVocabString(
      raw = vocabJson,
      isJson = true,
      explicitBlankId = 33,
      addedTokensRaw = addedJson,
    )
    assertEquals(36, candidateVocab.idToToken.size)
    assertEquals(33, candidateVocab.blankId)
    assertTrue(candidateVocab.hasExplicitBlankId)

    // 1. 36-class output with explicit blank ID 33 passes static & concrete validation.
    TensorContractValidator.validateModelConfiguration(candidateVocab, expectedOutputDim = 36)
    val selected36 = TensorContractValidator.selectCtcOutputName(
      outputs = listOf(TensorContractDescriptor("logits", ModelScalarType.FLOAT, longArrayOf(1L, -1L, 36L))),
      vocabSize = candidateVocab.idToToken.size,
      loadedVocab = candidateVocab,
      expectedOutputDim = 36,
    )
    assertEquals("logits", selected36)
    val concrete36 = TensorContractValidator.validateConcreteCtcOutput(
      outputName = selected36,
      scalarType = ModelScalarType.FLOAT,
      concreteShape = longArrayOf(1L, 5L, 36L),
      loadedVocab = candidateVocab,
      expectedOutputDim = 36,
    )
    assertEquals(36, concrete36.vocabSize)
    assertEquals(33, CtcDecoder.resolveEffectiveBlankId(candidateVocab, concrete36.vocabSize))

    // 2. 37-class output must fail BOTH static dynamic-T inspection AND concrete shape validation for candidate profile.
    try {
      TensorContractValidator.selectCtcOutputName(
        outputs = listOf(TensorContractDescriptor("logits", ModelScalarType.FLOAT, longArrayOf(1L, -1L, 37L))),
        vocabSize = candidateVocab.idToToken.size,
        loadedVocab = candidateVocab,
        expectedOutputDim = 36,
      )
      fail("Expected static [1, -1, 37] output to be rejected for expectedOutputDim=36")
    } catch (expected: IllegalArgumentException) {
      assertTrue(expected.message!!.contains("No valid rank-2/3 FLOAT CTC output"))
    }
    try {
      TensorContractValidator.validateConcreteCtcOutput(
        outputName = "logits",
        scalarType = ModelScalarType.FLOAT,
        concreteShape = longArrayOf(1L, 5L, 37L),
        loadedVocab = candidateVocab,
        expectedOutputDim = 36,
      )
      fail("Expected concrete [1, 5, 37] output to be rejected for expectedOutputDim=36")
    } catch (expected: IllegalArgumentException) {
      assertTrue(expected.message!!.contains("mismatch"))
    }

    // Even in generic mode (expectedOutputDim=null), a 36-token vocab with <pad>=33 must NOT silently accept class 37.
    val namedPadVocab = CtcDecoder.parseVocabString(raw = vocabJson, isJson = true, addedTokensRaw = addedJson)
    try {
      TensorContractValidator.validateConcreteCtcOutput(
        outputName = "logits",
        scalarType = ModelScalarType.FLOAT,
        concreteShape = longArrayOf(1L, 5L, 37L),
        loadedVocab = namedPadVocab,
      )
      fail("Expected named <pad> vocab without explicit blank 36 to reject extra 37th class")
    } catch (expected: IllegalArgumentException) {
      assertTrue(expected.message!!.contains("mismatch"))
    }

    // 3. Explicit blank ID 36 works ONLY when 37-class contract permits it, and never falls back to <pad>=33.
    val appendedBlankVocab = CtcDecoder.parseVocabString(
      raw = vocabJson,
      isJson = true,
      explicitBlankId = 36,
      addedTokensRaw = addedJson,
    )
    assertEquals(36, appendedBlankVocab.blankId)
    try {
      TensorContractValidator.validateModelConfiguration(appendedBlankVocab, expectedOutputDim = 36)
      fail("Expected blankId=36 to fail against 36-class contract")
    } catch (expected: IllegalArgumentException) {
      assertTrue(expected.message!!.contains("out of bounds"))
    }
    try {
      TensorContractValidator.validateConcreteCtcOutput(
        outputName = "logits",
        scalarType = ModelScalarType.FLOAT,
        concreteShape = longArrayOf(1L, 4L, 36L),
        loadedVocab = appendedBlankVocab,
      )
      fail("Expected blankId=36 to fail on [1, 4, 36] concrete shape")
    } catch (expected: IllegalArgumentException) {
      assertTrue(expected.message!!.contains("mismatch"))
    }

    TensorContractValidator.validateModelConfiguration(appendedBlankVocab, expectedOutputDim = 37)
    val concrete37 = TensorContractValidator.validateConcreteCtcOutput(
      outputName = "logits",
      scalarType = ModelScalarType.FLOAT,
      concreteShape = longArrayOf(1L, 4L, 37L),
      loadedVocab = appendedBlankVocab,
      expectedOutputDim = 37,
    )
    assertEquals(37, concrete37.vocabSize)
    assertEquals(36, CtcDecoder.resolveEffectiveBlankId(appendedBlankVocab, 37))

    // Decode with explicit blank=36: frames [36(blank), 5(ب), 36(blank), 4(ا)] -> "با" (proves blank 36 is actually used).
    val logits37 = FloatArray(4 * 37) { -2f }
    val winners37 = intArrayOf(36, 5, 36, 4)
    for (t in winners37.indices) logits37[t * 37 + winners37[t]] = 6f
    val decoded37 = CtcDecoder.decodeGreedy(
      logitsOrLogProbs = FloatBuffer.wrap(logits37),
      frames = 4,
      vocabSize = 37,
      vocab = appendedBlankVocab,
      audioDurationMs = 400L,
      timeFirst = true,
    )
    assertEquals("با", decoded37.rawText)

    // 4. Out-of-bounds and contradictory expectedOutputDim fail clearly.
    try {
      TensorContractValidator.validateModelConfiguration(candidateVocab, expectedOutputDim = 35)
      fail("Expected expectedOutputDim < vocabSize rejection")
    } catch (expected: IllegalArgumentException) {
      assertTrue(expected.message!!.contains("Contradictory CTC model configuration"))
    }
    try {
      CtcDecoder.parseVocabString(raw = vocabJson, isJson = true, explicitBlankId = -1)
      fail("Expected negative blankId rejection")
    } catch (expected: IllegalArgumentException) {
      assertTrue(expected.message!!.contains("explicitBlankId must be >= 0"))
    }

    // 5. Sparse vocabulary IDs + transposed [1, V, T] output layout map accurately.
    val sparseVocab = CtcDecoder.parseVocabString(raw = """{"<pad>": 0, "ق": 2, "ل": 5}""", isJson = true)
    assertEquals(6, sparseVocab.idToToken.size)
    val transposedConcrete = TensorContractValidator.validateConcreteCtcOutput(
      outputName = "logits",
      scalarType = ModelScalarType.FLOAT,
      concreteShape = longArrayOf(1L, 6L, 2L),
      loadedVocab = sparseVocab,
      expectedOutputDim = 6,
    )
    assertFalse(transposedConcrete.timeFirst)
    val channelFirst6x2 = FloatArray(6 * 2) { -2f }
    // Frame 0: id=2 ('ق'), Frame 1: id=5 ('ل') in [V=6, T=2] layout
    channelFirst6x2[2 * 2 + 0] = 6f
    channelFirst6x2[5 * 2 + 1] = 6f
    val sparseOut = CtcDecoder.decodeGreedy(
      logitsOrLogProbs = FloatBuffer.wrap(channelFirst6x2),
      frames = transposedConcrete.frames,
      vocabSize = transposedConcrete.vocabSize,
      vocab = sparseVocab,
      audioDurationMs = 200L,
      timeFirst = transposedConcrete.timeFirst,
    )
    assertEquals("قل", sparseOut.rawText)
  }

  @Test
  fun f3AndF4PreprocessorPrecedenceAndConfigProvenanceAreExplicitAndPredictable() {
    val tmpDir = File.createTempFile("asr_f3f4_", "").apply {
      delete()
      mkdirs()
    }
    try {
      val modelFile = File(tmpDir, "model.onnx").apply { writeBytes(byteArrayOf(0)) }
      val vocabFile = File(tmpDir, "vocab.json").apply { writeText("""{"<pad>": 0, "ا": 1}""") }
      val autoCfg = File(tmpDir, "preprocessor_config.json")
      val explicitCfg = File(tmpDir, "custom_preprocessor.json")

      // Matrix Row 4: Missing config + absent explicit -> false / NONE / DEFAULT_DISABLED
      val rMissingAbsent = PreprocessorConfigParser.resolveForModel(vocabFile, modelFile)
      assertFalse(rMissingAbsent.doNormalize)
      assertEquals(PreprocessorConfigSourceKind.NONE, rMissingAbsent.sourceKind)
      assertEquals(NormalizeAudioSourceKind.DEFAULT_DISABLED, rMissingAbsent.normalizeSourceKind)
      assertEquals(null, rMissingAbsent.resolvedConfigPath)

      // Missing config + explicit true -> true / NONE / EXPLICIT_OVERRIDE
      val rMissingTrue = PreprocessorConfigParser.resolveForModel(vocabFile, modelFile, explicitNormalizeAudio = true)
      assertTrue(rMissingTrue.doNormalize)
      assertEquals(PreprocessorConfigSourceKind.NONE, rMissingTrue.sourceKind)
      assertEquals(NormalizeAudioSourceKind.EXPLICIT_OVERRIDE, rMissingTrue.normalizeSourceKind)

      // Matrix Row 1: do_normalize=false + explicit true -> true / EXPLICIT_OVERRIDE (auto config provenance preserved)
      autoCfg.writeText("""{"do_normalize": false, "sampling_rate": 16000}""")
      val rFalseTrue = PreprocessorConfigParser.resolveForModel(vocabFile, modelFile, explicitNormalizeAudio = true)
      assertTrue(rFalseTrue.doNormalize)
      assertEquals(PreprocessorConfigSourceKind.AUTO_DISCOVERED, rFalseTrue.sourceKind)
      assertEquals(autoCfg.absolutePath, rFalseTrue.resolvedConfigPath)
      assertEquals(NormalizeAudioSourceKind.EXPLICIT_OVERRIDE, rFalseTrue.normalizeSourceKind)

      // Matrix Row 3: do_normalize=true + absent explicit -> true / AUTO_DISCOVERED_CONFIG
      autoCfg.writeText("""{"do_normalize": true, "sampling_rate": 16000}""")
      val rTrueAbsent = PreprocessorConfigParser.resolveForModel(vocabFile, modelFile)
      assertTrue(rTrueAbsent.doNormalize)
      assertEquals(PreprocessorConfigSourceKind.AUTO_DISCOVERED, rTrueAbsent.sourceKind)
      assertEquals(autoCfg.absolutePath, rTrueAbsent.resolvedConfigPath)
      assertEquals(NormalizeAudioSourceKind.AUTO_DISCOVERED_CONFIG, rTrueAbsent.normalizeSourceKind)

      // Matrix Row 2: do_normalize=true + explicit false -> false / EXPLICIT_OVERRIDE (auto discovery never overrides explicit option)
      val rTrueFalse = PreprocessorConfigParser.resolveForModel(vocabFile, modelFile, explicitNormalizeAudio = false)
      assertFalse(rTrueFalse.doNormalize)
      assertEquals(PreprocessorConfigSourceKind.AUTO_DISCOVERED, rTrueFalse.sourceKind)
      assertEquals(NormalizeAudioSourceKind.EXPLICIT_OVERRIDE, rTrueFalse.normalizeSourceKind)

      // Explicit config path wins over stale shared auto-discovered preprocessor_config.json and reports EXPLICIT_FILE.
      explicitCfg.writeText("""{"do_normalize": false}""")
      val rExplicitCfg = PreprocessorConfigParser.resolveForModel(
        vocabFile = vocabFile,
        modelFile = modelFile,
        explicitConfigFile = explicitCfg,
      )
      assertFalse(rExplicitCfg.doNormalize)
      assertEquals(PreprocessorConfigSourceKind.EXPLICIT_FILE, rExplicitCfg.sourceKind)
      assertEquals(explicitCfg.absolutePath, rExplicitCfg.resolvedConfigPath)
      assertEquals(NormalizeAudioSourceKind.EXPLICIT_CONFIG, rExplicitCfg.normalizeSourceKind)

      // Empty JSON object `{}` is handled predictably (defaults to false with provenance).
      explicitCfg.writeText("{}")
      val rEmptyObj = PreprocessorConfigParser.resolveForModel(
        vocabFile = vocabFile,
        modelFile = modelFile,
        explicitConfigFile = explicitCfg,
      )
      assertFalse(rEmptyObj.doNormalize)
      assertEquals(PreprocessorConfigSourceKind.EXPLICIT_FILE, rEmptyObj.sourceKind)

      // Empty 0-byte file throws clear error.
      explicitCfg.writeText("")
      try {
        PreprocessorConfigParser.resolveForModel(vocabFile, modelFile, explicitConfigFile = explicitCfg)
        fail("Expected empty config file error")
      } catch (expected: IllegalArgumentException) {
        assertTrue(expected.message!!.contains("empty"))
      }

      // Malformed config JSON produces clear error.
      explicitCfg.writeText("""{"do_normalize": "yes"}""")
      try {
        PreprocessorConfigParser.resolveForModel(vocabFile, modelFile, explicitConfigFile = explicitCfg)
        fail("Expected malformed config type error")
      } catch (expected: IllegalArgumentException) {
        assertTrue(expected.message!!.contains("do_normalize"))
      }

      // Missing explicit config path fails clearly.
      val missingExplicit = File(tmpDir, "does_not_exist.json")
      try {
        PreprocessorConfigParser.resolveForModel(vocabFile, modelFile, explicitConfigFile = missingExplicit)
        fail("Expected missing explicit config path error")
      } catch (expected: IllegalArgumentException) {
        assertTrue(expected.message!!.contains("does not exist"))
      }
    } finally {
      tmpDir.deleteRecursively()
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
