import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core';

import type {
  AlignTakeSnapshotOptions,
  PrepareModelOptions,
  StartListeningOptions,
  StartListeningResult,
  TajweedEngineModuleEvents,
  TajweedEngineStatus,
  TajweedReferenceAyahInfo,
  TajweedReferenceFetchResult,
  TajweedReferenceInfo,
  TajweedStopListeningResult,
  TajweedTakeAlignmentResult,
  TajweedTakeSnapshotInfo,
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
  startListeningAsync(
    options?: StartListeningOptions | null,
  ): Promise<StartListeningResult>;
  stopListeningAsync(): Promise<TajweedStopListeningResult>;
  cancelListeningAsync(): Promise<void>;
  removeModelsAsync(): Promise<void>;
}

export default requireOptionalNativeModule<NativeTajweedEngineModule>('TajweedEngine');
