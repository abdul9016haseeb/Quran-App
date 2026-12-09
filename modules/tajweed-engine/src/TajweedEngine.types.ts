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

export interface TajweedRecognitionChunkEvent {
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
  reason: string;
  finalText: string;
  settledCount: number;
  durationMs: number;
  backend: TajweedBackendInfo | null;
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
  usingSampleClip: boolean;
  sampleClipName: string | null;
  backend: TajweedBackendInfo;
}

export type TajweedEngineModuleEvents = {
  onEngineState: (event: TajweedEngineStatus) => void;
  onRecognitionChunk: (event: TajweedRecognitionChunkEvent) => void;
  onTakeCompleted: (event: TajweedTakeCompletedEvent) => void;
  onEngineError: (event: TajweedEngineErrorEvent) => void;
};
