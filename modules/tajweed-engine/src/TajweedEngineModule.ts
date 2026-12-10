import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core';

import type {
  PrepareModelOptions,
  StartListeningOptions,
  StartListeningResult,
  TajweedEngineModuleEvents,
  TajweedEngineStatus,
  TajweedReferenceAyahInfo,
  TajweedReferenceInfo,
  TajweedStopListeningResult,
  TajweedTakeSnapshotInfo,
} from './TajweedEngine.types';

export declare class NativeTajweedEngineModule extends NativeModule<TajweedEngineModuleEvents> {
  prepareModelAsync(options?: PrepareModelOptions | null): Promise<TajweedEngineStatus>;
  getStatusAsync(): Promise<TajweedEngineStatus>;
  diagnoseAsync(): Promise<Record<string, unknown>>;
  getReferenceInfoAsync(): Promise<TajweedReferenceInfo>;
  inspectReferenceAyahAsync(options: {
    surah: number;
    ayah: number;
  }): Promise<TajweedReferenceAyahInfo>;
  getTakeSnapshotInfoAsync(): Promise<TajweedTakeSnapshotInfo | null>;
  releaseTakeSnapshotAsync(options?: {
    takeId?: number;
  } | null): Promise<{ released: boolean }>;
  startListeningAsync(
    options?: StartListeningOptions | null,
  ): Promise<StartListeningResult>;
  stopListeningAsync(): Promise<TajweedStopListeningResult>;
  cancelListeningAsync(): Promise<void>;
  removeModelsAsync(): Promise<void>;
}

export default requireOptionalNativeModule<NativeTajweedEngineModule>('TajweedEngine');
