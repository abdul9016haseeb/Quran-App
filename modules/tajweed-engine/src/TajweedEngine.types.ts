export type TajweedEngineLifecycleState =
  | 'notInitialized'
  | 'initializing'
  | 'downloading'
  | 'ready'
  | 'error';

export interface TajweedBackendInfo {
  kind: string;
  name: string;
  stage: string;
  reason: string | null;
}

export interface TajweedSampleClipInfo {
  name: string;
  kind: string;
  durationMs: number;
}

export interface TajweedErrorCauseInfo {
  stage: string;
  reason: string;
  httpStatus: number | null;
  errorName: string | null;
  errorCode: number | null;
  needs: string | null;
}

export interface TajweedEngineErrorEvent {
  code: string;
  message: string;
  fix: string;
  docs: string;
  cause?: TajweedErrorCauseInfo | null;
}

export interface TajweedEngineStatus {
  state: TajweedEngineLifecycleState;
  keyConfigured: boolean;
  modelReady: boolean;
  modelId: string | null;
  modelVersion: string | null;
  modelBuild: string | null;
  defaultContext: string | null;
  contexts: string[];
  chunkMs: number | null;
  backend: TajweedBackendInfo | null;
  isListening: boolean;
  activeTakeId?: number | null;
  tokens?: TajweedTokensInfo | null;
  calibration?: TajweedCalibrationInfo | null;
  referenceDownloaded?: boolean;
  referenceFetchInProgress?: boolean;
  snapshotRetainedBytes?: number | null;
  sampleClips: TajweedSampleClipInfo[];
  progressDoneBytes?: number | null;
  progressTotalBytes?: number | null;
  message?: string | null;
  lastError: TajweedEngineErrorEvent | null;
}

export interface TajweedTokenInfo {
  id: number;
  name: string;
  firstMs: number;
  peakMs: number;
  lastMs: number;
  confidence: number;
}

/** The model's token vocabulary (`model.tokens`). Read-only metadata; ids are the CTC classes. */
export interface TajweedTokensInfo {
  count: number;
  blank: number;
  wordBar: number;
  names: string[];
}

/**
 * The calibration file's identity and per-class status (`model.calibration`). Thresholds are diagnostics: they are
 * applied by native code only and are never a user-facing score.
 */
export interface TajweedCalibrationInfo {
  sha256: string;
  format: string;
  modelId: string | null;
  tokensSha256: string | null;
  defaultContext: string | null;
  defaultPreset: string | null;
  contexts: string[];
  classes: string[];
  presets: string[];
  classStatus: Record<string, string | null>;
  thresholds: Record<string, Record<string, number | null>>;
}

/** Reference-data availability (`model.reference`). Reported only; no pack is downloaded by these calls. */
export interface TajweedReferenceInfo {
  available: boolean;
  reason: string | null;
  isDownloaded: boolean;
  names: string[];
  tokensSha256: string | null;
  readError: string | null;
}

/** Counts of one ayah's reference record. Unit arrays are only included when the caller opts in with `includeUnits`. */
export interface TajweedReferenceAyahInfo {
  surah: number;
  ayah: number;
  unitCount: number;
  wordCount: number;
  units?: number[];
  words: {
    index: number;
    offset: number;
    unitCount: number;
    stoppableAfter: boolean;
    flagCount: number;
    maddCount: number;
    formCount: number;
    units?: number[];
  }[];
  crossAyahPreviousForms: number;
  crossAyahNextForms: number;
}

/** Outcome of an explicit `model.reference.fetch()`. No progress percentage exists in the SDK, so none is invented. */
export interface TajweedReferenceFetchResult {
  status: 'downloaded' | 'already_downloaded';
  downloaded: boolean;
  alreadyDownloaded: boolean;
  message: string;
  durationMs: number;
  /** Reference variant names inside the pack (e.g. recitation-form annotations); not surahs. */
  referenceNames: string[] | null;
}

/** One retained whole-take head, described by shape only. Values never cross the bridge. */
export interface TajweedSnapshotHeadInfo {
  name: string;
  frameMs: number;
  frames: number;
  classes: number;
  bytes: number;
}

/**
 * What the last finished take kept for later native alignment (M0 diagnostics). Descriptive only: nothing has been
 * aligned, scored or judged.
 */
export interface TajweedTakeSnapshotInfo {
  takeId: number;
  sessionId?: string | null;
  takeKey?: string;
  modelId: string | null;
  modelBuild: string | null;
  calibrationSha256: string | null;
  requestedContext: string | null;
  modelDefaultContext: string | null;
  audioDurationMs?: number | null;
  modelDurationMs?: number;
  bytes: number;
  copyDurationMs: number;
  frameCount: number;
  retained: boolean;
  heads: TajweedSnapshotHeadInfo[];
  missingHeads: string[];
}

/** The snapshot summary carried by a stop/complete, including the non-retained cases. */
export interface TajweedTakeSnapshotReport {
  takeId?: number;
  retained: boolean;
  reason?: string;
  error?: string;
  bytes: number;
  copyDurationMs: number;
  frameCount: number;
  heads: TajweedSnapshotHeadInfo[];
  missingHeads: string[];
}

export interface TajweedRecognitionChunkEvent {
  takeId: number;
  segmentIndex?: number;
  index: number;
  startMs: number;
  endMs: number;
  speech: boolean;
  isFinal: boolean;
  settledCount: number;
  newlySettledTokens: TajweedTokenInfo[];
  tentativeTokens: TajweedTokenInfo[];
  text: string;
}

export interface TajweedTakeCompletedEvent {
  takeId: number;
  reason: string;
  finalText: string;
  settledCount: number;
  durationMs: number;
  audioDurationMs?: number | null;
  modelDurationMs?: number;
  lastTokenMs?: number | null;
  backend: TajweedBackendInfo | null;
  snapshot?: TajweedTakeSnapshotReport;
}

/** One throttled high-rate compass reading from the local Android sensor bridge. */
export interface CompassHeadingEvent {
  /** Clockwise heading in degrees in [0, 360). */
  azimuth: number;
  accuracy: number;
}

export type CompassHeadingSensorKind =
  | 'rotation_vector'
  | 'magnetometer_accelerometer';

export interface StartCompassHeadingResult {
  started: boolean;
  sensor: CompassHeadingSensorKind | null;
  reason: string | null;
}

/** Diagnostic unit timing from pure-Kotlin CTC/Viterbi forced alignment (`timing_log_probs`, 20 ms frames). */
export interface TajweedUnitTiming {
  wordIndex: number;
  unitIndex: number;
  tokenId: number;
  startFrame: number;
  endFrameExclusive: number;
  startMs: number;
  endMs: number;
}

/** Diagnostic word timing derived from unit timings. Not a Tajweed score or recitation proof. */
export interface TajweedWordTiming {
  wordIndex: number;
  startFrame: number;
  endFrameExclusive: number;
  startMs: number;
  endMs: number;
  durationMs: number;
  unitCount: number;
}

export type TajweedAlignmentErrorCode =
  | 'invalid_arguments'
  | 'reference_fetch_in_progress'
  | 'snapshot_missing'
  | 'snapshot_take_mismatch'
  | 'snapshot_model_mismatch'
  | 'timing_head_missing'
  | 'invalid_timing_head'
  | 'model_not_ready'
  | 'reference_unavailable'
  | 'reference_missing'
  | 'empty_reference'
  | 'empty_words'
  | 'invalid_reference_mapping'
  | 'invalid_token_id'
  | 'word_bar_in_word_units'
  | 'empty_timing_matrix'
  | 'invalid_frame_count'
  | 'invalid_class_count'
  | 'invalid_matrix_size'
  | 'invalid_frame_duration'
  | 'non_finite_log_prob'
  | 'insufficient_frames'
  | 'allocation_limit_exceeded'
  | 'no_valid_path'
  | 'alignment_failed';

export interface TajweedAlignmentError {
  code: TajweedAlignmentErrorCode | string;
  message: string;
}

export interface AlignTakeSnapshotOptions {
  surah: number;
  ayah: number;
  takeId?: number;
  includeUnits?: boolean;
}

export interface TajweedTakeAlignmentResult {
  takeId: number;
  surah: number;
  ayah: number;
  frameCount: number;
  frameMs: number;
  durationMs: number;
  modelDurationMs?: number;
  audioDurationMs?: number | null;
  lastAlignedWordEndMs?: number;
  withinAudioDuration?: boolean | null;
  timingClasses: number;
  totalScore: number;
  averageFrameScore: number;
  alignDurationMs: number;
  acousticUnitCount: number;
  stateCount: number;
  dpCellCount: number;
  backpointerBytes: number;
  wordTimings: TajweedWordTiming[];
  unitTimings?: TajweedUnitTiming[];
}

export type WholeTakeCandidateFamily =
  | 'REFERENCE'
  | 'OMISSION'
  | 'REPETITION'
  | 'SUBSTITUTION'
  | 'WRONG_AYAH';

export interface WholeTakeSubstitutionSpec {
  wordIndex: number;
  replacementId?: string;
  replacementUnits: number[];
  sourceSurah?: number;
  sourceAyah?: number;
  sourceWordIndex?: number;
  isOracleAlternative?: boolean;
}

export interface WholeTakeWrongAyahSpec {
  candidateId?: string;
  surah: number;
  ayah: number;
  isOracleAlternative?: boolean;
}

export interface AnalyzeWholeTakeOptions {
  surah: number;
  ayah: number;
  takeId?: number;
  bankId?: string;
  experimentConfigId?: string;
  saveToLog?: boolean;
  /**
   * Include deterministic same-surah neighbor structural controls from the SDK's authoritative Quran
   * reference pack as bank-search substitution/wrong-ayah candidates. Defaults to true; oracle
   * alternatives remain explicit via `substitutions` / `wrongAyahs`.
   */
  autoGenerateCandidates?: boolean;
  substitutions?: WholeTakeSubstitutionSpec[];
  wrongAyahs?: WholeTakeWrongAyahSpec[];
}

export interface WholeTakeNormalizationSummary {
  normalized: boolean;
  maxAbsRowSumError: number;
  tolerance: number;
  scoreScaleLabel: 'log_probabilities' | 'unnormalized_log_potentials' | string;
}

export interface WholeTakeReferenceResult {
  validPath: boolean;
  failureCode: string | null;
  failureMessage: string | null;
  tokenCount: number;
  forwardLogScore: number | null;
  viterbiLogScore: number | null;
}

export interface WholeTakeFamilyResult {
  family: WholeTakeCandidateFamily;
  bankSearchScore: number | null;
  bestCandidateId: string | null;
  bestSdkWordIndex: number | null;
  validCandidates: number;
  invalidCandidates: number;
  totalCandidates: number;
}

export interface WholeTakeCandidateResult {
  candidateId: string;
  family: WholeTakeCandidateFamily;
  isOracleAlternative: boolean;
  sdkWordIndex: number | null;
  sourceSurah: number | null;
  sourceAyah: number | null;
  sourceWordIndex: number | null;
  tokenCount: number;
  validPath: boolean;
  failureCode: string | null;
  failureMessage: string | null;
  forwardLogScore: number | null;
  viterbiLogScore: number | null;
  deltaForwardVsReference: number | null;
}

export interface WholeTakeLogSummary {
  path: string;
  lineCount: number;
  bytes: number;
}

export interface WholeTakeDecoderWordDiff {
  sdkWordIndex: number;
  referenceUnits: number[];
  decodedUnits: number[];
  substitutions: number;
  omissions: number;
  insertions: number;
  firstMs: number | null;
  lastMs: number | null;
  minConfidence: number | null;
}

export interface WholeTakeDecoderEditStep {
  op: 'SUBSTITUTE' | 'OMIT' | 'INSERT';
  sdkWordIndex: number | null;
  referenceTokenId: number | null;
  decodedTokenId: number | null;
  decodedFirstMs: number | null;
  decodedLastMs: number | null;
  decodedConfidence: number | null;
}

export interface WholeTakeDecoderHypothesis {
  version: string;
  recordId: string;
  surah: number;
  ayah: number;
  exactMatch: boolean;
  ambiguousAlignment: boolean;
  tiedStepCount: number;
  editDistance: number;
  referenceUnitCount: number;
  decodedUnitCount: number;
  substitutions: number;
  omissions: number;
  insertions: number;
  filteredNonAcousticCount: number;
  leadingInsertions: number;
  changedWords: WholeTakeDecoderWordDiff[];
  edits: WholeTakeDecoderEditStep[];
}

export interface WholeTakeAnalysisResult {
  scoringVersion: string;
  experimentConfigId: string;
  recordId: string;
  sessionId: string | null;
  takeKey: string;
  takeId: number;
  surah: number;
  ayah: number;
  sdkWordCount: number;
  bankId: string;
  frameCount: number;
  classCount: number;
  frameMs: number;
  blankToken: number;
  wordBarToken: number;
  deduplicatedCount: number;
  normalization: WholeTakeNormalizationSummary;
  reference: WholeTakeReferenceResult;
  familyResults: WholeTakeFamilyResult[];
  oracleResults: WholeTakeCandidateResult[];
  candidates: WholeTakeCandidateResult[];
  decoderHypothesis?: WholeTakeDecoderHypothesis | null;
  logSummary: WholeTakeLogSummary;
}

export interface WholeTakeExportResult extends WholeTakeLogSummary {
  sha256?: string;
  content: string;
}

export interface WholeTakeShareResult extends WholeTakeLogSummary {
  shared: boolean;
  fileName: string;
  uri: string;
  sha256: string;
}

export interface WholeTakeSaveResult {
  saved: boolean;
  fileName: string;
  relativePath: string;
  uri: string;
  lineCount: number;
  bytes: number;
  sha256: string;
  sourcePath: string;
}

export interface SurahSessionLogSaveResult {
  saved: boolean;
  fileName: string;
  relativePath: string;
  uri: string;
  lineCount: number;
  bytes: number;
  sha256: string;
}

export interface WholeTakeClearResult extends WholeTakeLogSummary {
  cleared: boolean;
}

export interface PrepareModelOptions {
  modelVersion?: string;
}

export interface StartListeningOptions {
  context?: string;
  endOnSilenceMs?: number;
  sampleClipName?: string;
  /** Uses an app-owned 16 kHz AudioRecord + ring buffer so sessions can rotate silently per ayah. */
  useManagedMic?: boolean;
}

export interface RotateSessionOptions {
  /** Offset in ms within the current segment after which buffered PCM should be replayed into the new session. */
  cutAfterSessionMs: number;
  expectedSegmentIndex?: number;
}

export interface RotateSessionResult {
  rotated: boolean;
  segmentIndex: number;
  bufferedReplayMs: number;
  reason?: string;
}

export interface StartListeningResult {
  started: boolean;
  takeId: number;
  usingSampleClip: boolean;
  sampleClipName: string | null;
  backend: TajweedBackendInfo;
}

export interface TajweedStopListeningResult extends TajweedTakeCompletedEvent {
  snapshot: TajweedTakeSnapshotReport;
}

export type TajweedEngineModuleEvents = {
  onEngineState: (event: TajweedEngineStatus) => void;
  onRecognitionChunk: (event: TajweedRecognitionChunkEvent) => void;
  onTakeCompleted: (event: TajweedTakeCompletedEvent) => void;
  onEngineError: (event: TajweedEngineErrorEvent) => void;
  onCompassHeading: (event: CompassHeadingEvent) => void;
};
