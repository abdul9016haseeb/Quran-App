import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  useAppTheme,
  usePreferences,
} from '../../app/providers/PreferencesProvider';
import { AppText } from '../../components/ui/AppText';
import { EmptyState } from '../../components/ui/EmptyState';
import { IconButton } from '../../components/ui/IconButton';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SampleBadge } from '../../components/ui/SampleBadge';
import { Screen } from '../../components/ui/Screen';
import { getPlaceholderAyahs } from '../../data/mock/sampleAyahs';
import { findSurah, MOCK_SURAHS } from '../../data/mock/surahs';
import { useSurahAyahs } from '../../data/quranRepository';
import type { RootStackParamList } from '../../navigation/types';
import type { AppTheme } from '../../theme/tokens';
import { MistakesSheet } from './MistakesSheet';
import { RecitationDock } from './RecitationDock';
import {
  buildDemoMistakePreview,
  decoderHypothesisToMistakeCards,
  demoWordDurationMs,
  formatSessionTimestamp,
  matchContinuousAyahStream,
  splitArabicWords,
  type ContinuousAyahRef,
  type RecitationMistakeItem,
  type RecitationMode,
  type RecitationPhase,
  type RecitationSessionRecord,
  type ReferenceWordUnits,
} from './recitationLogic';
import { RecitationMushafView } from './RecitationMushafView';
import { RecitationSettingsSheet } from './RecitationSettingsSheet';
import { SurahAyahPickerModal } from './SurahAyahPickerModal';
import {
  isDevMicCaptureAvailable,
  useRecitationSession,
} from './useRecitationSession';
import { VoiceSearchSheet } from './VoiceSearchSheet';

interface RecitationExperienceProps {
  surahId: number;
  initialAyahNumber?: number;
}

const REFERENCE_BATCH_SIZE = 8;
const PREFETCH_AHEAD_THRESHOLD = 3;

function isMultiAyahDecoderHypothesis(
  hyp:
    | { decodedUnitCount: number; referenceUnitCount: number }
    | null
    | undefined,
): boolean {
  if (!hyp) return false;
  return hyp.decodedUnitCount > Math.max(20, hyp.referenceUnitCount * 1.5);
}

function isPartialDecoderHypothesis(
  hyp:
    | {
        decodedUnitCount: number;
        referenceUnitCount: number;
        substitutions: number;
        insertions: number;
      }
    | null
    | undefined,
): boolean {
  if (!hyp || hyp.referenceUnitCount <= 0) return false;
  return (
    hyp.substitutions === 0 &&
    hyp.insertions === 0 &&
    hyp.decodedUnitCount < hyp.referenceUnitCount * 0.4
  );
}

interface RecitationToolbarProps {
  theme: AppTheme;
  surahNameTamil: string;
  surahId: number;
  displayedAyahNumber: number;
  completedCount: number;
  onOpenReader: () => void;
  onOpenSearch: () => void;
  onOpenPicker: () => void;
  onOpenSettings: () => void;
}

const RecitationToolbar = React.memo(function RecitationToolbar({
  theme,
  surahNameTamil,
  surahId,
  displayedAyahNumber,
  completedCount,
  onOpenReader,
  onOpenSearch,
  onOpenPicker,
  onOpenSettings,
}: RecitationToolbarProps) {
  return (
    <>
      {/* Tarteel-style minimal Mushaf toolbar */}
      <View
        style={[
          styles.toolbar,
          {
            backgroundColor: theme.colors.surface,
            borderBottomColor: theme.colors.divider,
            paddingHorizontal: theme.spacing.sm,
          },
        ]}
      >
        <View style={styles.toolbarLeft}>
          <IconButton
            name="book-outline"
            label="வாசிப்பில் திற"
            onPress={() => onOpenReader()}
          />
          <IconButton
            name="search-outline"
            label="குரல் தேடல்"
            onPress={onOpenSearch}
          />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="அத்தியாயம் மற்றும் வசனத்தைத் தேர்ந்தெடு"
          onPress={onOpenPicker}
          style={styles.toolbarCenter}
        >
          <View style={styles.titleRow}>
            <AppText
              variant="bodySmall"
              color={theme.colors.text}
              numberOfLines={1}
              style={{ fontFamily: theme.fonts.tamilSemiBold }}
            >
              {surahNameTamil}
            </AppText>
            <Ionicons
              name="chevron-expand-outline"
              size={15}
              color={theme.colors.textMuted}
              style={{ marginLeft: theme.spacing.xs }}
            />
          </View>
          <AppText
            variant="label"
            color={theme.colors.textMuted}
            numberOfLines={1}
          >
            அத் {surahId} · வசனம் {displayedAyahNumber}
            {completedCount > 0 ? ` · ${completedCount} முடிந்தது` : ''}
          </AppText>
        </Pressable>

        <View style={styles.toolbarRight}>
          <IconButton
            name="settings-outline"
            label="ஓதல் அமைப்புகள்"
            onPress={onOpenSettings}
          />
        </View>
      </View>
    </>
  );
});

export function RecitationExperience({
  surahId,
  initialAyahNumber,
}: RecitationExperienceProps) {
  const theme = useAppTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const {
    arabicFontSize,
    setArabicFontSize,
    recitationSettings: settings,
    setRecitationSettings: setSettings,
  } = usePreferences();

  const routeKey = `${surahId}:${initialAyahNumber ?? 'none'}`;
  const [overrideSelection, setOverrideSelection] = useState<{
    routeKey: string;
    surahId: number;
    ayahNumber?: number;
  } | null>(null);
  const [userAyahChoice, setUserAyahChoice] = useState<{
    routeKey: string;
    index: number;
  } | null>(null);

  const activeSelection =
    overrideSelection?.routeKey === routeKey ? overrideSelection : null;
  const selectedSurahId = activeSelection?.surahId ?? surahId;
  const selectedTargetAyah =
    activeSelection != null ? activeSelection.ayahNumber : initialAyahNumber;

  const fallbackSurah = MOCK_SURAHS[0];
  const resolvedSurah = findSurah(selectedSurahId) ?? fallbackSurah;
  const resolvedSurahId = resolvedSurah?.id ?? 1;

  const { ayahs: dbAyahs } = useSurahAyahs(resolvedSurahId);
  const placeholderAyahs = useMemo(
    () => (resolvedSurah ? getPlaceholderAyahs(resolvedSurah) : []),
    [resolvedSurah],
  );
  const ayahs = dbAyahs.length > 0 ? dbAyahs : placeholderAyahs;

  const safeAyahIndex = useMemo(() => {
    if (ayahs.length === 0) return 0;
    const explicit =
      userAyahChoice?.routeKey === routeKey ? userAyahChoice.index : null;
    if (explicit != null) {
      return Math.min(Math.max(explicit, 0), ayahs.length - 1);
    }
    if (typeof selectedTargetAyah === 'number') {
      const found = ayahs.findIndex(
        (item) => item.ayahNumber === selectedTargetAyah,
      );
      if (found >= 0) return found;
    }
    return 0;
  }, [ayahs, routeKey, selectedTargetAyah, userAyahChoice]);

  const [mode, setMode] = useState<RecitationMode>(
    isDevMicCaptureAvailable ? 'mic' : 'demo',
  );
  const [hideVerses, setHideVerses] = useState(settings.hideVersesOnStart);
  const [peekedWordCount, setPeekedWordCount] = useState(0);
  const [revealedAyahNumbers, setRevealedAyahNumbers] = useState<Set<number>>(
    () => new Set(),
  );

  // Demo playback state (strictly isolated from real mic capture).
  const [demoPhase, setDemoPhase] = useState<RecitationPhase>('idle');
  const [demoWordCount, setDemoWordCount] = useState(0);
  const [demoElapsedSec, setDemoElapsedSec] = useState(0);

  const [mistakes, setMistakes] = useState<RecitationMistakeItem[]>([]);
  const [history, setHistory] = useState<RecitationSessionRecord[]>([]);

  const [mistakesOpen, setMistakesOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const session = useRecitationSession();
  const micAvailable = isDevMicCaptureAvailable && session.available;
  const autoPrepareAttemptedRef = useRef(false);
  const {
    engineStatus: sessionEngineStatus,
    handlePrepareModel: sessionPrepareModel,
    isListening: sessionIsListening,
    modelReady: sessionModelReady,
    preparingModel: sessionPreparingModel,
    referenceDownloaded: sessionReferenceDownloaded,
    loadReferenceRange,
  } = session;

  const isModelPreparing =
    sessionPreparingModel ||
    sessionEngineStatus?.state === 'initializing' ||
    sessionEngineStatus?.state === 'downloading';

  // Lazily auto-prepare the on-device model ONCE per entry into Recitation mode
  // (never at app startup, never looping on failure, and never auto-fetching the
  // reference pack which remains explicit user consent).
  useEffect(() => {
    if (
      mode !== 'mic' ||
      !micAvailable ||
      sessionEngineStatus == null ||
      !sessionEngineStatus.keyConfigured ||
      sessionModelReady ||
      isModelPreparing ||
      sessionIsListening ||
      autoPrepareAttemptedRef.current
    ) {
      return;
    }
    autoPrepareAttemptedRef.current = true;
    void sessionPrepareModel();
  }, [
    isModelPreparing,
    micAvailable,
    mode,
    sessionEngineStatus,
    sessionIsListening,
    sessionModelReady,
    sessionPrepareModel,
  ]);

  const ayah = ayahs[safeAyahIndex];
  const words = useMemo(
    () => (ayah ? splitArabicWords(ayah.arabic) : []),
    [ayah],
  );

  // Demo word-by-word timer (NEVER runs in real mic mode).
  useEffect(() => {
    if (mode !== 'demo' || demoPhase !== 'listening') return;
    const word = words[demoWordCount];
    if (word == null) return;
    const isLastWord = demoWordCount >= words.length - 1;
    const timer = setTimeout(() => {
      setDemoWordCount((count) => Math.min(count + 1, words.length));
      if (isLastWord) {
        setDemoPhase('completed');
        if (ayah && settings.detectMistakes) {
          const demoItems = buildDemoMistakePreview(
            resolvedSurahId,
            ayah.ayahNumber,
            ayah.arabic,
          );
          if (demoItems.length > 0) {
            setMistakes(demoItems);
            setHistory((prev) => [
              {
                id: `demo-sess-${Date.now()}`,
                surahId: resolvedSurahId,
                surahNameTamil: resolvedSurah?.nameTamil ?? '',
                startAyah: ayah.ayahNumber,
                endAyah: ayah.ayahNumber,
                startedAtLabel: formatSessionTimestamp(),
                durationSec: Math.max(1, demoElapsedSec),
                source: 'demo',
                mistakes: demoItems,
              },
              ...prev,
            ]);
          }
        }
      }
    }, demoWordDurationMs(word));
    return () => clearTimeout(timer);
  }, [
    ayah,
    demoElapsedSec,
    demoPhase,
    demoWordCount,
    mode,
    resolvedSurah?.nameTamil,
    resolvedSurahId,
    settings.detectMistakes,
    words,
  ]);

  useEffect(() => {
    if (mode !== 'demo' || demoPhase !== 'listening') return;
    const timer = setInterval(() => {
      setDemoElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [demoPhase, mode]);

  const effectivePhase: RecitationPhase =
    mode === 'mic'
      ? session.isListening
        ? 'listening'
        : session.lastCompletedTake != null
          ? 'completed'
          : 'idle'
      : demoPhase;

  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const [takeAnchorAyahIndex, setTakeAnchorAyahIndex] = useState<number | null>(
    null,
  );
  const [completedLedger, setCompletedLedger] = useState<{
    completedAyahNumbers: number[];
    skippedAyahNumbers: number[];
    mismatchedWordsByAyah: Record<number, number[]>;
    mismatchSeveritiesByAyah: Record<number, Record<number, 'minor' | 'major'>>;
    prevAyahEndsWithTanweenIwad: boolean;
  }>({
    completedAyahNumbers: [],
    skippedAyahNumbers: [],
    mismatchedWordsByAyah: {},
    mismatchSeveritiesByAyah: {},
    prevAyahEndsWithTanweenIwad: false,
  });
  const rotateInFlightRef = useRef(false);
  const lastRotatedAyahRef = useRef<number | null>(null);
  const surahLogEntriesRef = useRef<string[]>([]);
  const [refWindowState, setRefWindowState] = useState<{
    anchorKey: string;
    loadedEndIndex: number;
    byAyah: Record<number, ReferenceWordUnits[]>;
  } | null>(null);

  const anchorAyahIndex =
    mode === 'mic' &&
    takeAnchorAyahIndex != null &&
    (session.isListening ||
      session.settledTokenIds.length > 0 ||
      session.lastCompletedTake != null)
      ? Math.min(Math.max(takeAnchorAyahIndex, 0), Math.max(ayahs.length - 1, 0))
      : safeAyahIndex;

  const anchorAyah = ayahs[anchorAyahIndex];
  const anchorAyahNumber = anchorAyah?.ayahNumber ?? null;
  const anchorKey =
    anchorAyahNumber != null ? `${resolvedSurahId}:${anchorAyahNumber}` : '';

  const initialEndIndex = Math.min(
    Math.max(ayahs.length - 1, 0),
    anchorAyahIndex + REFERENCE_BATCH_SIZE - 1,
  );
  const loadedEndIndex =
    refWindowState?.anchorKey === anchorKey
      ? refWindowState.loadedEndIndex
      : -1;

  // Initial window load for the anchored ayah (up to REFERENCE_BATCH_SIZE ayahs).
  useEffect(() => {
    if (
      mode !== 'mic' ||
      !micAvailable ||
      !sessionModelReady ||
      !sessionReferenceDownloaded ||
      anchorAyahNumber == null ||
      loadedEndIndex >= initialEndIndex
    ) {
      return;
    }
    const endAyahNum = ayahs[initialEndIndex]?.ayahNumber ?? anchorAyahNumber;
    let cancelled = false;
    void loadReferenceRange(
      resolvedSurahId,
      anchorAyahNumber,
      endAyahNum,
    ).then((loadedByAyah) => {
      if (cancelled || Object.keys(loadedByAyah).length === 0) return;
      setRefWindowState((prev) => {
        if (prev?.anchorKey === anchorKey) {
          return {
            anchorKey,
            loadedEndIndex: Math.max(prev.loadedEndIndex, initialEndIndex),
            byAyah: { ...prev.byAyah, ...loadedByAyah },
          };
        }
        return {
          anchorKey,
          loadedEndIndex: initialEndIndex,
          byAyah: loadedByAyah,
        };
      });
    });
    return () => {
      cancelled = true;
    };
  }, [
    anchorAyahNumber,
    anchorKey,
    ayahs,
    initialEndIndex,
    loadReferenceRange,
    loadedEndIndex,
    micAvailable,
    mode,
    resolvedSurahId,
    sessionModelReady,
    sessionReferenceDownloaded,
  ]);

  const consecutiveAyahRefs = useMemo<ContinuousAyahRef[]>(() => {
    if (mode !== 'mic' || refWindowState?.anchorKey !== anchorKey) {
      return [];
    }
    const refs: ContinuousAyahRef[] = [];
    for (let idx = anchorAyahIndex; idx < ayahs.length; idx += 1) {
      const candidate = ayahs[idx];
      if (!candidate) break;
      const units = refWindowState.byAyah[candidate.ayahNumber];
      if (!units) break;
      refs.push({
        ayahNumber: candidate.ayahNumber,
        mushafWordCount: splitArabicWords(candidate.arabic).length,
        referenceWords: units,
      });
    }
    return refs;
  }, [anchorAyahIndex, anchorKey, ayahs, mode, refWindowState]);

  const continuousMatch = useMemo(
    () =>
      mode === 'mic'
        ? matchContinuousAyahStream(
            consecutiveAyahRefs,
            session.settledTokenIds,
            session.blankTokenId,
            session.wordBarTokenId,
            {
              prevAyahEndsWithTanweenIwad:
                completedLedger.prevAyahEndsWithTanweenIwad,
            },
          )
        : null,
    [
      completedLedger.prevAyahEndsWithTanweenIwad,
      consecutiveAyahRefs,
      mode,
      session.blankTokenId,
      session.settledTokenIds,
      session.wordBarTokenId,
    ],
  );

  // Silent per-ayah session rotation: gives every subsequent ayah a clean encoder
  // state (matching cold-start accuracy on 76:4 and 77:48) with zero dropped audio.
  useEffect(() => {
    if (
      mode !== 'mic' ||
      !session.isListening ||
      continuousMatch == null ||
      continuousMatch.completedAyahNumbers.length === 0 ||
      continuousMatch.activeOffset <= 0 ||
      rotateInFlightRef.current
    ) {
      return;
    }
    const lastDoneAyah =
      continuousMatch.completedAyahNumbers[
        continuousMatch.completedAyahNumbers.length - 1
      ];
    if (lastDoneAyah == null || lastRotatedAyahRef.current === lastDoneAyah) {
      return;
    }
    const cutIdx = continuousMatch.lastCompletedEndAcousticIndex;
    if (cutIdx == null || cutIdx <= 0) {
      return;
    }
    const cutLastMs = session.settledAcousticLastMs[cutIdx - 1];
    if (cutLastMs == null) {
      return;
    }
    const nextAnchorIdx = Math.min(
      ayahs.length - 1,
      anchorAyahIndex + continuousMatch.activeOffset,
    );
    if (nextAnchorIdx <= anchorAyahIndex) {
      return;
    }

    rotateInFlightRef.current = true;
    lastRotatedAyahRef.current = lastDoneAyah;
    const cutMs = cutLastMs + 40;
    const snapshotDone = continuousMatch.completedAyahNumbers;
    const snapshotSkipped = continuousMatch.skippedAyahNumbers;
    const snapshotMismatches = continuousMatch.mismatchedWordsByAyah;
    const snapshotSeverities = continuousMatch.mismatchSeveritiesByAyah;
    const endedWithTanween = continuousMatch.lastCompletedEndedWithTanweenIwad;
    const segmentTokens = session.settledTokenIds.slice();
    const segmentText = session.lastText;
    const segmentIdx = session.segmentIndex;
    const activeTake = session.activeTakeId;

    void session.handleRotateSession(cutMs).then((rotated) => {
      rotateInFlightRef.current = false;
      if (!rotated) return;
      const recordedAt = new Date().toISOString();
      for (const ayahNum of snapshotSkipped) {
        surahLogEntriesRef.current.push(
          JSON.stringify({
            surah: resolvedSurahId,
            ayah: ayahNum,
            status: 'skipped',
            mismatchedWords: snapshotMismatches[ayahNum] ?? [],
            severities: snapshotSeverities[ayahNum] ?? {},
            decodedTokenIds: segmentTokens,
            decodedText: segmentText,
            segmentIndex: segmentIdx,
            cutMs,
            takeId: activeTake,
            recordedAt,
          }),
        );
      }
      for (const ayahNum of snapshotDone) {
        const flagged = snapshotMismatches[ayahNum] ?? [];
        surahLogEntriesRef.current.push(
          JSON.stringify({
            surah: resolvedSurahId,
            ayah: ayahNum,
            status: flagged.length > 0 ? 'completed_with_mismatch' : 'completed',
            mismatchedWords: flagged,
            severities: snapshotSeverities[ayahNum] ?? {},
            decodedTokenIds: segmentTokens,
            decodedText: segmentText,
            segmentIndex: segmentIdx,
            cutMs,
            takeId: activeTake,
            recordedAt,
          }),
        );
      }
      setCompletedLedger((prev) => ({
        completedAyahNumbers: Array.from(
          new Set([...prev.completedAyahNumbers, ...snapshotDone]),
        ),
        skippedAyahNumbers: Array.from(
          new Set([...prev.skippedAyahNumbers, ...snapshotSkipped]),
        ),
        mismatchedWordsByAyah: {
          ...prev.mismatchedWordsByAyah,
          ...snapshotMismatches,
        },
        mismatchSeveritiesByAyah: {
          ...prev.mismatchSeveritiesByAyah,
          ...snapshotSeverities,
        },
        prevAyahEndsWithTanweenIwad: endedWithTanween,
      }));
      setTakeAnchorAyahIndex(nextAnchorIdx);
      setUserAyahChoice({ routeKey, index: nextAnchorIdx });
    });
  }, [
    anchorAyahIndex,
    ayahs.length,
    continuousMatch,
    mode,
    resolvedSurahId,
    routeKey,
    session,
  ]);

  const continuousMatchRef = useRef(continuousMatch);
  useEffect(() => {
    continuousMatchRef.current = continuousMatch;
  }, [continuousMatch]);

  const mergedMismatchedWordsByAyah = useMemo(
    () => ({
      ...completedLedger.mismatchedWordsByAyah,
      ...(continuousMatch?.mismatchedWordsByAyah ?? {}),
    }),
    [completedLedger.mismatchedWordsByAyah, continuousMatch?.mismatchedWordsByAyah],
  );
  const mergedMismatchSeveritiesByAyah = useMemo(
    () => ({
      ...completedLedger.mismatchSeveritiesByAyah,
      ...(continuousMatch?.mismatchSeveritiesByAyah ?? {}),
    }),
    [
      completedLedger.mismatchSeveritiesByAyah,
      continuousMatch?.mismatchSeveritiesByAyah,
    ],
  );

  const liveMatch = continuousMatch?.activeMatch ?? null;
  const completedAyahNumberSet = useMemo(
    () =>
      new Set([
        ...completedLedger.completedAyahNumbers,
        ...(continuousMatch?.completedAyahNumbers ?? []),
      ]),
    [completedLedger.completedAyahNumbers, continuousMatch?.completedAyahNumbers],
  );
  const skippedAyahNumberSet = useMemo(
    () =>
      new Set([
        ...completedLedger.skippedAyahNumbers,
        ...(continuousMatch?.skippedAyahNumbers ?? []),
      ]),
    [completedLedger.skippedAyahNumbers, continuousMatch?.skippedAyahNumbers],
  );
  const liveMatchedWordSet = useMemo(
    () => new Set(liveMatch?.matchedWordIndices ?? []),
    [liveMatch?.matchedWordIndices],
  );
  const liveMismatchedWordSet = useMemo(
    () => new Set(liveMatch?.mismatchedWordIndices ?? []),
    [liveMatch?.mismatchedWordIndices],
  );

  // Automatically advance the displayed Mushaf ayah as consecutive ayahs match.
  const displayedAyahIndex =
    mode === 'mic' &&
    continuousMatch != null &&
    consecutiveAyahRefs.length > 0 &&
    session.settledTokenIds.length > 0
      ? Math.min(
          ayahs.length - 1,
          anchorAyahIndex + continuousMatch.activeOffset,
        )
      : safeAyahIndex;
  const displayedAyah = ayahs[displayedAyahIndex] ?? ayah;
  const displayedWords = useMemo(
    () => (displayedAyah ? splitArabicWords(displayedAyah.arabic) : []),
    [displayedAyah],
  );

  // Rolling prefetch: extend by +REFERENCE_BATCH_SIZE whenever tracking nears the window end.
  useEffect(() => {
    if (
      mode !== 'mic' ||
      !micAvailable ||
      !sessionModelReady ||
      !sessionReferenceDownloaded ||
      loadedEndIndex < 0 ||
      loadedEndIndex >= ayahs.length - 1 ||
      displayedAyahIndex < loadedEndIndex - PREFETCH_AHEAD_THRESHOLD
    ) {
      return;
    }
    const nextStartIndex = loadedEndIndex + 1;
    const nextEndIndex = Math.min(
      ayahs.length - 1,
      nextStartIndex + REFERENCE_BATCH_SIZE - 1,
    );
    const startAyahNum = ayahs[nextStartIndex]?.ayahNumber;
    const endAyahNum = ayahs[nextEndIndex]?.ayahNumber;
    if (startAyahNum == null || endAyahNum == null) {
      return;
    }
    let cancelled = false;
    void loadReferenceRange(resolvedSurahId, startAyahNum, endAyahNum).then(
      (loadedByAyah) => {
        if (cancelled || Object.keys(loadedByAyah).length === 0) return;
        setRefWindowState((prev) => {
          if (prev?.anchorKey !== anchorKey) return prev;
          return {
            anchorKey,
            loadedEndIndex: Math.max(prev.loadedEndIndex, nextEndIndex),
            byAyah: { ...prev.byAyah, ...loadedByAyah },
          };
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [
    anchorKey,
    ayahs,
    displayedAyahIndex,
    loadReferenceRange,
    loadedEndIndex,
    micAvailable,
    mode,
    resolvedSurahId,
    sessionModelReady,
    sessionReferenceDownloaded,
  ]);

  const activeMistakeCount = useMemo(
    () => mistakes.filter((m) => !m.hidden).length,
    [mistakes],
  );

  const resetAyahTransientState = useCallback(() => {
    setDemoWordCount(0);
    setDemoPhase('idle');
    setDemoElapsedSec(0);
    setPeekedWordCount(0);
    setMistakes([]);
    setTakeAnchorAyahIndex(null);
    setCompletedLedger({
      completedAyahNumbers: [],
      skippedAyahNumbers: [],
      mismatchedWordsByAyah: {},
      mismatchSeveritiesByAyah: {},
      prevAyahEndsWithTanweenIwad: false,
    });
    rotateInFlightRef.current = false;
    lastRotatedAyahRef.current = null;
    setRevealedAyahNumbers(new Set());
    if (settings.hideVersesOnStart) {
      setHideVerses(true);
    }
  }, [settings.hideVersesOnStart]);

  const snapshotLiveMatchesToLedger = useCallback(() => {
    const match = continuousMatchRef.current;
    if (match == null) return;
    if (
      match.completedAyahNumbers.length === 0 &&
      match.skippedAyahNumbers.length === 0 &&
      Object.keys(match.mismatchedWordsByAyah).length === 0
    ) {
      return;
    }
    setCompletedLedger((prev) => ({
      completedAyahNumbers: Array.from(
        new Set([
          ...prev.completedAyahNumbers,
          ...match.completedAyahNumbers,
        ]),
      ),
      skippedAyahNumbers: Array.from(
        new Set([
          ...prev.skippedAyahNumbers,
          ...match.skippedAyahNumbers,
        ]),
      ),
      mismatchedWordsByAyah: {
        ...prev.mismatchedWordsByAyah,
        ...match.mismatchedWordsByAyah,
      },
      mismatchSeveritiesByAyah: {
        ...prev.mismatchSeveritiesByAyah,
        ...match.mismatchSeveritiesByAyah,
      },
      prevAyahEndsWithTanweenIwad: prev.prevAyahEndsWithTanweenIwad,
    }));
  }, []);

  const goToSurahAndAyah = useCallback(
    (nextSurahId: number, nextAyahNumber: number) => {
      const switchingSurah = nextSurahId !== resolvedSurahId;
      if (session.isListening) {
        void session.handleCancelMic();
      } else if (!switchingSurah) {
        snapshotLiveMatchesToLedger();
      }
      session.clearTakeState();
      setOverrideSelection({
        routeKey,
        surahId: nextSurahId,
        ayahNumber: nextAyahNumber,
      });
      if (!switchingSurah) {
        const idx = ayahs.findIndex((item) => item.ayahNumber === nextAyahNumber);
        setUserAyahChoice(idx >= 0 ? { routeKey, index: idx } : null);
      } else {
        setUserAyahChoice(null);
      }
      if (switchingSurah || session.isListening) {
        surahLogEntriesRef.current = [];
        resetAyahTransientState();
      } else {
        setDemoWordCount(0);
        setDemoPhase('idle');
        setDemoElapsedSec(0);
        setPeekedWordCount(0);
        setTakeAnchorAyahIndex(null);
        rotateInFlightRef.current = false;
        lastRotatedAyahRef.current = null;
      }
    },
    [
      ayahs,
      resetAyahTransientState,
      resolvedSurahId,
      routeKey,
      session,
      snapshotLiveMatchesToLedger,
    ],
  );

  const selectAyahIndex = useCallback(
    (nextIndex: number) => {
      if (nextIndex < 0 || nextIndex >= ayahs.length) {
        return;
      }
      const currentSession = sessionRef.current;
      if (currentSession.isListening) {
        void currentSession.handleCancelMic();
        currentSession.clearTakeState();
        setUserAyahChoice({ routeKey, index: nextIndex });
        resetAyahTransientState();
        return;
      }
      // Preserve previous take's red/amber markers when tapping a verse while stopped;
      // they clear only when starting a new recording or switching surahs.
      snapshotLiveMatchesToLedger();
      currentSession.clearTakeState();
      setUserAyahChoice({ routeKey, index: nextIndex });
      setDemoWordCount(0);
      setDemoPhase('idle');
      setDemoElapsedSec(0);
      setPeekedWordCount(0);
      setTakeAnchorAyahIndex(null);
      rotateInFlightRef.current = false;
      lastRotatedAyahRef.current = null;
    },
    [
      ayahs.length,
      resetAyahTransientState,
      routeKey,
      snapshotLiveMatchesToLedger,
    ],
  );

  const handleModeChange = useCallback(
    (nextMode: RecitationMode) => {
      if (nextMode === 'mic' && !micAvailable) {
        return;
      }
      if (nextMode !== mode) {
        if (session.isListening) {
          void session.handleCancelMic();
        }
        setDemoPhase('idle');
        setDemoWordCount(0);
        setDemoElapsedSec(0);
        setMistakes([]);
        setMode(nextMode);
      }
    },
    [micAvailable, mode, session],
  );

  const handleMicPress = useCallback(() => {
    const currentSession = sessionRef.current;
    if (mode === 'mic') {
      if (currentSession.isListening) {
        void currentSession.handleStopMic();
      } else if (isModelPreparing) {
        return;
      } else if (currentSession.modelReady) {
        // Resume from the verse where recitation actually stopped (`displayedAyahIndex`),
        // not the earlier starting anchor (`safeAyahIndex`).
        const resumeIndex = displayedAyahIndex;
        setMistakes([]);
        setUserAyahChoice({ routeKey, index: resumeIndex });
        setTakeAnchorAyahIndex(resumeIndex);
        setCompletedLedger({
          completedAyahNumbers: [],
          skippedAyahNumbers: [],
          mismatchedWordsByAyah: {},
          mismatchSeveritiesByAyah: {},
          prevAyahEndsWithTanweenIwad: false,
        });
        rotateInFlightRef.current = false;
        lastRotatedAyahRef.current = null;
        surahLogEntriesRef.current = [];
        void currentSession.handleStartMic(
          settings.autoStopOnSilence ? 2000 : undefined,
          { useManagedMic: true },
        );
      } else if (sessionEngineStatus?.keyConfigured === false) {
        setSettingsOpen(true);
      } else {
        void currentSession.handlePrepareModel();
      }
      return;
    }

    if (demoPhase === 'listening') {
      setDemoPhase('paused');
      return;
    }
    if (demoPhase === 'paused') {
      setDemoPhase(words.length === 0 ? 'completed' : 'listening');
      return;
    }
    setDemoWordCount(0);
    setDemoElapsedSec(0);
    setMistakes([]);
    setDemoPhase(words.length === 0 ? 'completed' : 'listening');
  }, [demoPhase, displayedAyahIndex, isModelPreparing, mode, routeKey, sessionEngineStatus?.keyConfigured, settings.autoStopOnSilence, words.length]);

  const handleCancel = useCallback(() => {
    const currentSession = sessionRef.current;
    if (mode === 'mic') {
      setTakeAnchorAyahIndex(null);
      setCompletedLedger({
        completedAyahNumbers: [],
        skippedAyahNumbers: [],
        mismatchedWordsByAyah: {},
        mismatchSeveritiesByAyah: {},
        prevAyahEndsWithTanweenIwad: false,
      });
      rotateInFlightRef.current = false;
      lastRotatedAyahRef.current = null;
      void currentSession.handleCancelMic();
    } else {
      setDemoPhase('idle');
      setDemoWordCount(0);
      setDemoElapsedSec(0);
    }
  }, [mode]);

  const handleSaveCopyWithSessionLog = useCallback(() => {
    const lines = [...surahLogEntriesRef.current];
    if (continuousMatch != null && (session.settledTokenIds.length > 0 || session.lastText.length > 0)) {
      const recordedAt = new Date().toISOString();
      const activeAyahNum = displayedAyah?.ayahNumber ?? anchorAyah?.ayahNumber ?? null;
      const doneSet = new Set(continuousMatch.completedAyahNumbers);
      const skippedSet = new Set(continuousMatch.skippedAyahNumbers);
      for (const ayahNum of continuousMatch.skippedAyahNumbers) {
        lines.push(
          JSON.stringify({
            surah: resolvedSurahId,
            ayah: ayahNum,
            status: 'skipped',
            mismatchedWords: continuousMatch.mismatchedWordsByAyah[ayahNum] ?? [],
            severities: continuousMatch.mismatchSeveritiesByAyah[ayahNum] ?? {},
            decodedTokenIds: session.settledTokenIds,
            decodedText: session.lastText,
            segmentIndex: session.segmentIndex,
            takeId: session.lastCompletedTakeId ?? session.activeTakeId,
            recordedAt,
          }),
        );
      }
      for (const ayahNum of continuousMatch.completedAyahNumbers) {
        const flagged = continuousMatch.mismatchedWordsByAyah[ayahNum] ?? [];
        lines.push(
          JSON.stringify({
            surah: resolvedSurahId,
            ayah: ayahNum,
            status: flagged.length > 0 ? 'completed_with_mismatch' : 'completed',
            mismatchedWords: flagged,
            severities: continuousMatch.mismatchSeveritiesByAyah[ayahNum] ?? {},
            decodedTokenIds: session.settledTokenIds,
            decodedText: session.lastText,
            segmentIndex: session.segmentIndex,
            takeId: session.lastCompletedTakeId ?? session.activeTakeId,
            recordedAt,
          }),
        );
      }
      if (
        activeAyahNum != null &&
        !doneSet.has(activeAyahNum) &&
        !skippedSet.has(activeAyahNum)
      ) {
        const flagged = continuousMatch.mismatchedWordsByAyah[activeAyahNum] ?? [];
        lines.push(
          JSON.stringify({
            surah: resolvedSurahId,
            ayah: activeAyahNum,
            status: flagged.length > 0 ? 'partial_with_mismatch' : 'partial',
            mismatchedWords: flagged,
            severities: continuousMatch.mismatchSeveritiesByAyah[activeAyahNum] ?? {},
            decodedTokenIds: session.settledTokenIds,
            decodedText: session.lastText,
            segmentIndex: session.segmentIndex,
            takeId: session.lastCompletedTakeId ?? session.activeTakeId,
            recordedAt,
          }),
        );
      }
    }
    void session.handleSaveCopy(lines);
  }, [anchorAyah?.ayahNumber, continuousMatch, displayedAyah?.ayahNumber, resolvedSurahId, session]);

  const handleAnalyze = useCallback(async () => {
    const targetAyah = anchorAyah ?? ayah;
    if (!targetAyah) return;
    const res = await session.handleAnalyzeTake(resolvedSurahId, targetAyah.ayahNumber);
    if (!res) return;
    const skipMistakeCards =
      isMultiAyahDecoderHypothesis(res.decoderHypothesis) ||
      isPartialDecoderHypothesis(res.decoderHypothesis);
    const cards =
      settings.detectMistakes && !skipMistakeCards
        ? decoderHypothesisToMistakeCards(res, targetAyah.arabic)
        : [];
    setMistakes(cards);
    setHistory((prev) => [
      {
        id: res.recordId,
        surahId: res.surah,
        surahNameTamil: resolvedSurah?.nameTamil ?? '',
        startAyah: res.ayah,
        endAyah: res.ayah,
        startedAtLabel: formatSessionTimestamp(),
        durationSec: Math.round((res.frameCount * res.frameMs) / 1000),
        source: 'decoder',
        recordId: res.recordId,
        takeKey: res.takeKey,
        sessionId: res.sessionId,
        exactMatch: res.decoderHypothesis?.exactMatch,
        ambiguousAlignment: res.decoderHypothesis?.ambiguousAlignment,
        editDistance: res.decoderHypothesis?.editDistance,
        mistakes: cards,
      },
      ...prev,
    ]);
  }, [anchorAyah, ayah, resolvedSurah?.nameTamil, resolvedSurahId, session, settings.detectMistakes]);

  const handleOpenReader = useCallback(
    (targetSurahId?: number, targetAyah?: number) => {
      navigation.navigate('SurahReader', {
        surahId: targetSurahId ?? resolvedSurahId,
        ayahNumber: targetAyah ?? ayah?.ayahNumber ?? 1,
      });
    },
    [ayah?.ayahNumber, navigation, resolvedSurahId],
  );

  const handleOpenMistakes = useCallback(() => {
    setMistakesOpen(true);
  }, []);

  const handleOpenSearch = useCallback(() => {
    setSearchOpen(true);
  }, []);

  const handleOpenSettings = useCallback(() => {
    setSettingsOpen(true);
  }, []);

  const handleOpenPicker = useCallback(() => {
    setPickerOpen(true);
  }, []);

  const handlePeekWord = useCallback(() => {
    if (!hideVerses) {
      setHideVerses(true);
      setPeekedWordCount(1);
      return;
    }
    setPeekedWordCount((prev) => Math.min(prev + 1, words.length));
  }, [hideVerses, words.length]);

  const handleRevealAyah = useCallback(() => {
    if (!ayah) return;
    setRevealedAyahNumbers((prev) => {
      const next = new Set(prev);
      next.add(ayah.ayahNumber);
      return next;
    });
    setPeekedWordCount(words.length);
  }, [ayah, words.length]);

  const handleToggleHideVerses = useCallback(() => {
    setHideVerses((prev) => {
      if (!prev) {
        setPeekedWordCount(0);
        setRevealedAyahNumbers(new Set());
      }
      return !prev;
    });
  }, []);

  const handleToggleHideMistake = useCallback((mistakeId: string) => {
    setMistakes((prev) =>
      prev.map((m) => (m.id === mistakeId ? { ...m, hidden: !m.hidden } : m)),
    );
  }, []);

  if (!ayah || !resolvedSurah) {
    return (
      <Screen>
        <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
        <EmptyState
          icon="book-outline"
          title="வசனங்கள் கிடைக்கவில்லை"
          description="தற்போது இந்த அத்தியாயத்தை ஏற்ற முடியவில்லை. மீண்டும் வாசிப்புப் பக்கத்திற்குச் செல்லவும்."
          actionLabel="திரும்பச் செல்"
          onAction={() => navigation.goBack()}
        />
      </Screen>
    );
  }

  const downloadPercent =
    sessionEngineStatus?.state === 'downloading' &&
    sessionEngineStatus.progressTotalBytes != null &&
    sessionEngineStatus.progressTotalBytes > 0 &&
    sessionEngineStatus.progressDoneBytes != null
      ? Math.min(
          100,
          Math.round(
            (sessionEngineStatus.progressDoneBytes /
              sessionEngineStatus.progressTotalBytes) *
              100,
          ),
        )
      : null;

  const statusText =
    mode === 'mic'
      ? session.analyzing
        ? 'பகுப்பாய்வு நடைபெறுகிறது…'
        : session.isListening
          ? session.speechActive
            ? `குரல் உணரப்படுகிறது · ${session.settledCount} அலகுகள்`
            : `கேட்கிறது… · ${session.settledCount} அலகுகள்`
          : isModelPreparing
            ? downloadPercent != null
              ? `மாதிரி பதிவிறக்குகிறது… (${downloadPercent}%)`
              : 'மாதிரி தயாராகிறது…'
            : session.error
              ? `பிழை (${session.error.code}): ${session.error.message}`
              : sessionEngineStatus?.keyConfigured === false
                ? 'QURANLAB_KEY கட்டமைக்கப்படவில்லை'
                : !session.modelReady
                  ? 'மாதிரி தயாராகவில்லை · மீண்டும் முயற்சிக்க மைக்கைத் தொடவும்'
                  : session.lastCompletedTake
                    ? `பதிவு முடிந்தது (takeId=${session.lastCompletedTake.takeId}) · பகுப்பாய்வுக்குத் தயார்`
                    : 'மைக் (R&D) தயார் · ஓதத் தொடங்கு'
      : demoPhase === 'idle'
        ? 'மாதிரி முன்னோட்டம்: தொடங்க மைக்கைத் தொடவும்'
        : demoPhase === 'listening'
          ? `மாதிரி ஓதல்… (${demoWordCount}/${words.length})`
          : demoPhase === 'paused'
            ? 'மாதிரி இடைநிறுத்தப்பட்டது'
            : 'மாதிரி முடிந்தது · பிழைகள் பட்டியலைப் பார்க்கவும்';

  const micLabel =
    mode === 'mic'
      ? session.isListening
        ? 'பதிவை நிறுத்து'
        : isModelPreparing
          ? 'மாதிரி தயாராகிறது…'
          : session.modelReady
            ? 'மைக் பதிவைத் தொடங்கு'
            : sessionEngineStatus?.keyConfigured === false
              ? 'மாதிரி அமைப்புகளைத் திற'
              : 'மாதிரியை மீண்டும் தயார் செய்'
      : demoPhase === 'listening'
        ? 'இடைநிறுத்து'
        : demoPhase === 'paused'
          ? 'ஓதலைத் தொடர்'
          : demoPhase === 'completed'
            ? 'மீண்டும் ஓது'
            : 'ஓதத் தொடங்கு';

  return (
    <Screen edges={['top', 'left', 'right']}>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />

      <RecitationToolbar
        theme={theme}
        surahNameTamil={resolvedSurah?.nameTamil ?? ''}
        surahId={resolvedSurahId}
        displayedAyahNumber={displayedAyah?.ayahNumber ?? ayah.ayahNumber}
        completedCount={completedAyahNumberSet.size}
        onOpenReader={handleOpenReader}
        onOpenSearch={handleOpenSearch}
        onOpenPicker={handleOpenPicker}
        onOpenSettings={handleOpenSettings}
      />

      {/* Honest mode indicator: Demo mode lives inside Settings in __DEV__ to avoid accidental taps */}
      {!micAvailable || mode === 'demo' ? (
        <View
          style={[
            styles.modeBar,
            {
              paddingHorizontal: theme.spacing.lg,
              paddingTop: theme.spacing.sm,
              paddingBottom: theme.spacing.xs,
            },
          ]}
        >
          <View style={styles.demoOnlyRow}>
            <SampleBadge label="ஓதல் UI மாதிரி" />
            <AppText
              variant="caption"
              color={theme.colors.textMuted}
              style={{ marginLeft: theme.spacing.sm, flex: 1 }}
            >
              {micAvailable
                ? 'மாதிரி முன்னோட்டம் செயலில் · மைக்கிற்கு ⚙ அமைப்புகளில் மாற்றவும்'
                : 'ஒலி அங்கீகாரம் Android பதிப்பில் மட்டுமே கிடைக்கும்'}
            </AppText>
          </View>
        </View>
      ) : null}

      {/* Full Mushaf recitation & Hifz memorisation canvas */}
      <View style={styles.canvas}>
        <RecitationMushafView
          surah={resolvedSurah}
          ayahs={ayahs}
          currentAyahIndex={displayedAyahIndex}
          mode={mode}
          phase={effectivePhase}
          demoWordCount={demoWordCount}
          hideVerses={hideVerses}
          peekedWordCount={peekedWordCount}
          revealedAyahNumbers={revealedAyahNumbers}
          arabicFontSize={arabicFontSize}
          mistakes={mistakes}
          onSelectAyah={selectAyahIndex}
          onPeekWord={handlePeekWord}
          onMistakePress={handleOpenMistakes}
          liveMatchedWordCount={liveMatch?.matchedWordCount ?? 0}
          liveMatchedWordIndices={liveMatchedWordSet}
          liveMismatchedWordIndices={liveMismatchedWordSet}
          liveMismatchSeverities={liveMatch?.wordMismatchSeverities}
          liveMismatchedWordsByAyah={mergedMismatchedWordsByAyah}
          liveMismatchSeveritiesByAyah={mergedMismatchSeveritiesByAyah}
          liveActiveWordIndex={liveMatch?.activeWordIndex ?? null}
          liveMismatchWordIndex={liveMatch?.mismatchWordIndex ?? null}
          liveWordCountAligned={liveMatch?.wordCountAligned ?? false}
          liveCompletedAyahNumbers={completedAyahNumberSet}
          liveSkippedAyahNumbers={skippedAyahNumberSet}
        />
      </View>

      {/* Live phonetic stream & reference-unit progress (real mic mode only) */}
      {mode === 'mic' &&
      (session.isListening || session.lastText.length > 0 || (liveMatch != null && liveMatch.decodedAcousticUnits > 0)) ? (
        <View
          testID="live-phonetic-strip"
          style={[
            styles.liveStrip,
            {
              backgroundColor: theme.colors.surface,
              borderTopColor: theme.colors.border,
              paddingHorizontal: theme.spacing.lg,
              paddingVertical: theme.spacing.sm,
            },
          ]}
        >
          <View style={styles.liveStripHeader}>
            <AppText variant="label" color={theme.colors.textMuted}>
              நேரடி ஒலி அலகுகள் (R&D)
            </AppText>
            {liveMatch && liveMatch.totalRefUnits > 0 ? (
              <AppText
                variant="label"
                color={
                  liveMatch.status === 'ayah_complete'
                    ? theme.colors.success
                    : liveMatch.status === 'mismatch' ||
                        liveMatch.status === 'ayah_complete_with_mismatch'
                      ? theme.colors.warning
                      : theme.colors.primary
                }
              >
                {liveMatch.matchedUnits}/{liveMatch.totalRefUnits} அலகுகள்
                {liveMatch.extraUnitsAfterAyah > 0
                  ? ` (+${liveMatch.extraUnitsAfterAyah})`
                  : ''}
              </AppText>
            ) : null}
          </View>

          {liveMatch && liveMatch.totalRefUnits > 0 ? (
            <View style={{ marginTop: theme.spacing.xs }}>
              <ProgressBar
                value={liveMatch.matchedUnits / liveMatch.totalRefUnits}
                height={4}
                color={
                  liveMatch.status === 'ayah_complete'
                    ? theme.colors.success
                    : liveMatch.status === 'mismatch' ||
                        liveMatch.status === 'ayah_complete_with_mismatch'
                      ? theme.colors.warning
                      : theme.colors.primary
                }
              />
            </View>
          ) : null}

          <AppText
            variant="arabicSmall"
            color={theme.colors.text}
            numberOfLines={2}
            style={{ marginTop: theme.spacing.xs }}
          >
            {session.lastText.length > 0 ? session.lastText : '…'}
          </AppText>

          {liveMatch?.status === 'ayah_complete' ||
          liveMatch?.status === 'ayah_complete_with_mismatch' ? (
            <View style={{ marginTop: theme.spacing.xxs, gap: theme.spacing.xs }}>
              <AppText
                variant="label"
                color={
                  liveMatch.status === 'ayah_complete'
                    ? theme.colors.success
                    : theme.colors.warning
                }
              >
                {liveMatch.status === 'ayah_complete_with_mismatch'
                  ? (() => {
                      const majors = liveMatch.mismatchedWordIndices.filter(
                        (w) => (liveMatch.wordMismatchSeverities[w] ?? 'major') === 'major',
                      ).length;
                      const minors = liveMatch.mismatchedWordIndices.length - majors;
                      if (majors === 0 && minors > 0) {
                        return `சிறிய உயிரொலி வேறுபாட்டுடன் முடிந்தது · ${minors} ${minors === 1 ? 'சொல்' : 'சொற்கள்'} (தஜ்வீத் மதிப்பீடு அல்ல)`;
                      }
                      if (minors > 0) {
                        return `வேறுபாட்டுடன் முடிந்தது · ${majors} முக்கியம் · ${minors} உயிரொலி`;
                      }
                      return `வேறுபாட்டுடன் முடிந்தது · ${majors} ${majors === 1 ? 'சொல் குறிக்கப்பட்டது' : 'சொற்கள் குறிக்கப்பட்டன'}`;
                    })()
                  : continuousMatch?.allLoadedComplete &&
                      displayedAyahIndex === ayahs.length - 1
                    ? `அத்தியாயம் நிறைவு (${completedAyahNumberSet.size} வசனங்கள் முடிந்தது)`
                    : liveMatch.extraUnitsAfterAyah > 0
                      ? `வசனம் முடிந்தது · +${liveMatch.extraUnitsAfterAyah} கூடுதல் அலகுகள்`
                      : 'வசன ஒலி அலகுகள் பொருந்தின (தஜ்வீத் மதிப்பீடு அல்ல)'}
              </AppText>
              {continuousMatch?.allLoadedComplete &&
              displayedAyahIndex === ayahs.length - 1 &&
              skippedAyahNumberSet.size > 0 ? (
                <AppText variant="caption" color={theme.colors.warning}>
                  கவனிக்க வேண்டிய வசனங்கள்:{' '}
                  {Array.from(skippedAyahNumberSet)
                    .sort((a, b) => a - b)
                    .join(', ')}
                </AppText>
              ) : null}
              {continuousMatch?.allLoadedComplete &&
              displayedAyahIndex === ayahs.length - 1 &&
              resolvedSurahId < 114 ? (
                <PrimaryButton
                  label={`அடுத்த அத்தியாயம் (${resolvedSurahId + 1}) →`}
                  icon="arrow-forward-outline"
                  variant="soft"
                  onPress={() => goToSurahAndAyah(resolvedSurahId + 1, 1)}
                />
              ) : null}
            </View>
          ) : liveMatch?.status === 'mismatch' ? (
            <AppText
              variant="label"
              color={theme.colors.warning}
              style={{ marginTop: theme.spacing.xxs }}
            >
              {(() => {
                if (!liveMatch.resyncedPastMismatch) {
                  return `வேறுபாடு கண்டறியப்பட்டது · அலகு ${liveMatch.matchedUnits + 1} இல் நிறுத்தப்பட்டது`;
                }
                const majors = liveMatch.mismatchedWordIndices.filter(
                  (w) => (liveMatch.wordMismatchSeverities[w] ?? 'major') === 'major',
                ).length;
                const minors = liveMatch.mismatchedWordIndices.length - majors;
                if (majors === 0 && minors > 0) {
                  return `சிறிய உயிரொலி வேறுபாடு (${minors} ${minors === 1 ? 'சொல்' : 'சொற்கள்'}) · தொடர்ந்து கண்காணிக்கப்படுகிறது`;
                }
                if (minors > 0) {
                  return `${majors} முக்கியம் · ${minors} உயிரொலி · தொடர்ந்து கண்காணிக்கப்படுகிறது`;
                }
                return `வேறுபாடு குறிக்கப்பட்டது (${majors} ${majors === 1 ? 'சொல்' : 'சொற்கள்'}) · தொடர்ந்து கண்காணிக்கப்படுகிறது`;
              })()}
            </AppText>
          ) : liveMatch?.status === 'unaligned_word_count' ? (
            <AppText
              variant="label"
              color={theme.colors.textMuted}
              style={{ marginTop: theme.spacing.xxs }}
            >
              சொல் எண்ணிக்கை வேறுபாடு · அலகு முன்னேற்றம் மட்டும் காட்டப்படுகிறது
            </AppText>
          ) : null}
        </View>
      ) : null}

      {/* Compact R&D post-take action strip (real mic mode only) */}
      {mode === 'mic' &&
      (session.lastCompletedTake != null || session.analysisResult != null) ? (
        <View
          style={[
            styles.devStrip,
            {
              backgroundColor: theme.colors.surfaceMuted,
              borderTopColor: theme.colors.border,
              paddingHorizontal: theme.spacing.lg,
              paddingVertical: theme.spacing.sm,
            },
          ]}
        >
          <View style={styles.devStripActions}>
            <PrimaryButton
              label={session.analyzing ? 'பகுப்பாய்வு…' : 'பகுப்பாய்வு செய்'}
              icon="analytics-outline"
              disabled={
                session.analyzing ||
                !session.referenceDownloaded ||
                session.lastCompletedTake == null
              }
              onPress={() => void handleAnalyze()}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              label={session.savingCopy ? 'சேமிக்கிறது…' : 'Save Copy'}
              icon="download-outline"
              variant="soft"
              disabled={session.savingCopy}
              onPress={handleSaveCopyWithSessionLog}
              style={{ flex: 1 }}
            />
          </View>

          {session.lastSessionLogSaveResult ? (
            <AppText
              variant="caption"
              color={theme.colors.success}
              style={{ marginTop: theme.spacing.xxs }}
            >
              அத்தியாயப் பதிவு சேமிக்கப்பட்டது: {session.lastSessionLogSaveResult.fileName} (
              {session.lastSessionLogSaveResult.lineCount} வசனங்கள்)
            </AppText>
          ) : null}

          {session.analysisResult ? (
            <View style={{ marginTop: theme.spacing.xs, gap: 2 }}>
              <AppText
                variant="label"
                color={
                  session.analysisResult.decoderHypothesis?.exactMatch
                    ? theme.colors.success
                    : theme.colors.text
                }
              >
                {(() => {
                  const hyp = session.analysisResult.decoderHypothesis;
                  const label = `பகுப்பாய்வு (${session.analysisResult.surah}:${session.analysisResult.ayah})`;
                  if (!hyp) return label;
                  if (isMultiAyahDecoderHypothesis(hyp)) {
                    return `${label} · பல வசனப் பதிவு (ஒரு வசன மதிப்பீடு பொருந்தாது)`;
                  }
                  if (isPartialDecoderHypothesis(hyp)) {
                    return `${label} · பகுதிப் பதிவு (${hyp.decodedUnitCount}/${hyp.referenceUnitCount} அலகுகள் · முழு வசன மதிப்பீடு பொருந்தாது)`;
                  }
                  const matchSummary = hyp.exactMatch
                    ? 'முழுப் பொருத்தம்'
                    : `${hyp.decodedUnitCount}/${hyp.referenceUnitCount} அலகுகள்`;
                  return `${label} · ${matchSummary} · dist=${hyp.editDistance} (S=${hyp.substitutions}/O=${hyp.omissions}/I=${hyp.insertions})`;
                })()}
              </AppText>
              <AppText variant="caption" color={theme.colors.textMuted}>
                recordId={session.analysisResult.recordId} · takeKey=
                {session.analysisResult.takeKey}
              </AppText>
            </View>
          ) : !session.referenceDownloaded ? (
            <AppText
              variant="label"
              color={theme.colors.warning}
              style={{ marginTop: theme.spacing.xs }}
            >
              பகுப்பாய்வுக்கு அமைப்புகளில் குறிப்புத் தொகுப்பைப் பதிவிறக்கவும்.
            </AppText>
          ) : null}
        </View>
      ) : null}

      {/* Tarteel-style bottom floating dock */}
      <RecitationDock
        mode={mode}
        phase={effectivePhase}
        elapsedSec={mode === 'mic' ? session.elapsedSec : demoElapsedSec}
        speechActive={session.speechActive}
        mistakeCount={activeMistakeCount}
        hideVerses={hideVerses}
        statusText={statusText}
        micLabel={micLabel}
        micDisabled={
          mode === 'mic' &&
          (session.referenceFetchInProgress || isModelPreparing)
        }
        canPeek={displayedWords.length > 0 && (!hideVerses || peekedWordCount < displayedWords.length)}
        canRevealAyah={hideVerses && !revealedAyahNumbers.has(displayedAyah?.ayahNumber ?? ayah.ayahNumber)}
        canCancel={effectivePhase === 'listening'}
        onOpenMistakes={handleOpenMistakes}
        onToggleHideVerses={handleToggleHideVerses}
        onPeekWord={handlePeekWord}
        onRevealAyah={handleRevealAyah}
        onMicPress={handleMicPress}
        onCancel={handleCancel}
      />

      {/* Modals & Sheets */}
      <MistakesSheet
        visible={mistakesOpen}
        currentMistakes={mistakes}
        history={history}
        devExportAvailable={micAvailable}
        savingCopy={session.savingCopy}
        lastSavedPath={session.lastSaveResult?.relativePath ?? null}
        onClose={() => setMistakesOpen(false)}
        onJumpToAyah={goToSurahAndAyah}
        onRetryAyah={(sId, aNum) => {
          goToSurahAndAyah(sId, aNum);
          if (mode === 'demo') {
            setDemoPhase('listening');
          }
        }}
        onToggleHideMistake={handleToggleHideMistake}
        onFindSimilarVerses={() => setSearchOpen(true)}
        onSaveCopy={
          micAvailable ? () => void session.handleSaveCopy() : undefined
        }
      />

      <VoiceSearchSheet
        visible={searchOpen}
        devMicAvailable={micAvailable}
        isListening={session.isListening}
        speechActive={session.speechActive}
        onClose={() => setSearchOpen(false)}
        onSelectAyah={goToSurahAndAyah}
        onOpenInReader={handleOpenReader}
      />

      <RecitationSettingsSheet
        visible={settingsOpen}
        settings={settings}
        arabicFontSize={arabicFontSize}
        onArabicFontSizeChange={setArabicFontSize}
        mode={mode}
        devEngineAvailable={micAvailable}
        modelReady={session.modelReady}
        referenceDownloaded={session.referenceDownloaded}
        preparingModel={isModelPreparing}
        fetchingReference={session.fetchingReference}
        isListening={session.isListening}
        onClose={() => setSettingsOpen(false)}
        onModeChange={micAvailable ? handleModeChange : undefined}
        onChange={(next) => {
          setSettings(next);
          if (next.hideVersesOnStart !== settings.hideVersesOnStart) {
            setHideVerses(next.hideVersesOnStart);
            setPeekedWordCount(0);
            setRevealedAyahNumbers(new Set());
          }
        }}
        onPrepareModel={
          micAvailable ? () => void session.handlePrepareModel() : undefined
        }
        onFetchReferencePack={
          micAvailable
            ? () => void session.handleFetchReferencePack()
            : undefined
        }
      />

      <SurahAyahPickerModal
        visible={pickerOpen}
        currentSurahId={resolvedSurahId}
        currentAyahNumber={ayah.ayahNumber}
        onClose={() => setPickerOpen(false)}
        onSelect={goToSurahAndAyah}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  toolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  toolbarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  toolbarCenter: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modeBar: {
    width: '100%',
  },
  demoOnlyRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  canvas: {
    flex: 1,
  },
  devStrip: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  devStripActions: {
    flexDirection: 'row',
    gap: 8,
  },
  liveStrip: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  liveStripHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
});
