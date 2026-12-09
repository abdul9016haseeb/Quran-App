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
  TajweedTakeCompletedEvent,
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

export async function stopListening(): Promise<TajweedTakeCompletedEvent> {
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
