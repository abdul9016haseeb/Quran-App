import type { EventSubscription } from 'expo-modules-core';
import { Platform } from 'react-native';

import TajweedEngineNativeModule from './TajweedEngineModule';
import type {
  PrepareModelOptions,
  StartListeningOptions,
  StartListeningResult,
  TajweedEngineErrorEvent,
  TajweedEngineStatus,
  TajweedRecognitionChunkEvent,
  TajweedReferenceAyahInfo,
  TajweedReferenceFetchResult,
  TajweedReferenceInfo,
  TajweedStopListeningResult,
  TajweedTakeCompletedEvent,
  TajweedTakeSnapshotInfo,
} from './TajweedEngine.types';

export type * from './TajweedEngine.types';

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
