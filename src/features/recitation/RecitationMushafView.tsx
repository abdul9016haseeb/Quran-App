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
      const isPast = absoluteIndex < safeIndex;
      const words = splitArabicWords(ayah.arabic);
      const ayahMistakes = mistakesByAyah.get(ayah.ayahNumber) ?? [];
      const isAyahRevealed =
        revealedAyahNumbers.has(ayah.ayahNumber) ||
        (liveCompletedAyahNumbers?.has(ayah.ayahNumber) ?? false);
      const isAyahLiveCompleted =
        !isCurrent && (liveCompletedAyahNumbers?.has(ayah.ayahNumber) ?? false);

      // Words are either all visible or hidden manually by the user for Hifz.
      // Live word reveals happen strictly from matched SDK token IDs.
      const hiddenActive = hideVerses && !isAyahRevealed;
      const pastLiveMismatches = liveMismatchedWordsByAyah?.[ayah.ayahNumber];
      const pastLiveSeverities = liveMismatchSeveritiesByAyah?.[ayah.ayahNumber];
      const ayahHasMajorMismatch =
        ayahMistakes.length > 0 ||
        (liveSkippedAyahNumbers?.has(ayah.ayahNumber) ?? false) ||
        (pastLiveMismatches?.some(
          (w) => (pastLiveSeverities?.[w] ?? 'major') === 'major',
        ) ??
          false);
      const ayahHasMinorOnly =
        !ayahHasMajorMismatch && (pastLiveMismatches?.length ?? 0) > 0;
      const isFirst = localIndex === 0;
      const isLast = absoluteIndex === ayahs.length - 1;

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
                const isDemoMode = mode === 'demo';
                const isLiveAligned = !isDemoMode && liveWordCountAligned;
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

                if (!showWordText) {
                  const blankWidth = Math.min(
                    84,
                    Math.max(30, Array.from(word).length * 9),
                  );
                  return (
                    <Pressable
                      key={`${ayah.id}-${wordIdx}`}
                      accessibilityRole="button"
                      accessibilityLabel={
                        isCurrent
                          ? `மறைக்கப்பட்ட சொல் ${wordIdx + 1}, காட்ட தொடவும்`
                          : `வசனம் ${ayah.ayahNumber} (மறைக்கப்பட்டது), தேர்ந்தெடுக்க தொடவும்`
                      }
                      onPress={
                        isCurrent
                          ? onPeekWord
                          : () => onSelectAyah(absoluteIndex)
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
                const liveSeverity: MismatchSeverity = isLiveMismatch
                  ? (liveMismatchSeverities?.[wordIdx] ?? 'major')
                  : isPastLiveMismatch
                    ? (pastLiveSeverities?.[wordIdx] ?? 'major')
                    : 'major';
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
                    key={`${ayah.id}-${wordIdx}`}
                    testID={
                      isCurrent ? `recitation-word-${wordIdx}` : undefined
                    }
                    accessibilityRole="button"
                    accessibilityLabel={
                      isMinorOnlyMistake
                        ? `சிறிய உயிரொலி வேறுபாடு · சொல் ${wordIdx + 1}`
                        : hasHighlightMistake
                          ? `பிழை குறிக்கப்பட்ட சொல் ${wordIdx + 1}`
                          : `வசனம் ${ayah.ayahNumber} சொல் ${wordIdx + 1}`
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
