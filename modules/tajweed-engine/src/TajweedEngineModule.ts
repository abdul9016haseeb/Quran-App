import {
  NativeModule,
  type EventSubscription,
  requireOptionalNativeModule,
} from 'expo-modules-core';

import type {
  AlignTakeSnapshotOptions,
  AnalyzeWholeTakeOptions,
  CompassHeadingEvent,
  PrepareModelOptions,
  RotateSessionOptions,
  RotateSessionResult,
  StartCompassHeadingResult,
  StartListeningOptions,
  StartListeningResult,
  SurahSessionLogSaveResult,
  TajweedEngineModuleEvents,
  TajweedEngineStatus,
  TajweedReferenceAyahInfo,
  TajweedReferenceFetchResult,
  TajweedReferenceInfo,
  TajweedStopListeningResult,
  TajweedTakeAlignmentResult,
  TajweedTakeSnapshotInfo,
  WholeTakeAnalysisResult,
  WholeTakeClearResult,
  WholeTakeExportResult,
  WholeTakeSaveResult,
  WholeTakeShareResult,
} from './TajweedEngine.types';

export declare class NativeTajweedEngineModule extends NativeModule<TajweedEngineModuleEvents> {
  prepareModelAsync(options?: PrepareModelOptions | null): Promise<TajweedEngineStatus>;
  getStatusAsync(): Promise<TajweedEngineStatus>;
  diagnoseAsync(): Promise<Record<string, unknown>>;
  getReferenceInfoAsync(): Promise<TajweedReferenceInfo>;
  fetchReferencePackAsync(): Promise<TajweedReferenceFetchResult>;
  inspectReferenceAyahAsync(options: {
    surah: number;
    ayah: number;
    includeUnits?: boolean;
  }): Promise<TajweedReferenceAyahInfo>;
  getTakeSnapshotInfoAsync(): Promise<TajweedTakeSnapshotInfo | null>;
  releaseTakeSnapshotAsync(options?: {
    takeId?: number;
  } | null): Promise<{ released: boolean }>;
  alignTakeSnapshotAsync(
    options: AlignTakeSnapshotOptions,
  ): Promise<TajweedTakeAlignmentResult>;
  analyzeWholeTakeAsync(
    options: AnalyzeWholeTakeOptions,
  ): Promise<WholeTakeAnalysisResult>;
  exportWholeTakeResultsAsync(): Promise<WholeTakeExportResult>;
  shareWholeTakeResultsAsync(): Promise<WholeTakeShareResult>;
  saveWholeTakeResultsToDownloadsAsync(): Promise<WholeTakeSaveResult>;
  saveSurahSessionLogAsync(options: {
    lines: string[];
  }): Promise<SurahSessionLogSaveResult>;
  clearWholeTakeResultsAsync(): Promise<WholeTakeClearResult>;
  startListeningAsync(
    options?: StartListeningOptions | null,
  ): Promise<StartListeningResult>;
  rotateSessionAsync(
    options: RotateSessionOptions,
  ): Promise<RotateSessionResult>;
  stopListeningAsync(): Promise<TajweedStopListeningResult>;
  cancelListeningAsync(): Promise<void>;
  removeModelsAsync(): Promise<void>;
  startCompassHeadingAsync(): Promise<StartCompassHeadingResult>;
  stopCompassHeadingAsync(): Promise<void>;
}

const TajweedEngineNativeModule =
  requireOptionalNativeModule<NativeTajweedEngineModule>('TajweedEngine');

export default TajweedEngineNativeModule;

function compassStartFailure(reason: string): StartCompassHeadingResult {
  return { started: false, sensor: null, reason };
}

export function addCompassHeadingListener(
  listener: (event: CompassHeadingEvent) => void,
): EventSubscription {
  if (!TajweedEngineNativeModule) {
    throw new Error('TajweedEngine native module is unavailable.');
  }
  return TajweedEngineNativeModule.addListener('onCompassHeading', listener);
}

export async function startCompassHeading(): Promise<StartCompassHeadingResult> {
  if (!TajweedEngineNativeModule) {
    return compassStartFailure('native_module_unavailable');
  }
  try {
    const result = await TajweedEngineNativeModule.startCompassHeadingAsync();
    return {
      started: result?.started === true,
      sensor: result?.sensor ?? null,
      reason: result?.reason ?? null,
    };
  } catch (err) {
    return compassStartFailure(
      err instanceof Error ? err.message : 'compass_start_failed',
    );
  }
}

export async function stopCompassHeading(): Promise<void> {
  if (!TajweedEngineNativeModule) return;
  try {
    await TajweedEngineNativeModule.stopCompassHeadingAsync();
  } catch {
    // Best effort cleanup; stopping a compass must never fail Qibla nav.
  }
}
