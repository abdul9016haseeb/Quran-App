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
  modelId: string | null;
  modelBuild: string | null;
  calibrationSha256: string | null;
  requestedContext: string | null;
  modelDefaultContext: string | null;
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
  backend: TajweedBackendInfo | null;
  snapshot?: TajweedTakeSnapshotReport;
}

export interface PrepareModelOptions {
  modelVersion?: string;
}

export interface StartListeningOptions {
  context?: string;
  endOnSilenceMs?: number;
  sampleClipName?: string;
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
};
