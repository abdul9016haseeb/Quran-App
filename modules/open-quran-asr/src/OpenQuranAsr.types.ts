export interface AsrRuntimeFileEntry {
  name: string;
  path: string;
  sizeBytes: number;
  kind: 'model' | 'vocab' | 'audio' | 'other';
}

export interface AsrStorageInventory {
  externalDir: string | null;
  internalDir: string;
  files: AsrRuntimeFileEntry[];
}

export type PreprocessorConfigSource =
  | 'explicit_file'
  | 'auto_discovered'
  | 'none';

export type NormalizeAudioSource =
  | 'explicit_override'
  | 'explicit_config'
  | 'auto_discovered_config'
  | 'default_disabled';

export interface AsrLoadedModelInfo {
  loaded: boolean;
  isInferring: boolean;
  cancelRequested: boolean;
  closePending: boolean;
  modelPath: string | null;
  vocabPath: string | null;
  vocabSize: number;
  blankId: number;
  expectedOutputDim?: number | null;
  numThreads: number;
  useXnnpack: boolean;
  normalizeAudio?: boolean;
  normalizeAudioSource?: NormalizeAudioSource;
  preprocessorConfigSource?: PreprocessorConfigSource;
  preprocessorConfigPath?: string | null;
  loadTimeMs: number | null;
  inputNames: string[];
  outputNames: string[];
  ortVersion: string;
  nativeHeapAllocatedMb: number;
  dalvikUsedMb: number;
}

export interface DecodedCtcToken {
  id: number;
  token: string;
  startMs: number;
  endMs: number;
  confidence: number;
}

export interface LocalWavTranscriptionResult {
  wavPath: string;
  sampleRateHz: number;
  originalChannels: number;
  audioDurationMs: number;
  audioSamplesCount: number;
  peakAmplitude: number;
  rmsAmplitude: number;
  normalizeAudioConfigured?: boolean;
  normalizedAudio?: boolean;
  normalizeAudioSource?: NormalizeAudioSource;
  preprocessorConfigSource?: PreprocessorConfigSource;
  preprocessorConfigPath?: string | null;
  expectedOutputDim?: number | null;
  effectiveBlankId?: number;
  inferenceMs: number;
  decodeMs: number;
  totalMs: number;
  rtf: number;
  outputFrames: number;
  outputVocabSize: number;
  rawText: string;
  /** Uncalibrated mean frame-averaged greedy softmax probability (not verified accuracy). */
  meanConfidence: number;
  confidenceCalibrated: false;
  probabilityKind: 'uncalibrated_greedy_softmax';
  tokens: DecodedCtcToken[];
  nativeHeapDeltaMb: number;
  nativeHeapAfterMb: number;
  dalvikAfterMb: number;
}

export interface LoadModelOptions {
  modelPath: string;
  vocabPath: string;
  addedTokensPath?: string;
  preprocessorConfigPath?: string;
  normalizeAudio?: boolean;
  numThreads?: number;
  useXnnpack?: boolean;
  blankId?: number;
  ctcBlankId?: number;
  expectedOutputDim?: number;
}

export interface TranscribeWavOptions {
  wavPath: string;
}

export type SideLoadImportKind = 'model' | 'vocab' | 'audio';

export interface ImportedSideLoadFile {
  name: string;
  path: string;
  sizeBytes: number;
  kind: SideLoadImportKind;
}
