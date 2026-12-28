import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core';

import type {
  AlignTakeSnapshotOptions,
  AnalyzeWholeTakeOptions,
  PrepareModelOptions,
  RotateSessionOptions,
  RotateSessionResult,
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
}

export default requireOptionalNativeModule<NativeTajweedEngineModule>('TajweedEngine');
