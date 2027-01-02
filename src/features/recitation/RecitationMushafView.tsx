import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  View,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { useAppTheme } from '../../app/providers/PreferencesProvider';
import { AppText } from '../../components/ui/AppText';
import { SampleBadge } from '../../components/ui/SampleBadge';
import type { AppTheme } from '../../theme/tokens';
import type { Ayah, Surah } from '../../types/content';
import {
  splitArabicWords,
  toArabicIndicDigits,
  type MismatchSeverity,
  type RecitationMistakeItem,
  type RecitationMode,
  type RecitationPhase,
} from './recitationLogic';

const PREPEND_INITIAL_BUFFER = 6;
const PREPEND_BATCH_SIZE = 15;
const PREPEND_THRESHOLD_PX = 600;
const keyExtractor = (item: Ayah) => item.id;

interface RecitationMushafViewProps {
  surah: Surah;
  ayahs: Ayah[];
  currentAyahIndex: number;
  mode: RecitationMode;
  phase: RecitationPhase;
  demoWordCount: number;
  hideVerses: boolean;
  /** Number of words revealed via Hifz peek inside the current ayah. */
  peekedWordCount: number;
  /** Set of ayahNumbers manually revealed in full while hideVerses is enabled. */
  revealedAyahNumbers: ReadonlySet<number>;
  arabicFontSize: number;
  mistakes: readonly RecitationMistakeItem[];
  onSelectAyah: (index: number) => void;
  onPeekWord: () => void;
  onMistakePress?: (mistake: RecitationMistakeItem) => void;
  liveMatchedWordCount?: number;
  liveMatchedWordIndices?: ReadonlySet<number>;
  liveMismatchedWordIndices?: ReadonlySet<number>;
  liveMismatchSeverities?: Record<number, MismatchSeverity>;
  liveMismatchedWordsByAyah?: Record<number, readonly number[]>;
  liveMismatchSeveritiesByAyah?: Record<number, Record<number, MismatchSeverity>>;
  liveActiveWordIndex?: number | null;
  liveMismatchWordIndex?: number | null;
  liveWordCountAligned?: boolean;
  liveCompletedAyahNumbers?: ReadonlySet<number>;
  liveSkippedAyahNumbers?: ReadonlySet<number>;
}

export function RecitationMushafView({
  surah,
  ayahs,
  currentAyahIndex,
  mode,
  phase,
  demoWordCount,
  hideVerses,
  peekedWordCount,
  revealedAyahNumbers,
  arabicFontSize,
  mistakes,
  onSelectAyah,
  onPeekWord,
  onMistakePress,
  liveMatchedWordCount = 0,
  liveMatchedWordIndices,
  liveMismatchedWordIndices,
  liveMismatchSeverities,
  liveMismatchedWordsByAyah,
  liveMismatchSeveritiesByAyah,
  liveActiveWordIndex = null,
  liveMismatchWordIndex = null,
  liveWordCountAligned = false,
  liveCompletedAyahNumbers,
  liveSkippedAyahNumbers,
}: RecitationMushafViewProps) {
  const theme = useAppTheme();
  const listRef = useRef<FlatList<Ayah> | null>(null);
  const safeIndex = Math.min(
    Math.max(currentAyahIndex, 0),
    Math.max(ayahs.length - 1, 0),
  );
  const currentAyah = ayahs[safeIndex];

  const [windowState, setWindowState] = useState(() => ({
    surahId: surah.id,
    start: safeIndex > 0 ? safeIndex : 0,
  }));

  const rawWindowStart =
    windowState.surahId === surah.id
      ? windowState.start
      : safeIndex > 0
        ? safeIndex
        : 0;
  // Expand backward automatically if the user jumps to an ayah before the slice.
  const effectiveWindowStart = Math.min(rawWindowStart, safeIndex);
  const visibleAyahs = useMemo(
    () => (effectiveWindowStart > 0 ? ayahs.slice(effectiveWindowStart) : ayahs),
    [ayahs, effectiveWindowStart],
  );
  const localSafeIndex = safeIndex - effectiveWindowStart;

  const lastPrependStartRef = useRef<number | null>(null);
  const lastScrolledTargetRef = useRef<string>(`${surah.id}:${safeIndex}`);

  const prependPreviousAyahs = useCallback(
    (count: number) => {
      setWindowState((prev) => {
        const baseStart =
          prev.surahId === surah.id
            ? Math.min(prev.start, effectiveWindowStart)
            : effectiveWindowStart;
        if (baseStart <= 0) {
          return prev;
        }
        return {
          surahId: surah.id,
          start: Math.max(0, baseStart - count),
        };
      });
    },
    [effectiveWindowStart, surah.id],
  );

  // Warm a small buffer above a deep-linked ayah after frame 1 so upward
  // scrolling works immediately with zero extra UI button or scroll crawl.
  useEffect(() => {
    lastPrependStartRef.current = null;
    if (effectiveWindowStart <= 0) {
      return undefined;
    }
    const frameId = requestAnimationFrame(() => {
      prependPreviousAyahs(PREPEND_INITIAL_BUFFER);
    });
    return () => cancelAnimationFrame(frameId);
    // Intentionally runs only when surah changes so initial deep-link lands on frame 1.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surah.id]);

  // Smoothly follow active ayah changes during live recitation or manual jump
  // (skipped on initial mount when deep-linked ayah is already at index 0).
  useEffect(() => {
    const nextKey = `${surah.id}:${safeIndex}`;
    if (lastScrolledTargetRef.current === nextKey) {
      return;
    }
    lastScrolledTargetRef.current = nextKey;
    if (
      visibleAyahs.length === 0 ||
      localSafeIndex < 0 ||
      localSafeIndex >= visibleAyahs.length
    ) {
      return;
    }
    listRef.current?.scrollToIndex({
      index: localSafeIndex,
      viewPosition: 0.25,
      animated: true,
    });
  }, [localSafeIndex, safeIndex, surah.id, visibleAyahs.length]);

  const handleListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (effectiveWindowStart <= 0) {
        return;
      }
      if (event.nativeEvent.contentOffset.y >= PREPEND_THRESHOLD_PX) {
        return;
      }
      if (lastPrependStartRef.current === effectiveWindowStart) {
        return;
      }
      lastPrependStartRef.current = effectiveWindowStart;
      prependPreviousAyahs(PREPEND_BATCH_SIZE);
    },
    [effectiveWindowStart, prependPreviousAyahs],
  );

  const handleScrollToIndexFailed = useCallback(
    (info: {
      index: number;
      highestMeasuredFrameIndex: number;
      averageItemLength: number;
    }) => {
      const offset = Math.max(0, info.averageItemLength * info.index);
      listRef.current?.scrollToOffset({ offset, animated: false });
      setTimeout(() => {
        listRef.current?.scrollToIndex({
          index: Math.min(info.index, Math.max(visibleAyahs.length - 1, 0)),
          viewPosition: 0.25,
          animated: true,
        });
      }, 60);
    },
    [visibleAyahs.length],
  );

  const mistakesByAyah = useMemo(() => {
    const map = new Map<number, RecitationMistakeItem[]>();
    for (const item of mistakes) {
      if (item.hidden || item.surahId !== surah.id) continue;
      const list = map.get(item.ayahNumber) ?? [];
      list.push(item);
      map.set(item.ayahNumber, list);
    }
    return map;
  }, [mistakes, surah.id]);

  const showBismillah = surah.id !== 1 && surah.id !== 9;
  const isPlaceholder = currentAyah?.isPlaceholder === true;

  const listHeader = useMemo(() => {
    if (!showBismillah && !isPlaceholder) {
      return undefined;
    }
    return (
      <View style={{ marginBottom: theme.spacing.md }}>
        {showBismillah ? (
          <AppText
            variant="arabic"
            color={theme.colors.text}
            align="center"
            style={{
              fontSize: Math.max(arabicFontSize - 2, theme.fontSize.heading),
              lineHeight: arabicFontSize * 1.65,
            }}
          >
            {'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'}
          </AppText>
        ) : null}

        {isPlaceholder ? (
          <View
            style={{
              marginTop: showBismillah ? theme.spacing.sm : 0,
              alignSelf: 'flex-start',
            }}
          >
            <SampleBadge />
          </View>
        ) : null}
      </View>
    );
  }, [arabicFontSize, isPlaceholder, showBismillah, theme]);

  const renderItem = useCallback(
    ({ item: ayah, index: localIndex }: ListRenderItemInfo<Ayah>) => {
      const absoluteIndex = localIndex + effectiveWindowStart;
      const isCurrent = absoluteIndex === safeIndex;
      const isAyahCompleted =
        liveCompletedAyahNumbers?.has(ayah.ayahNumber) ?? false;
      return (
        <MushafAyahRow
          ayah={ayah}
          absoluteIndex={absoluteIndex}
          localIndex={localIndex}
          totalAyahCount={ayahs.length}
          isCurrent={isCurrent}
          isPast={absoluteIndex < safeIndex}
          mode={mode}
          phase={phase}
          demoWordCount={demoWordCount}
          hideVerses={hideVerses}
          peekedWordCount={peekedWordCount}
          isAyahRevealed={
            revealedAyahNumbers.has(ayah.ayahNumber) || isAyahCompleted
          }
          isAyahLiveCompleted={!isCurrent && isAyahCompleted}
          isAyahSkipped={
            liveSkippedAyahNumbers?.has(ayah.ayahNumber) ?? false
          }
          ayahMistakes={mistakesByAyah.get(ayah.ayahNumber) ?? EMPTY_MISTAKES}
          arabicFontSize={arabicFontSize}
          theme={theme}
          liveMatchedWordCount={liveMatchedWordCount}
          liveMatchedWordIndices={liveMatchedWordIndices}
          liveMismatchedWordIndices={liveMismatchedWordIndices}
          liveMismatchSeverities={liveMismatchSeverities}
          pastLiveMismatches={liveMismatchedWordsByAyah?.[ayah.ayahNumber]}
          pastLiveSeverities={liveMismatchSeveritiesByAyah?.[ayah.ayahNumber]}
          liveActiveWordIndex={liveActiveWordIndex}
          liveMismatchWordIndex={liveMismatchWordIndex}
          liveWordCountAligned={liveWordCountAligned}
          onSelectAyah={onSelectAyah}
          onPeekWord={onPeekWord}
          onMistakePress={onMistakePress}
        />
      );
    },
    [
      arabicFontSize,
      ayahs.length,
      demoWordCount,
      effectiveWindowStart,
      hideVerses,
      liveActiveWordIndex,
      liveCompletedAyahNumbers,
      liveMatchedWordCount,
      liveMatchedWordIndices,
      liveMismatchWordIndex,
      liveMismatchSeverities,
      liveMismatchSeveritiesByAyah,
      liveMismatchedWordIndices,
      liveMismatchedWordsByAyah,
      liveSkippedAyahNumbers,
      liveWordCountAligned,
      mistakesByAyah,
      mode,
      onMistakePress,
      onPeekWord,
      onSelectAyah,
      peekedWordCount,
      phase,
      revealedAyahNumbers,
      safeIndex,
      theme,
    ],
  );

  const maintainVisibleContentPosition = useMemo(
    () => (effectiveWindowStart > 0 ? { minIndexForVisible: 0 } : undefined),
    [effectiveWindowStart],
  );

  const contentContainerStyle = useMemo(
    () => ({
      paddingHorizontal: theme.spacing.lg,
      paddingTop: theme.spacing.md,
      paddingBottom: theme.spacing.xxxl,
    }),
    [theme.spacing.lg, theme.spacing.md, theme.spacing.xxxl],
  );

  if (!currentAyah) {
    return null;
  }

  return (
    <FlatList
      ref={listRef}
      testID="recitation-mushaf-page"
      data={visibleAyahs}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      ListHeaderComponent={effectiveWindowStart > 0 ? undefined : listHeader}
      maintainVisibleContentPosition={maintainVisibleContentPosition}
      onScroll={effectiveWindowStart > 0 ? handleListScroll : undefined}
      scrollEventThrottle={16}
      onScrollToIndexFailed={handleScrollToIndexFailed}
      windowSize={7}
      initialNumToRender={12}
      maxToRenderPerBatch={12}
      removeClippedSubviews={false}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={contentContainerStyle}
    />
  );
}

const EMPTY_MISTAKES: readonly RecitationMistakeItem[] = [];

interface MushafAyahRowProps {
  ayah: Ayah;
  absoluteIndex: number;
  localIndex: number;
  totalAyahCount: number;
  isCurrent: boolean;
  isPast: boolean;
  mode: RecitationMode;
  phase: RecitationPhase;
  demoWordCount: number;
  hideVerses: boolean;
  peekedWordCount: number;
  isAyahRevealed: boolean;
  isAyahLiveCompleted: boolean;
  isAyahSkipped: boolean;
  ayahMistakes: readonly RecitationMistakeItem[];
  arabicFontSize: number;
  theme: AppTheme;
  liveMatchedWordCount: number;
  liveMatchedWordIndices?: ReadonlySet<number>;
  liveMismatchedWordIndices?: ReadonlySet<number>;
  liveMismatchSeverities?: Record<number, MismatchSeverity>;
  pastLiveMismatches?: readonly number[];
  pastLiveSeverities?: Record<number, MismatchSeverity>;
  liveActiveWordIndex: number | null;
  liveMismatchWordIndex: number | null;
  liveWordCountAligned: boolean;
  onSelectAyah: (index: number) => void;
  onPeekWord: () => void;
  onMistakePress?: (mistake: RecitationMistakeItem) => void;
}

function sameNumberList(
  a: readonly number[] | undefined,
  b: readonly number[] | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function sameNumberSet(
  a: ReadonlySet<number> | undefined,
  b: ReadonlySet<number> | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b || a.size !== b.size) return false;
  for (const value of a) {
    if (!b.has(value)) return false;
  }
  return true;
}

function sameSeverityMap(
  a: Record<number, MismatchSeverity> | undefined,
  b: Record<number, MismatchSeverity> | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (Object.keys(a).length !== Object.keys(b).length) return false;
  for (const key of Object.keys(a)) {
    if (a[Number(key)] !== b[Number(key)]) return false;
  }
  return true;
}

function areMushafRowPropsEqual(
  prev: MushafAyahRowProps,
  next: MushafAyahRowProps,
): boolean {
  if (
    prev.ayah !== next.ayah ||
    prev.absoluteIndex !== next.absoluteIndex ||
    prev.localIndex !== next.localIndex ||
    prev.totalAyahCount !== next.totalAyahCount ||
    prev.isCurrent !== next.isCurrent ||
    prev.theme !== next.theme ||
    prev.arabicFontSize !== next.arabicFontSize ||
    prev.mode !== next.mode ||
    prev.phase !== next.phase ||
    prev.hideVerses !== next.hideVerses ||
    prev.onSelectAyah !== next.onSelectAyah
  ) {
    return false;
  }
  if (
    prev.isAyahRevealed !== next.isAyahRevealed ||
    prev.isAyahLiveCompleted !== next.isAyahLiveCompleted ||
    prev.isAyahSkipped !== next.isAyahSkipped ||
    prev.ayahMistakes !== next.ayahMistakes
  ) {
    return false;
  }
  if (!next.isCurrent && !prev.isCurrent) {
    return (
      prev.isPast === next.isPast &&
      sameNumberList(prev.pastLiveMismatches, next.pastLiveMismatches) &&
      sameSeverityMap(prev.pastLiveSeverities, next.pastLiveSeverities)
    );
  }
  if (
    prev.isPast !== next.isPast ||
    prev.demoWordCount !== next.demoWordCount ||
    prev.peekedWordCount !== next.peekedWordCount ||
    prev.liveMatchedWordCount !== next.liveMatchedWordCount ||
    prev.liveActiveWordIndex !== next.liveActiveWordIndex ||
    prev.liveMismatchWordIndex !== next.liveMismatchWordIndex ||
    prev.liveWordCountAligned !== next.liveWordCountAligned ||
    prev.onPeekWord !== next.onPeekWord ||
    prev.onMistakePress !== next.onMistakePress ||
    !sameNumberSet(
      prev.liveMatchedWordIndices,
      next.liveMatchedWordIndices,
    ) ||
    !sameNumberSet(
      prev.liveMismatchedWordIndices,
      next.liveMismatchedWordIndices,
    ) ||
    !sameSeverityMap(prev.liveMismatchSeverities, next.liveMismatchSeverities) ||
    !sameNumberList(prev.pastLiveMismatches, next.pastLiveMismatches) ||
    !sameSeverityMap(prev.pastLiveSeverities, next.pastLiveSeverities)
  ) {
    return false;
  }
  return true;
}

interface MushafWordCellProps {
  word: string;
  ayahNumber: number;
  wordIdx: number;
  absoluteIndex: number;
  isCurrent: boolean;
  isDemoMode: boolean;
  isAyahLiveCompleted: boolean;
  showWordText: boolean;
  isLiveMatched: boolean;
  isLiveActive: boolean;
  isLiveMismatch: boolean;
  isPastLiveMismatch: boolean;
  isDemoRecited: boolean;
  isDemoActive: boolean;
  wordMistake: RecitationMistakeItem | undefined;
  liveSeverity: MismatchSeverity;
  theme: AppTheme;
  arabicFontSize: number;
  onSelectAyah: (index: number) => void;
  onPeekWord: () => void;
  onMistakePress?: (mistake: RecitationMistakeItem) => void;
}

const MushafWordCell = React.memo(function MushafWordCell({
  word,
  ayahNumber,
  wordIdx,
  absoluteIndex,
  isCurrent,
  isDemoMode,
  isAyahLiveCompleted,
  showWordText,
  isLiveMatched,
  isLiveActive,
  isLiveMismatch,
  isPastLiveMismatch,
  isDemoRecited,
  isDemoActive,
  wordMistake,
  liveSeverity,
  theme,
  arabicFontSize,
  onSelectAyah,
  onPeekWord,
  onMistakePress,
}: MushafWordCellProps) {
  if (!showWordText) {
    const blankWidth = Math.min(
      84,
      Math.max(30, Array.from(word).length * 9),
    );
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          isCurrent
            ? `மறைக்கப்பட்ட சொல் ${wordIdx + 1}, காட்ட தொடவும்`
            : `வசனம் ${ayahNumber} (மறைக்கப்பட்டது), தேர்ந்தெடுக்க தொடவும்`
        }
        onPress={
          isCurrent ? onPeekWord : () => onSelectAyah(absoluteIndex)
        }
        style={[
          styles.blankSlot,
          {
            minWidth: blankWidth,
            borderBottomColor: isCurrent
              ? theme.colors.borderStrong
              : theme.colors.divider,
          },
        ]}
      />
    );
  }

  const hasHighlightMistake =
    Boolean(wordMistake) || isLiveMismatch || isPastLiveMismatch;
  const isMinorOnlyMistake =
    !wordMistake &&
    (isLiveMismatch || isPastLiveMismatch) &&
    liveSeverity === 'minor';
  const hasActiveHighlight = isDemoActive || isLiveActive;
  const hasMatchedHighlight = isDemoRecited || isLiveMatched;

  const textColor = isMinorOnlyMistake
    ? theme.colors.goldText
    : hasHighlightMistake
      ? theme.colors.danger
      : hasActiveHighlight
        ? theme.colors.goldText
        : hasMatchedHighlight || isAyahLiveCompleted
          ? theme.colors.primary
          : theme.colors.text;

  return (
    <Pressable
      testID={isCurrent ? `recitation-word-${wordIdx}` : undefined}
      accessibilityRole="button"
      accessibilityLabel={
        isMinorOnlyMistake
          ? `சிறிய உயிரொலி வேறுபாடு · சொல் ${wordIdx + 1}`
          : hasHighlightMistake
            ? `பிழை குறிக்கப்பட்ட சொல் ${wordIdx + 1}`
            : `வசனம் ${ayahNumber} சொல் ${wordIdx + 1}`
      }
      onPress={() => {
        if (!isCurrent) {
          onSelectAyah(absoluteIndex);
        } else if (wordMistake && onMistakePress) {
          onMistakePress(wordMistake);
        }
      }}
      style={[
        styles.wordCell,
        {
          borderRadius: theme.radii.xs,
          backgroundColor: hasActiveHighlight || isMinorOnlyMistake
            ? theme.colors.goldSoft
            : hasHighlightMistake
              ? theme.colors.dangerSoft
              : 'transparent',
          borderBottomWidth: hasHighlightMistake ? 2 : 0,
          borderBottomColor: isMinorOnlyMistake
            ? theme.colors.warning
            : hasHighlightMistake
              ? theme.colors.danger
              : 'transparent',
          borderStyle: isMinorOnlyMistake
            ? 'dotted'
            : hasHighlightMistake
              ? 'dashed'
              : 'solid',
        },
      ]}
    >
      <AppText
        variant="arabic"
        color={textColor}
        maxFontSizeMultiplier={1.6}
        style={{
          fontFamily:
            hasMatchedHighlight ||
            hasActiveHighlight ||
            hasHighlightMistake
              ? theme.fonts.arabicBold
              : theme.fonts.arabic,
          fontSize: arabicFontSize,
          lineHeight: arabicFontSize * 1.72,
          opacity:
            isDemoMode &&
            isCurrent &&
            !isDemoRecited &&
            !isDemoActive &&
            !wordMistake
              ? 0.42
              : 1,
        }}
      >
        {word}
      </AppText>
    </Pressable>
  );
});

const MushafAyahRow = React.memo(function MushafAyahRow({
  ayah,
  absoluteIndex,
  localIndex,
  totalAyahCount,
  isCurrent,
  isPast,
  mode,
  phase,
  demoWordCount,
  hideVerses,
  peekedWordCount,
  isAyahRevealed,
  isAyahLiveCompleted,
  isAyahSkipped,
  ayahMistakes,
  arabicFontSize,
  theme,
  liveMatchedWordCount,
  liveMatchedWordIndices,
  liveMismatchedWordIndices,
  liveMismatchSeverities,
  pastLiveMismatches,
  pastLiveSeverities,
  liveActiveWordIndex,
  liveMismatchWordIndex,
  liveWordCountAligned,
  onSelectAyah,
  onPeekWord,
  onMistakePress,
}: MushafAyahRowProps) {
  const words = splitArabicWords(ayah.arabic);
  const hiddenActive = hideVerses && !isAyahRevealed;
  const ayahHasMajorMismatch =
    ayahMistakes.length > 0 ||
    isAyahSkipped ||
    (pastLiveMismatches?.some(
      (w) => (pastLiveSeverities?.[w] ?? 'major') === 'major',
    ) ??
      false);
  const ayahHasMinorOnly =
    !ayahHasMajorMismatch && (pastLiveMismatches?.length ?? 0) > 0;
  const isFirst = localIndex === 0;
  const isLast = absoluteIndex === totalAyahCount - 1;
  const isDemoMode = mode === 'demo';
  const isLiveAligned = !isDemoMode && liveWordCountAligned;

  return (
    <View
      style={[
        styles.cardSlice,
        {
          backgroundColor: isCurrent
            ? theme.colors.surfaceMuted
            : theme.colors.surface,
          borderColor: theme.colors.border,
          borderTopWidth: isFirst ? 1 : 0,
          borderBottomWidth: isLast ? 1 : 0,
          borderTopLeftRadius: isFirst ? theme.radii.xl : 0,
          borderTopRightRadius: isFirst ? theme.radii.xl : 0,
          borderBottomLeftRadius: isLast ? theme.radii.xl : 0,
          borderBottomRightRadius: isLast ? theme.radii.xl : 0,
          overflow: 'hidden',
        },
      ]}
    >
      <Pressable
        testID={`recitation-ayah-row-${ayah.ayahNumber}`}
        accessibilityRole="button"
        accessibilityLabel={
          isCurrent
            ? `தேர்ந்தெடுக்கப்பட்ட வசனம் ${ayah.ayahNumber}`
            : `வசனம் ${ayah.ayahNumber} இலிருந்து ஓது`
        }
        accessibilityState={{ selected: isCurrent }}
        onPress={() => {
          if (!isCurrent) {
            onSelectAyah(absoluteIndex);
          }
        }}
        style={({ pressed }) => [
          styles.ayahBlock,
          {
            borderBottomColor: theme.colors.divider,
            borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth,
            paddingVertical: theme.spacing.md,
            paddingHorizontal: theme.spacing.md + theme.spacing.sm,
            backgroundColor:
              !isCurrent && pressed
                ? theme.colors.primarySoft
                : 'transparent',
          },
        ]}
      >
        <View
          testID={isCurrent ? 'recitation-words' : undefined}
          style={styles.wordRow}
        >
          {words.map((word, wordIdx) => {
            const isLiveMatched =
              isLiveAligned &&
              isCurrent &&
              (liveMatchedWordIndices != null
                ? liveMatchedWordIndices.has(wordIdx)
                : wordIdx < liveMatchedWordCount);
            const isLiveActive =
              isLiveAligned && isCurrent && liveActiveWordIndex === wordIdx;
            const isLiveMismatch =
              isLiveAligned &&
              isCurrent &&
              (liveMismatchedWordIndices != null
                ? liveMismatchedWordIndices.has(wordIdx)
                : liveMismatchWordIndex === wordIdx);
            const isPastLiveMismatch =
              !isDemoMode &&
              (!isCurrent || phase === 'idle') &&
              (pastLiveMismatches?.includes(wordIdx) ?? false);
            const isDemoRecited =
              isDemoMode &&
              isCurrent &&
              (phase === 'completed' || wordIdx < demoWordCount);
            const isDemoActive =
              isDemoMode &&
              isCurrent &&
              phase !== 'idle' &&
              phase !== 'completed' &&
              wordIdx === demoWordCount;
            const isPeeked =
              isCurrent && hiddenActive && wordIdx < peekedWordCount;
            const wordMistake = ayahMistakes.find(
              (m) => m.wordIndex === wordIdx,
            );
            const showWordText =
              !hiddenActive ||
              isPeeked ||
              isLiveMatched ||
              isLiveActive ||
              isLiveMismatch ||
              isPastLiveMismatch ||
              (isDemoMode && (isDemoRecited || isDemoActive || isPast));
            const liveSeverity: MismatchSeverity = isLiveMismatch
              ? (liveMismatchSeverities?.[wordIdx] ?? 'major')
              : isPastLiveMismatch
                ? (pastLiveSeverities?.[wordIdx] ?? 'major')
                : 'major';
            return (
              <MushafWordCell
                key={`${ayah.id}-${wordIdx}`}
                word={word}
                ayahNumber={ayah.ayahNumber}
                wordIdx={wordIdx}
                absoluteIndex={absoluteIndex}
                isCurrent={isCurrent}
                isDemoMode={isDemoMode}
                isAyahLiveCompleted={isAyahLiveCompleted}
                showWordText={showWordText}
                isLiveMatched={isLiveMatched}
                isLiveActive={isLiveActive}
                isLiveMismatch={isLiveMismatch}
                isPastLiveMismatch={isPastLiveMismatch}
                isDemoRecited={isDemoRecited}
                isDemoActive={isDemoActive}
                wordMistake={wordMistake}
                liveSeverity={liveSeverity}
                theme={theme}
                arabicFontSize={arabicFontSize}
                onSelectAyah={onSelectAyah}
                onPeekWord={onPeekWord}
                onMistakePress={onMistakePress}
              />
            );
          })}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`வசனம் ${ayah.ayahNumber}`}
            onPress={() => onSelectAyah(absoluteIndex)}
            style={[
              styles.ayahMedallion,
              {
                borderColor: ayahHasMajorMismatch
                  ? theme.colors.danger
                  : ayahHasMinorOnly
                    ? theme.colors.warning
                    : isCurrent
                      ? theme.colors.primary
                      : theme.colors.gold,
                backgroundColor: isCurrent
                  ? theme.colors.primarySoft
                  : theme.colors.surface,
              },
            ]}
          >
            <AppText
              variant="label"
              color={
                ayahHasMajorMismatch
                  ? theme.colors.danger
                  : ayahHasMinorOnly
                    ? theme.colors.goldText
                    : isCurrent
                      ? theme.colors.onPrimarySoft
                      : theme.colors.goldText
              }
            >
              {toArabicIndicDigits(ayah.ayahNumber)}
            </AppText>
          </Pressable>
        </View>

        {isCurrent && ayah.isPlaceholder ? (
          <AppText
            variant="caption"
            color={theme.colors.goldText}
            style={{ marginTop: theme.spacing.sm }}
          >
            இந்த உரை பாட வடிவமைப்புக்கான மாதிரி; குர்ஆன் வசனம் அல்ல.
          </AppText>
        ) : null}
      </Pressable>
    </View>
  );
}, areMushafRowPropsEqual);

const styles = StyleSheet.create({
  cardSlice: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
  ayahBlock: {
    width: '100%',
  },
  wordRow: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'flex-start',
    columnGap: 4,
    rowGap: 6,
  },
  wordCell: {
    paddingHorizontal: 4,
    paddingVertical: 2,
    minHeight: 40,
    justifyContent: 'center',
  },
  blankSlot: {
    height: 36,
    borderBottomWidth: 1.5,
    marginHorizontal: 2,
  },
  ayahMedallion: {
    minWidth: 32,
    height: 32,
    paddingHorizontal: 6,
    borderRadius: 16,
    borderWidth: 1.25,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 2,
  },
});
