import { Platform } from 'react-native';

import OpenQuranAsrNativeModule from './OpenQuranAsrNativeModule';
import type {
  AsrLoadedModelInfo,
  AsrStorageInventory,
  ImportedSideLoadFile,
  LoadModelOptions,
  LocalWavTranscriptionResult,
  SideLoadImportKind,
  TranscribeWavOptions,
} from './OpenQuranAsr.types';

export type * from './OpenQuranAsr.types';

export const isOpenQuranAsrAvailable =
  Platform.OS === 'android' && OpenQuranAsrNativeModule != null;

function assertNativeModule() {
  if (Platform.OS !== 'android' || !OpenQuranAsrNativeModule) {
    throw new Error(
      'OpenQuranAsr native module is currently available on Android custom dev/release builds only.',
    );
  }
  return OpenQuranAsrNativeModule;
}

export async function getStorageInventory(): Promise<AsrStorageInventory> {
  return assertNativeModule().getStorageInventoryAsync();
}

export async function getModelStatus(): Promise<AsrLoadedModelInfo> {
  if (!isOpenQuranAsrAvailable) {
    return {
      loaded: false,
      isInferring: false,
      cancelRequested: false,
      closePending: false,
      modelPath: null,
      vocabPath: null,
      vocabSize: 0,
      blankId: -1,
      expectedOutputDim: null,
      numThreads: 4,
      useXnnpack: false,
      normalizeAudio: false,
      normalizeAudioSource: 'default_disabled',
      preprocessorConfigSource: 'none',
      preprocessorConfigPath: null,
      loadTimeMs: null,
      inputNames: [],
      outputNames: [],
      ortVersion: 'unavailable',
      nativeHeapAllocatedMb: 0,
      dalvikUsedMb: 0,
    };
  }
  return assertNativeModule().getModelStatusAsync();
}

export async function loadAsrModel(
  options: LoadModelOptions,
): Promise<AsrLoadedModelInfo> {
  return assertNativeModule().loadModelAsync(options);
}

export async function unloadAsrModel(): Promise<AsrLoadedModelInfo> {
  return assertNativeModule().unloadModelAsync();
}

export async function cancelAsrInference(): Promise<boolean> {
  return assertNativeModule().cancelInferenceAsync();
}

export async function transcribeLocalWavFile(
  options: TranscribeWavOptions,
): Promise<LocalWavTranscriptionResult> {
  return assertNativeModule().transcribeWavFileAsync(options);
}

export async function importLocalFile(
  kind: SideLoadImportKind,
): Promise<ImportedSideLoadFile | null> {
  return assertNativeModule().importLocalFileAsync(kind);
}
