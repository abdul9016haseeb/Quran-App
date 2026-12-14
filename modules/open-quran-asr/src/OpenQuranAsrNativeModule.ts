import { NativeModule, requireOptionalNativeModule } from 'expo-modules-core';

import type {
  AsrLoadedModelInfo,
  AsrStorageInventory,
  ImportedSideLoadFile,
  LoadModelOptions,
  LocalWavTranscriptionResult,
  SideLoadImportKind,
  TranscribeWavOptions,
} from './OpenQuranAsr.types';

export declare class NativeOpenQuranAsrModule extends NativeModule {
  getStorageInventoryAsync(): Promise<AsrStorageInventory>;
  getModelStatusAsync(): Promise<AsrLoadedModelInfo>;
  loadModelAsync(options: LoadModelOptions): Promise<AsrLoadedModelInfo>;
  unloadModelAsync(): Promise<AsrLoadedModelInfo>;
  cancelInferenceAsync(): Promise<boolean>;
  transcribeWavFileAsync(
    options: TranscribeWavOptions,
  ): Promise<LocalWavTranscriptionResult>;
  importLocalFileAsync(
    kind: SideLoadImportKind,
  ): Promise<ImportedSideLoadFile | null>;
}

export default requireOptionalNativeModule<NativeOpenQuranAsrModule>(
  'OpenQuranAsr',
);
