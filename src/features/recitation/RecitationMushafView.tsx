import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  View,
  type ListRenderItemInfo,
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
  tamilFontSize: number;
  showTamilTranslation: boolean;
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
  tamilFontSize,
  showTamilTranslation,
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
}: RecitationMushafViewProps) {
  const theme = useAppTheme();
  const listRef = useRef<FlatList<Ayah> | null>(null);
  const safeIndex = Math.min(
    Math.max(currentAyahIndex, 0),
    Math.max(ayahs.length - 1, 0),
  );
  const currentAyah = ayahs[safeIndex];

  // Auto-scroll smoothly when the active ayah changes via live tracking, picker, or search.
  useEffect(() => {
    if (ayahs.length === 0 || safeIndex < 0 || safeIndex >= ayahs.length) {
      return;
    }
    listRef.current?.scrollToIndex({
      index: safeIndex,
      viewPosition: 0.25,
      animated: true,
    });
  }, [ayahs.length, safeIndex, surah.id]);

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
          index: Math.min(info.index, Math.max(ayahs.length - 1, 0)),
          viewPosition: 0.25,
          animated: true,
        });
      }, 60);
    },
    [ayahs.length],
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

  const listHeader = useMemo(
    () => (
      <View style={{ marginBottom: theme.spacing.md }}>
        <View
          style={[
            styles.surahBanner,
            {
              borderColor: theme.colors.gold,
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radii.md,
              paddingVertical: theme.spacing.sm,
              paddingHorizontal: theme.spacing.lg,
              marginBottom: showBismillah ? theme.spacing.md : 0,
            },
          ]}
        >
          <View
            style={[
              styles.bannerOrnament,
              { backgroundColor: theme.colors.goldSoft },
            ]}
          />
          <View style={styles.bannerTextWrap}>
            <AppText
              variant="arabicSmall"
              color={theme.colors.text}
              align="center"
              style={{
                fontFamily: theme.fonts.arabicBold,
                fontSize: theme.fontSize.title,
                lineHeight: theme.lineHeight.title,
              }}
            >
              {`سُورَةُ ${surah.nameArabic}`}
            </AppText>
            <AppText
              variant="label"
              color={theme.colors.textMuted}
              align="center"
            >
              {surah.nameTamil}
            </AppText>
          </View>
          <View
            style={[
              styles.bannerOrnament,
              { backgroundColor: theme.colors.goldSoft },
            ]}
          />
        </View>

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
          <View style={{ marginTop: theme.spacing.sm, alignSelf: 'flex-start' }}>
            <SampleBadge />
          </View>
        ) : null}
      </View>
    ),
    [arabicFontSize, isPlaceholder, showBismillah, surah.nameArabic, surah.nameTamil, theme],
  );

  const renderItem = useCallback(
    ({ item: ayah, index: absoluteIndex }: ListRenderItemInfo<Ayah>) => {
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
        (pastLiveMismatches?.some(
          (w) => (pastLiveSeverities?.[w] ?? 'major') === 'major',
        ) ??
          false);
      const ayahHasMinorOnly =
        !ayahHasMajorMismatch && (pastLiveMismatches?.length ?? 0) > 0;
      const isFirst = absoluteIndex === 0;
      const isLast = absoluteIndex === ayahs.length - 1;

      return (
        <View
          style={[
            styles.cardSlice,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderTopWidth: isFirst ? 1 : 0,
              borderBottomWidth: isLast ? 1 : 0,
              borderTopLeftRadius: isFirst ? theme.radii.xl : 0,
              borderTopRightRadius: isFirst ? theme.radii.xl : 0,
              borderBottomLeftRadius: isLast ? theme.radii.xl : 0,
              borderBottomRightRadius: isLast ? theme.radii.xl : 0,
              paddingHorizontal: theme.spacing.md,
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
                paddingHorizontal: theme.spacing.sm,
                backgroundColor: isCurrent
                  ? theme.colors.surfaceMuted
                  : pressed
                    ? theme.colors.primarySoft
                    : 'transparent',
                borderRadius: isCurrent || pressed ? theme.radii.md : 0,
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
                  !isCurrent &&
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
                      if (wordMistake && onMistakePress) {
                        onMistakePress(wordMistake);
                      } else if (!isCurrent) {
                        onSelectAyah(absoluteIndex);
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

            {isCurrent && showTamilTranslation ? (
              <View
                style={[
                  styles.inlineTranslation,
                  {
                    borderTopColor: theme.colors.divider,
                    marginTop: theme.spacing.sm,
                    paddingTop: theme.spacing.sm,
                  },
                ]}
              >
                <AppText variant="label" color={theme.colors.textMuted}>
                  தமிழ் விளக்கம் · வசனம் {ayah.ayahNumber}
                </AppText>
                <AppText
                  variant="readerTamil"
                  color={theme.colors.textSecondary}
                  style={{
                    marginTop: theme.spacing.xs,
                    fontSize: tamilFontSize,
                    lineHeight: tamilFontSize * 1.72,
                  }}
                >
                  {ayah.tamil}
                </AppText>
                {ayah.isPlaceholder ? (
                  <AppText
                    variant="caption"
                    color={theme.colors.goldText}
                    style={{ marginTop: theme.spacing.sm }}
                  >
                    இந்த உரை பாட வடிவமைப்புக்கான மாதிரி; குர்ஆன் வசனம் அல்ல.
                  </AppText>
                ) : null}
              </View>
            ) : null}
          </Pressable>
        </View>
      );
    },
    [
      arabicFontSize,
      ayahs.length,
      demoWordCount,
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
      showTamilTranslation,
      tamilFontSize,
      theme,
    ],
  );

  if (!currentAyah) {
    return null;
  }

  return (
    <FlatList
      ref={listRef}
      testID="recitation-mushaf-page"
      data={ayahs}
      keyExtractor={(item) => item.id}
      renderItem={renderItem}
      ListHeaderComponent={listHeader}
      onScrollToIndexFailed={handleScrollToIndexFailed}
      windowSize={7}
      initialNumToRender={12}
      maxToRenderPerBatch={12}
      removeClippedSubviews={false}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{
        paddingHorizontal: theme.spacing.lg,
        paddingTop: theme.spacing.md,
        paddingBottom: theme.spacing.xxxl,
      }}
    />
  );
}

const styles = StyleSheet.create({
  surahBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
  },
  bannerOrnament: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  bannerTextWrap: {
    flex: 1,
    paddingHorizontal: 8,
  },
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
  inlineTranslation: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
