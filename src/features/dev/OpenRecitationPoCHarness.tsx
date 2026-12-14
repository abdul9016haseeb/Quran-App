import { useSQLiteContext } from 'expo-sqlite';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  cancelAsrInference,
  getModelStatus,
  getStorageInventory,
  importLocalFile,
  isOpenQuranAsrAvailable,
  loadAsrModel,
  transcribeLocalWavFile,
  unloadAsrModel,
  type AsrLoadedModelInfo,
  type AsrStorageInventory,
  type LocalWavTranscriptionResult,
  type SideLoadImportKind,
} from '../../../modules/open-quran-asr/src';
import { useAppTheme } from '../../app/providers/PreferencesProvider';
import { matchTranscriptAgainstQuranDb } from '../recitation/quranMatcher';
import type { QuranMatchOutcome } from '../recitation/types';

type ModelLoadProfile = 'legacy_auto' | 'wav2vec2_arabic_smoke';

const WAV2VEC2_SMOKE_CANDIDATE_PROFILE = {
  id: 'wav2vec2_arabic_smoke' as const,
  label: 'Wav2Vec2 Smoke (dim=36, blank=33, norm=ON)',
  ctcBlankId: 33,
  expectedOutputDim: 36,
  normalizeAudio: true,
};

function formatBytesMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Developer-only (__DEV__) PoC harness for local ONNX Quran ASR verification.
 * Pure local side-loading only: no network downloads, no microphone permissions,
 * and no production Tajweed verdict claims.
 */
export function OpenRecitationPoCHarness() {
  if (!__DEV__) {
    return null;
  }
  return <OpenRecitationPoCHarnessInner />;
}

function OpenRecitationPoCHarnessInner() {
  const theme = useAppTheme();
  const db = useSQLiteContext();

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [inventory, setInventory] = useState<AsrStorageInventory | null>(null);
  const [status, setStatus] = useState<AsrLoadedModelInfo | null>(null);
  const [selectedModelPath, setSelectedModelPath] = useState<string>('');
  const [selectedVocabPath, setSelectedVocabPath] = useState<string>('');
  const [selectedWavPath, setSelectedWavPath] = useState<string>('');
  const [modelProfile, setModelProfile] = useState<ModelLoadProfile>('legacy_auto');
  const [surahInput, setSurahInput] = useState<string>('');
  const [ayahInput, setAyahInput] = useState<string>('');
  const [transcriptResult, setTranscriptResult] =
    useState<LocalWavTranscriptionResult | null>(null);
  const [matchOutcome, setMatchOutcome] = useState<QuranMatchOutcome | null>(
    null,
  );
  const [errorText, setErrorText] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  const pushLog = (line: string) => {
    const stamped = `${new Date().toISOString().slice(11, 23)} ${line}`;
    console.log(`[OpenQuranAsrPoC] ${stamped}`);
    setLogs((prev) => [stamped, ...prev.slice(0, 24)]);
  };

  const refreshState = async () => {
    if (!isOpenQuranAsrAvailable) {
      pushLog('OpenQuranAsr native module unavailable on this runtime.');
      return;
    }
    try {
      const [inv, st] = await Promise.all([
        getStorageInventory(),
        getModelStatus(),
      ]);
      setInventory(inv);
      setStatus(st);

      const firstModel = inv.files.find((f) => f.kind === 'model')?.path;
      const firstVocab = inv.files.find((f) => f.kind === 'vocab')?.path;
      const firstAudio = inv.files.find((f) => f.kind === 'audio')?.path;
      if (firstModel) setSelectedModelPath((cur) => cur || firstModel);
      if (firstVocab) setSelectedVocabPath((cur) => cur || firstVocab);
      if (firstAudio) setSelectedWavPath((cur) => cur || firstAudio);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorText(msg);
      pushLog(`Refresh failed: ${msg}`);
    }
  };

  const handleOpenModal = () => {
    setOpen(true);
    void refreshState();
  };

  const handleImport = async (kind: SideLoadImportKind) => {
    setErrorText(null);
    setBusy(true);
    try {
      const picked = await importLocalFile(kind);
      if (!picked) {
        pushLog(`Import cancelled (${kind}).`);
        return;
      }
      pushLog(`Imported ${kind}: ${picked.name} (${formatBytesMb(picked.sizeBytes)})`);
      if (kind === 'model') setSelectedModelPath(picked.path);
      if (kind === 'vocab') setSelectedVocabPath(picked.path);
      if (kind === 'audio') setSelectedWavPath(picked.path);
      await refreshState();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorText(msg);
      pushLog(`Import error: ${msg}`);
    } finally {
      setBusy(false);
    }
  };

  const handleLoadModel = async () => {
    setErrorText(null);
    setBusy(true);
    try {
      const isCandidateProfile = modelProfile === WAV2VEC2_SMOKE_CANDIDATE_PROFILE.id;
      pushLog(
        isCandidateProfile
          ? `Loading ONNX model [Wav2Vec2 Smoke Profile: dim=${WAV2VEC2_SMOKE_CANDIDATE_PROFILE.expectedOutputDim}, blank=${WAV2VEC2_SMOKE_CANDIDATE_PROFILE.ctcBlankId}, normalizeAudio=true]...`
          : 'Loading ONNX model [Legacy / Auto-Detect profile]...',
      );
      const next = await loadAsrModel(
        isCandidateProfile
          ? {
              modelPath: selectedModelPath,
              vocabPath: selectedVocabPath,
              numThreads: 4,
              useXnnpack: false,
              ctcBlankId: WAV2VEC2_SMOKE_CANDIDATE_PROFILE.ctcBlankId,
              expectedOutputDim: WAV2VEC2_SMOKE_CANDIDATE_PROFILE.expectedOutputDim,
              normalizeAudio: WAV2VEC2_SMOKE_CANDIDATE_PROFILE.normalizeAudio,
            }
          : {
              modelPath: selectedModelPath,
              vocabPath: selectedVocabPath,
              numThreads: 4,
              useXnnpack: false,
            },
      );
      setStatus(next);
      pushLog(
        `Model ready in ${next.loadTimeMs ?? 0}ms | vocab=${next.vocabSize} | blank=${next.blankId} | expDim=${next.expectedOutputDim ?? 'auto'} | normalizeAudio=${String(next.normalizeAudio ?? false)} (${next.normalizeAudioSource ?? 'default_disabled'}) | cfg=${next.preprocessorConfigSource ?? 'none'}`,
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorText(msg);
      pushLog(`Load failed: ${msg}`);
    } finally {
      setBusy(false);
    }
  };

  const handleUnload = async () => {
    setErrorText(null);
    setBusy(true);
    try {
      const next = await unloadAsrModel();
      setStatus(next);
      pushLog('Unloaded ONNX session cleanly.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorText(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleTranscribe = async () => {
    setErrorText(null);
    setBusy(true);
    try {
      pushLog(`Running local WAV inference: ${selectedWavPath}`);
      const res = await transcribeLocalWavFile({ wavPath: selectedWavPath });
      setTranscriptResult(res);
      pushLog(
        `Done in ${res.inferenceMs}ms (RTF=${res.rtf.toFixed(2)}, conf=${res.meanConfidence.toFixed(3)}) -> "${res.rawText}"`,
      );

      const surahId = Number.parseInt(surahInput.trim(), 10);
      const ayahNumber = Number.parseInt(ayahInput.trim(), 10);
      const expected =
        Number.isFinite(surahId) && surahId >= 1 && surahId <= 114
          ? {
              surahId,
              ayahNumber:
                Number.isFinite(ayahNumber) && ayahNumber >= 1
                  ? ayahNumber
                  : undefined,
            }
          : undefined;

      const match = matchTranscriptAgainstQuranDb(db, res.rawText, expected);
      setMatchOutcome(match);
      pushLog(
        match.bestMatch
          ? `Matched ${match.bestMatch.surahId}:${match.bestMatch.ayahNumber} score=${match.bestMatch.similarityScore}`
          : 'No matching ayah found in quran.db.',
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorText(msg);
      pushLog(`Inference failed: ${msg}`);
    } finally {
      setBusy(false);
    }
  };

  const modelFiles = inventory?.files.filter((f) => f.kind === 'model') ?? [];
  const vocabFiles = inventory?.files.filter((f) => f.kind === 'vocab') ?? [];
  const wavFiles = inventory?.files.filter((f) => f.kind === 'audio') ?? [];

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open Offline Quran ASR Dev PoC"
        onPress={handleOpenModal}
        style={({ pressed }) => [
          styles.fab,
          {
            backgroundColor: theme.colors.primary,
            borderColor: theme.colors.gold,
            borderRadius: theme.radii.pill,
            opacity: pressed ? 0.8 : 0.94,
          },
        ]}
      >
        <Text style={[styles.fabText, { color: theme.colors.onPrimary }]}>
          ASR POC
        </Text>
      </Pressable>

      <Modal
        visible={open}
        animationType="slide"
        onRequestClose={() => setOpen(false)}
      >
        <View
          style={[
            styles.modalRoot,
            { backgroundColor: theme.colors.background },
          ]}
        >
          <View
            style={[
              styles.header,
              {
                backgroundColor: theme.colors.surface,
                borderBottomColor: theme.colors.border,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: theme.colors.text }]}>
                Open Quran ASR PoC (__DEV__)
              </Text>
              <Text style={[styles.sub, { color: theme.colors.textSecondary }]}>
                100% offline ONNX Runtime · Local WAV only · No mic permission
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close ASR PoC Harness"
              onPress={() => setOpen(false)}
              style={[styles.btn, { backgroundColor: theme.colors.primary }]}
            >
              <Text style={{ color: theme.colors.onPrimary, fontWeight: '600' }}>
                Close
              </Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Text style={[styles.cardTitle, { color: theme.colors.text }]}>
                1. Side-Load Directory & Status
              </Text>
              <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                Native: {isOpenQuranAsrAvailable ? 'Available' : 'Unavailable'} | ORT:{' '}
                {status?.ortVersion ?? '-'}
              </Text>
              <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                External (adb push): {inventory?.externalDir ?? 'none'}
              </Text>
              <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                Model Loaded: {status?.loaded ? 'YES' : 'NO'} | Native Heap:{' '}
                {(status?.nativeHeapAllocatedMb ?? 0).toFixed(1)} MB | Dalvik:{' '}
                {(status?.dalvikUsedMb ?? 0).toFixed(1)} MB
              </Text>
              <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                Contract: vocab={status?.vocabSize ?? 0} | blankId={status?.blankId ?? -1} | expectedDim={status?.expectedOutputDim ?? 'auto'}
              </Text>
              <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                Preprocess: normalizeAudio={String(status?.normalizeAudio ?? false)} ({status?.normalizeAudioSource ?? 'default_disabled'})
              </Text>
              <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                Preproc Config ({status?.preprocessorConfigSource ?? 'none'}): {status?.preprocessorConfigPath ?? 'none'}
              </Text>
              <View style={styles.row}>
                <Pressable
                  disabled={busy}
                  onPress={() => void refreshState()}
                  style={[styles.btn, { backgroundColor: theme.colors.primary }]}
                >
                  <Text style={styles.btnText}>Refresh</Text>
                </Pressable>
                <Pressable
                  disabled={busy}
                  onPress={() => void handleImport('model')}
                  style={[styles.btn, { backgroundColor: theme.colors.gold }]}
                >
                  <Text style={styles.btnTextDark}>Pick .onnx</Text>
                </Pressable>
                <Pressable
                  disabled={busy}
                  onPress={() => void handleImport('vocab')}
                  style={[styles.btn, { backgroundColor: theme.colors.gold }]}
                >
                  <Text style={styles.btnTextDark}>Pick Vocab</Text>
                </Pressable>
                <Pressable
                  disabled={busy}
                  onPress={() => void handleImport('audio')}
                  style={[styles.btn, { backgroundColor: theme.colors.gold }]}
                >
                  <Text style={styles.btnTextDark}>Pick .wav</Text>
                </Pressable>
              </View>
            </View>

            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Text style={[styles.cardTitle, { color: theme.colors.text }]}>
                2. Select Local Model, Vocab & WAV
              </Text>
              <Text style={[styles.label, { color: theme.colors.text }]}>
                ONNX Models ({modelFiles.length}):
              </Text>
              {modelFiles.map((f) => (
                <Pressable
                  key={f.path}
                  onPress={() => setSelectedModelPath(f.path)}
                  style={[
                    styles.fileChip,
                    selectedModelPath === f.path && {
                      borderColor: theme.colors.primary,
                      backgroundColor: theme.colors.primarySoft,
                    },
                  ]}
                >
                  <Text style={[styles.mono, { color: theme.colors.text }]}>
                    {f.name} ({formatBytesMb(f.sizeBytes)})
                  </Text>
                </Pressable>
              ))}

              <Text style={[styles.label, { color: theme.colors.text }]}>
                Vocab files ({vocabFiles.length}):
              </Text>
              {vocabFiles.map((f) => (
                <Pressable
                  key={f.path}
                  onPress={() => setSelectedVocabPath(f.path)}
                  style={[
                    styles.fileChip,
                    selectedVocabPath === f.path && {
                      borderColor: theme.colors.primary,
                      backgroundColor: theme.colors.primarySoft,
                    },
                  ]}
                >
                  <Text style={[styles.mono, { color: theme.colors.text }]}>
                    {f.name}
                  </Text>
                </Pressable>
              ))}

              <Text style={[styles.label, { color: theme.colors.text }]}>
                Model Profile:
              </Text>
              <View style={styles.row}>
                <Pressable
                  disabled={busy}
                  onPress={() => setModelProfile('legacy_auto')}
                  style={[
                    styles.fileChip,
                    modelProfile === 'legacy_auto' && {
                      borderColor: theme.colors.primary,
                      backgroundColor: theme.colors.primarySoft,
                    },
                  ]}
                >
                  <Text style={[styles.mono, { color: theme.colors.text }]}>
                    Legacy / Auto-Detect
                  </Text>
                </Pressable>
                <Pressable
                  disabled={busy}
                  onPress={() => setModelProfile(WAV2VEC2_SMOKE_CANDIDATE_PROFILE.id)}
                  style={[
                    styles.fileChip,
                    modelProfile === WAV2VEC2_SMOKE_CANDIDATE_PROFILE.id && {
                      borderColor: theme.colors.primary,
                      backgroundColor: theme.colors.primarySoft,
                    },
                  ]}
                >
                  <Text style={[styles.mono, { color: theme.colors.text }]}>
                    {WAV2VEC2_SMOKE_CANDIDATE_PROFILE.label}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.row}>
                <Pressable
                  disabled={busy || !selectedModelPath || !selectedVocabPath}
                  onPress={() => void handleLoadModel()}
                  style={[
                    styles.btn,
                    {
                      backgroundColor:
                        !selectedModelPath || !selectedVocabPath
                          ? theme.colors.borderStrong
                          : theme.colors.primary,
                    },
                  ]}
                >
                  <Text style={styles.btnText}>Load Model</Text>
                </Pressable>
                <Pressable
                  disabled={busy || !status?.loaded}
                  onPress={() => void handleUnload()}
                  style={[styles.btn, { backgroundColor: theme.colors.borderStrong }]}
                >
                  <Text style={styles.btnTextDark}>Unload</Text>
                </Pressable>
              </View>

              <Text style={[styles.label, { color: theme.colors.text, marginTop: 10 }]}>
                Local WAV Clips ({wavFiles.length}):
              </Text>
              {wavFiles.map((f) => (
                <Pressable
                  key={f.path}
                  onPress={() => setSelectedWavPath(f.path)}
                  style={[
                    styles.fileChip,
                    selectedWavPath === f.path && {
                      borderColor: theme.colors.primary,
                      backgroundColor: theme.colors.primarySoft,
                    },
                  ]}
                >
                  <Text style={[styles.mono, { color: theme.colors.text }]}>
                    {f.name} ({formatBytesMb(f.sizeBytes)})
                  </Text>
                </Pressable>
              ))}

              <View style={styles.row}>
                <TextInput
                  value={surahInput}
                  onChangeText={setSurahInput}
                  placeholder="Surah (optional)"
                  placeholderTextColor={theme.colors.textMuted}
                  keyboardType="number-pad"
                  style={[
                    styles.input,
                    {
                      color: theme.colors.text,
                      borderColor: theme.colors.borderStrong,
                    },
                  ]}
                />
                <TextInput
                  value={ayahInput}
                  onChangeText={setAyahInput}
                  placeholder="Ayah (optional)"
                  placeholderTextColor={theme.colors.textMuted}
                  keyboardType="number-pad"
                  style={[
                    styles.input,
                    {
                      color: theme.colors.text,
                      borderColor: theme.colors.borderStrong,
                    },
                  ]}
                />
              </View>

              <View style={styles.row}>
                <Pressable
                  disabled={busy || !status?.loaded || !selectedWavPath}
                  onPress={() => void handleTranscribe()}
                  style={[
                    styles.btn,
                    {
                      backgroundColor:
                        !status?.loaded || !selectedWavPath
                          ? theme.colors.borderStrong
                          : theme.colors.primary,
                    },
                  ]}
                >
                  <Text style={styles.btnText}>Run Local WAV Inference</Text>
                </Pressable>
                <Pressable
                  disabled={!busy}
                  onPress={() => {
                    void cancelAsrInference().then((cancelled) => {
                      pushLog(`cancelInference(): ${cancelled ? 'terminate signalled' : 'not active'}`);
                    });
                  }}
                  style={[
                    styles.btn,
                    {
                      backgroundColor: busy ? '#B3261E' : theme.colors.borderStrong,
                    },
                  ]}
                >
                  <Text style={styles.btnText}>Cancel Run</Text>
                </Pressable>
              </View>
            </View>

            {errorText ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: '#FCECEC', borderColor: '#B3261E' },
                ]}
              >
                <Text style={{ color: '#B3261E', fontWeight: '700' }}>Error</Text>
                <Text style={styles.mono}>{errorText}</Text>
              </View>
            ) : null}

            {transcriptResult ? (
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <Text style={[styles.cardTitle, { color: theme.colors.text }]}>
                  3. Local Inference & Quran Match (PoC)
                </Text>
                <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                  Audio: {transcriptResult.audioDurationMs}ms ({transcriptResult.sampleRateHz}Hz, ch={transcriptResult.originalChannels}, rms={transcriptResult.rmsAmplitude.toFixed(4)})
                </Text>
                <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                  Preprocess: normalizeAudio={String(transcriptResult.normalizeAudioConfigured ?? false)} ({transcriptResult.normalizeAudioSource ?? 'default_disabled'}) | normalizedAudio={String(transcriptResult.normalizedAudio ?? false)}
                </Text>
                <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                  Preproc Config ({transcriptResult.preprocessorConfigSource ?? 'none'}): {transcriptResult.preprocessorConfigPath ?? 'none'}
                </Text>
                <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                  Output Contract: dim={transcriptResult.outputVocabSize} (expected={transcriptResult.expectedOutputDim ?? 'auto'}), blankId={transcriptResult.effectiveBlankId ?? status?.blankId ?? -1}
                </Text>
                <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                  Inference: {transcriptResult.inferenceMs}ms | Decode: {transcriptResult.decodeMs}ms | RTF: {transcriptResult.rtf.toFixed(2)} | Frame posterior (uncalibrated): {(transcriptResult.meanConfidence * 100).toFixed(1)}%
                </Text>
                <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                  Heap Delta: {transcriptResult.nativeHeapDeltaMb.toFixed(2)} MB | Native After: {transcriptResult.nativeHeapAfterMb.toFixed(1)} MB
                </Text>
                <Text style={[styles.label, { color: theme.colors.text, marginTop: 8 }]}>
                  Raw CTC Transcript:
                </Text>
                <Text style={[styles.arabicOut, { color: theme.colors.text }]}>
                  {transcriptResult.rawText || '(empty output)'}
                </Text>

                {matchOutcome?.bestMatch ? (
                  <>
                    <Text style={[styles.label, { color: theme.colors.primary, marginTop: 8 }]}>
                      Best Quran DB Match ({matchOutcome.mode}): {matchOutcome.bestMatch.surahId}:{matchOutcome.bestMatch.ayahNumber} · score={matchOutcome.bestMatch.similarityScore} ({matchOutcome.bestMatch.matchedWordCount}/{matchOutcome.bestMatch.referenceWordCount} words)
                    </Text>
                    <Text style={[styles.arabicOut, { color: theme.colors.text }]}>
                      {matchOutcome.bestMatch.arabicUthmani}
                    </Text>
                    <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                      Textual Tajweed Cues (NOT acoustic verdict): {matchOutcome.textualTajweedCues.length} rules present in text
                    </Text>
                  </>
                ) : null}
              </View>
            ) : null}

            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Text style={[styles.cardTitle, { color: theme.colors.text }]}>
                Event Log
              </Text>
              {logs.map((entry, idx) => (
                <Text
                  key={`${idx}-${entry.slice(0, 12)}`}
                  style={[styles.mono, { color: theme.colors.textSecondary }]}
                >
                  {entry}
                </Text>
              ))}
            </View>
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 14,
    bottom: 78,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1.5,
    elevation: 5,
  },
  fabText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  modalRoot: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  sub: {
    fontSize: 11,
    marginTop: 2,
  },
  scrollContent: {
    padding: 14,
    gap: 12,
  },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  mono: {
    fontSize: 11,
    fontFamily: 'monospace',
  },
  arabicOut: {
    fontSize: 18,
    textAlign: 'right',
    lineHeight: 30,
    marginTop: 4,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  btn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 8,
    minHeight: 40,
    justifyContent: 'center',
  },
  btnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  btnTextDark: {
    color: '#1A1A1A',
    fontSize: 12,
    fontWeight: '600',
  },
  fileChip: {
    borderWidth: 1,
    borderColor: '#D0D5DD',
    borderRadius: 8,
    padding: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 120,
    fontSize: 12,
  },
});
