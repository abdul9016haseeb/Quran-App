import type { EventSubscription } from 'expo-modules-core';
import { Platform } from 'react-native';

import TajweedEngineNativeModule from './TajweedEngineModule';
import type {
  AlignTakeSnapshotOptions,
  AnalyzeWholeTakeOptions,
  PrepareModelOptions,
  RotateSessionOptions,
  RotateSessionResult,
  StartListeningOptions,
  StartListeningResult,
  SurahSessionLogSaveResult,
  TajweedAlignmentError,
  TajweedEngineErrorEvent,
  TajweedEngineStatus,
  TajweedRecognitionChunkEvent,
  TajweedReferenceAyahInfo,
  TajweedReferenceFetchResult,
  TajweedReferenceInfo,
  TajweedStopListeningResult,
  TajweedTakeAlignmentResult,
  TajweedTakeCompletedEvent,
  TajweedTakeSnapshotInfo,
  WholeTakeAnalysisResult,
  WholeTakeClearResult,
  WholeTakeExportResult,
  WholeTakeSaveResult,
  WholeTakeShareResult,
} from './TajweedEngine.types';

export type * from './TajweedEngine.types';
export {
  addCompassHeadingListener,
  startCompassHeading,
  stopCompassHeading,
} from './TajweedEngineModule';

function assertAndroidModule() {
  if (Platform.OS !== 'android' || !TajweedEngineNativeModule) {
    throw new Error(
      'TajweedEngine native module is only available on Android custom dev/release builds.',
    );
  }
  return TajweedEngineNativeModule;
}

export const isTajweedEngineAvailable =
  Platform.OS === 'android' && TajweedEngineNativeModule != null;

export async function prepareModel(
  options?: PrepareModelOptions,
): Promise<TajweedEngineStatus> {
  return assertAndroidModule().prepareModelAsync(options ?? null);
}

/**
 * Reference-data availability (`model.reference`). Read-only: it never downloads the pack, so an install whose pack is
 * missing reports `isDownloaded: false` and the caller decides whether to ask for one.
 */
export async function getReferenceInfo(): Promise<TajweedReferenceInfo> {
  return assertAndroidModule().getReferenceInfoAsync();
}

/**
 * Explicitly downloads the Quran reference pack (`model.reference.fetch()`). Never called automatically; the caller
 * must be a user action. If the pack is already cached, the SDK state is reported without a second download.
 */
export async function fetchReferencePack(): Promise<TajweedReferenceFetchResult> {
  return assertAndroidModule().fetchReferencePackAsync();
}

/**
 * Counts of one ayah's reference record. `includeUnits` adds the expected unit ids and per-word units; otherwise the
 * payload stays counts-only.
 */
export async function inspectReferenceAyah(options: {
  surah: number;
  ayah: number;
  includeUnits?: boolean;
}): Promise<TajweedReferenceAyahInfo> {
  return assertAndroidModule().inspectReferenceAyahAsync(options);
}

/** Shape and size of the heads the last finished take retained in native memory; null before the first take. */
export async function getTakeSnapshotInfo(): Promise<TajweedTakeSnapshotInfo | null> {
  return assertAndroidModule().getTakeSnapshotInfoAsync();
}

/** Frees the retained take snapshot. Passing a stale `takeId` is a no-op, so it cannot clear a newer take. */
export async function releaseTakeSnapshot(
  takeId?: number,
): Promise<{ released: boolean }> {
  return assertAndroidModule().releaseTakeSnapshotAsync(
    takeId == null ? null : { takeId },
  );
}

/**
 * M1.2b diagnostic: aligns the retained `timing_log_probs` snapshot against the cached Quran reference
 * for one ayah. Never emits `onEngineError` and does not represent a Tajweed score or recitation verdict.
 */
export async function alignTakeSnapshot(
  options: AlignTakeSnapshotOptions,
): Promise<TajweedTakeAlignmentResult> {
  return assertAndroidModule().alignTakeSnapshotAsync(options);
}

/**
 * M1.3a Stage 2 (__DEV__): Scores whole-take candidate banks against retained `timing_log_probs`.
 * By default the bank adds deterministic same-surah neighbor structural controls from the cached SDK
 * reference pack; explicit substitutions/wrongAyahs can add caller-selected or oracle alternatives.
 * Uncalibrated experimental scores only — never a Tajweed grade or Quran correctness verdict.
 */
export async function analyzeWholeTake(
  options: AnalyzeWholeTakeOptions,
): Promise<WholeTakeAnalysisResult> {
  return assertAndroidModule().analyzeWholeTakeAsync(options);
}

export async function exportWholeTakeResults(): Promise<WholeTakeExportResult> {
  return assertAndroidModule().exportWholeTakeResultsAsync();
}

export async function shareWholeTakeResults(): Promise<WholeTakeShareResult> {
  return assertAndroidModule().shareWholeTakeResultsAsync();
}

export async function saveWholeTakeResultsToDownloads(): Promise<WholeTakeSaveResult> {
  return assertAndroidModule().saveWholeTakeResultsToDownloadsAsync();
}

export async function saveSurahSessionLog(
  lines: string[],
): Promise<SurahSessionLogSaveResult> {
  return assertAndroidModule().saveSurahSessionLogAsync({ lines });
}

export async function clearWholeTakeResults(): Promise<WholeTakeClearResult> {
  return assertAndroidModule().clearWholeTakeResultsAsync();
}

/** Extracts a typed `{ code, message }` error object from native alignment rejections. */
export function parseTajweedAlignmentError(err: unknown): TajweedAlignmentError {
  if (err && typeof err === 'object') {
    const record = err as { code?: unknown; message?: unknown };
    const code = typeof record.code === 'string' && record.code.length > 0
      ? record.code
      : 'alignment_failed';
    const message = typeof record.message === 'string' && record.message.length > 0
      ? record.message
      : String(err);
    return { code, message };
  }
  return {
    code: 'alignment_failed',
    message: err instanceof Error ? err.message : String(err),
  };
}

export async function getStatus(): Promise<TajweedEngineStatus> {
  if (!isTajweedEngineAvailable) {
    return {
      state: 'notInitialized',
      keyConfigured: false,
      modelReady: false,
      modelId: null,
      modelVersion: null,
      modelBuild: null,
      defaultContext: null,
      contexts: [],
      chunkMs: null,
      backend: null,
      isListening: false,
      sampleClips: [],
      lastError: null,
    };
  }
  return assertAndroidModule().getStatusAsync();
}

export async function diagnose(): Promise<Record<string, unknown>> {
  return assertAndroidModule().diagnoseAsync();
}

export async function startListening(
  options?: StartListeningOptions,
): Promise<StartListeningResult> {
  return assertAndroidModule().startListeningAsync(options ?? null);
}

/**
 * Seamlessly rotates the active managed-mic `TajweedSession` at an ayah boundary
 * while replaying buffered PCM from `cutAfterSessionMs` with zero dropped audio.
 */
export async function rotateSession(
  options: RotateSessionOptions,
): Promise<RotateSessionResult> {
  return assertAndroidModule().rotateSessionAsync(options);
}

export async function stopListening(): Promise<TajweedStopListeningResult> {
  return assertAndroidModule().stopListeningAsync();
}

export async function cancelListening(): Promise<void> {
  return assertAndroidModule().cancelListeningAsync();
}

export async function removeModels(): Promise<void> {
  return assertAndroidModule().removeModelsAsync();
}

export function addEngineStateListener(
  listener: (event: TajweedEngineStatus) => void,
): EventSubscription {
  return assertAndroidModule().addListener('onEngineState', listener);
}

export function addRecognitionChunkListener(
  listener: (event: TajweedRecognitionChunkEvent) => void,
): EventSubscription {
  return assertAndroidModule().addListener('onRecognitionChunk', listener);
}

export function addTakeCompletedListener(
  listener: (event: TajweedTakeCompletedEvent) => void,
): EventSubscription {
  return assertAndroidModule().addListener('onTakeCompleted', listener);
}

export function addEngineErrorListener(
  listener: (event: TajweedEngineErrorEvent) => void,
): EventSubscription {
  return assertAndroidModule().addListener('onEngineError', listener);
}
