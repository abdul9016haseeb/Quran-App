import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core';

import type {
  PrepareModelOptions,
  StartListeningOptions,
  StartListeningResult,
  TajweedEngineModuleEvents,
  TajweedEngineStatus,
  TajweedTakeCompletedEvent,
} from './TajweedEngine.types';

export declare class NativeTajweedEngineModule extends NativeModule<TajweedEngineModuleEvents> {
  prepareModelAsync(options?: PrepareModelOptions | null): Promise<TajweedEngineStatus>;
  getStatusAsync(): Promise<TajweedEngineStatus>;
  diagnoseAsync(): Promise<Record<string, unknown>>;
  startListeningAsync(
    options?: StartListeningOptions | null,
  ): Promise<StartListeningResult>;
  stopListeningAsync(): Promise<TajweedTakeCompletedEvent>;
  cancelListeningAsync(): Promise<void>;
  removeModelsAsync(): Promise<void>;
}

export default requireOptionalNativeModule<NativeTajweedEngineModule>('TajweedEngine');
