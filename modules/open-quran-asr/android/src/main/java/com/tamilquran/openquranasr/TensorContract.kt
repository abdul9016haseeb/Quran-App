package com.tamilquran.openquranasr

internal enum class ModelScalarType {
  FLOAT,
  INT64,
  OTHER,
}

internal data class TensorContractDescriptor(
  val name: String,
  val scalarType: ModelScalarType,
  val shape: LongArray,
)

internal enum class SecondaryInputKind {
  AUDIO_LENGTH_1D,
  ATTENTION_MASK_2D,
}

internal data class ValidatedModelInputs(
  val audioInputName: String,
  val secondaryInputName: String?,
  val secondaryInputKind: SecondaryInputKind?,
)

internal data class ValidatedCtcOutput(
  val outputName: String,
  val frames: Int,
  val vocabSize: Int,
  val timeFirst: Boolean,
)

/**
 * Pure-Kotlin ONNX CTC tensor contract validator.
 * Rejects incompatible input/output ranks, types, batch dimensions, and vocab mismatches
 * cleanly before running inference or decoding.
 */
internal object TensorContractValidator {
  private val PREFERRED_AUDIO_NAMES = listOf("audio_signal", "input_values", "audio")
  private val PREFERRED_OUTPUT_NAMES = listOf("logprobs", "log_probs", "logits", "ctc_logits")

  fun validateInputs(inputs: List<TensorContractDescriptor>): ValidatedModelInputs {
    if (inputs.isEmpty()) {
      throw IllegalArgumentException("ONNX model exposes zero inputs")
    }

    val floatInputs = inputs.filter { it.scalarType == ModelScalarType.FLOAT }
    if (floatInputs.isEmpty()) {
      throw IllegalArgumentException("ONNX model exposes no FLOAT audio input tensor")
    }

    val audioInput = if (floatInputs.size == 1) {
      floatInputs.first()
    } else {
      floatInputs.firstOrNull { it.name in PREFERRED_AUDIO_NAMES }
        ?: throw IllegalArgumentException(
          "Ambiguous FLOAT inputs (${floatInputs.map { it.name }}): expected single waveform input",
        )
    }

    if (audioInput.shape.size != 2) {
      throw IllegalArgumentException(
        "Audio input '${audioInput.name}' must be rank-2 [1, samples], got rank=${audioInput.shape.size}",
      )
    }
    val batchDim = audioInput.shape[0]
    if (batchDim != -1L && batchDim != 1L) {
      throw IllegalArgumentException(
        "Audio input '${audioInput.name}' batch dimension must be 1 or dynamic, got $batchDim",
      )
    }

    val extraInputs = inputs.filter { it.name != audioInput.name }
    if (extraInputs.size > 1) {
      throw IllegalArgumentException(
        "Unsupported ONNX model signature with extra required inputs: ${extraInputs.map { it.name }}",
      )
    }

    val secondary = extraInputs.firstOrNull()
    if (secondary == null) {
      return ValidatedModelInputs(
        audioInputName = audioInput.name,
        secondaryInputName = null,
        secondaryInputKind = null,
      )
    }

    if (secondary.scalarType != ModelScalarType.INT64) {
      throw IllegalArgumentException(
        "Unsupported secondary input '${secondary.name}' type=${secondary.scalarType}: expected INT64 length/attention_mask",
      )
    }

    val kind = when (secondary.shape.size) {
      1 -> {
        val d0 = secondary.shape[0]
        if (d0 != -1L && d0 != 1L) {
          throw IllegalArgumentException("1D INT64 input '${secondary.name}' must have length 1 or dynamic, got $d0")
        }
        SecondaryInputKind.AUDIO_LENGTH_1D
      }
      2 -> {
        val b0 = secondary.shape[0]
        if (b0 != -1L && b0 != 1L) {
          throw IllegalArgumentException("2D INT64 input '${secondary.name}' batch dim must be 1 or dynamic, got $b0")
        }
        SecondaryInputKind.ATTENTION_MASK_2D
      }
      else -> throw IllegalArgumentException(
        "Unsupported INT64 input '${secondary.name}' rank=${secondary.shape.size}",
      )
    }

    return ValidatedModelInputs(
      audioInputName = audioInput.name,
      secondaryInputName = secondary.name,
      secondaryInputKind = kind,
    )
  }

  /**
   * Selects the CTC output name from static `session.outputInfo` before `session.run(...)`.
   */
  fun selectCtcOutputName(
    outputs: List<TensorContractDescriptor>,
    vocabSize: Int,
  ): String {
    if (outputs.isEmpty()) {
      throw IllegalArgumentException("ONNX model exposes zero outputs")
    }
    val ctcCandidates = outputs.filter { desc ->
      if (desc.scalarType != ModelScalarType.FLOAT) return@filter false
      val rank = desc.shape.size
      if (rank != 2 && rank != 3) return@filter false
      if (rank == 3 && desc.shape[0] != -1L && desc.shape[0] != 1L) return@filter false
      val axisMatches = desc.shape.drop(if (rank == 3) 1 else 0).any { d ->
        d == -1L || d == vocabSize.toLong() || d == (vocabSize + 1).toLong()
      }
      axisMatches
    }

    if (ctcCandidates.isEmpty()) {
      throw IllegalArgumentException(
        "No valid rank-2/3 FLOAT CTC output matching vocab=$vocabSize (or +1 blank) in ${outputs.map { "${it.name}:${it.shape.toList()}" }}",
      )
    }
    if (ctcCandidates.size == 1) {
      return ctcCandidates.first().name
    }
    return ctcCandidates.firstOrNull { it.name in PREFERRED_OUTPUT_NAMES }?.name
      ?: ctcCandidates.firstOrNull { it.name.contains("ctc", ignoreCase = true) || it.name.contains("log", ignoreCase = true) }?.name
      ?: throw IllegalArgumentException(
        "Ambiguous FLOAT CTC outputs (${ctcCandidates.map { it.name }}) with no canonical logprobs/logits match",
      )
  }

  /**
   * Validates the concrete runtime output tensor shape after `session.run(...)` and identifies
   * whether the tensor is time-first `[T, V]` / `[1, T, V]` or channel-first `[1, V, T]`.
   */
  fun validateConcreteCtcOutput(
    outputName: String,
    scalarType: ModelScalarType,
    concreteShape: LongArray,
    loadedVocab: LoadedVocab,
  ): ValidatedCtcOutput {
    if (scalarType != ModelScalarType.FLOAT) {
      throw IllegalArgumentException("Output '$outputName' must be FLOAT tensor, got $scalarType")
    }
    val expectedA = loadedVocab.idToToken.size
    val expectedB = expectedA + 1

    val (dim1, dim2) = when (concreteShape.size) {
      3 -> {
        if (concreteShape[0] != 1L) {
          throw IllegalArgumentException("Output '$outputName' batch dimension must be 1, got ${concreteShape[0]}")
        }
        concreteShape[1].toInt() to concreteShape[2].toInt()
      }
      2 -> concreteShape[0].toInt() to concreteShape[1].toInt()
      else -> throw IllegalArgumentException(
        "Output '$outputName' must have rank 2 or 3, got rank=${concreteShape.size} (${concreteShape.toList()})",
      )
    }

    val dim2MatchesVocab = (dim2 == expectedA || dim2 == expectedB)
    val dim1MatchesVocab = (dim1 == expectedA || dim1 == expectedB)

    val result = when {
      dim2MatchesVocab -> ValidatedCtcOutput(outputName, frames = dim1, vocabSize = dim2, timeFirst = true)
      dim1MatchesVocab -> ValidatedCtcOutput(outputName, frames = dim2, vocabSize = dim1, timeFirst = false)
      else -> throw IllegalArgumentException(
        "Output '$outputName' vocabulary dimension mismatch: shape=${concreteShape.toList()}, expected vocab=$expectedA or $expectedB",
      )
    }

    // Enforce explicit blank resolvability against the validated output vocab dimension.
    CtcDecoder.resolveEffectiveBlankId(loadedVocab, result.vocabSize)
    return result
  }
}
