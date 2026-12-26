import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useAppTheme } from '../../app/providers/PreferencesProvider';
import { AppText } from '../../components/ui/AppText';
import { SampleBadge } from '../../components/ui/SampleBadge';
import type { Ayah, Surah } from '../../types/content';
import {
  splitArabicWords,
  toArabicIndicDigits,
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
  liveActiveWordIndex?: number | null;
  liveMismatchWordIndex?: number | null;
  liveWordCountAligned?: boolean;
  liveCompletedAyahNumbers?: ReadonlySet<number>;
}

const MAX_CONTEXT_WINDOW = 6;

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
  liveActiveWordIndex = null,
  liveMismatchWordIndex = null,
  liveWordCountAligned = false,
  liveCompletedAyahNumbers,
}: RecitationMushafViewProps) {
  const theme = useAppTheme();
  const safeIndex = Math.min(
    Math.max(currentAyahIndex, 0),
    Math.max(ayahs.length - 1, 0),
  );
  const currentAyah = ayahs[safeIndex];

  const windowStart = Math.max(0, safeIndex - 1);
  const windowEnd = Math.min(ayahs.length, windowStart + MAX_CONTEXT_WINDOW);
  const visibleAyahs = useMemo(
    () => ayahs.slice(windowStart, windowEnd),
    [ayahs, windowEnd, windowStart],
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

  if (!currentAyah) {
    return null;
  }

  const showBismillah = windowStart === 0 && surah.id !== 1 && surah.id !== 9;
  const isPlaceholder = currentAyah.isPlaceholder;

  return (
    <ScrollView
      contentContainerStyle={{
        paddingHorizontal: theme.spacing.lg,
        paddingTop: theme.spacing.md,
        paddingBottom: theme.spacing.xxxl,
      }}
      showsVerticalScrollIndicator={false}
    >
      {windowStart === 0 ? (
        <View
          style={[
            styles.surahBanner,
            {
              borderColor: theme.colors.gold,
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radii.md,
              paddingVertical: theme.spacing.sm,
              paddingHorizontal: theme.spacing.lg,
              marginBottom: theme.spacing.md,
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
      ) : null}

      {showBismillah ? (
        <AppText
          variant="arabic"
          color={theme.colors.text}
          align="center"
          style={{
            fontSize: Math.max(arabicFontSize - 2, theme.fontSize.heading),
            lineHeight: arabicFontSize * 1.65,
            marginBottom: theme.spacing.md,
          }}
        >
          {'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'}
        </AppText>
      ) : null}

      <View
        testID="recitation-mushaf-page"
        style={[
          styles.mushafSurface,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: theme.radii.xl,
            paddingHorizontal: theme.spacing.lg,
            paddingVertical: theme.spacing.lg,
          },
          theme.shadows.card,
        ]}
      >
        {isPlaceholder ? (
          <View style={{ marginBottom: theme.spacing.sm, alignSelf: 'flex-start' }}>
            <SampleBadge />
          </View>
        ) : null}

        {visibleAyahs.map((ayah, offset) => {
          const absoluteIndex = windowStart + offset;
          const isCurrent = absoluteIndex === safeIndex;
          const isPast = absoluteIndex < safeIndex;
          const words = splitArabicWords(ayah.arabic);
          const ayahMistakes = mistakesByAyah.get(ayah.ayahNumber) ?? [];
          const isAyahRevealed =
            revealedAyahNumbers.has(ayah.ayahNumber) ||
            (liveCompletedAyahNumbers?.has(ayah.ayahNumber) ?? false);
          const isAyahLiveCompleted =
            !isCurrent &&
            (liveCompletedAyahNumbers?.has(ayah.ayahNumber) ?? false);

          // In real mic mode we NEVER fake word-by-word unlocks; words are
          // either all visible or hidden manually by the user for Hifz practice.
          const hiddenActive = hideVerses && !isAyahRevealed;
          const ayahHasMistake = ayahMistakes.length > 0;

          return (
            <View
              key={ayah.id}
              style={[
                styles.ayahBlock,
                {
                  borderBottomColor: theme.colors.divider,
                  borderBottomWidth:
                    offset === visibleAyahs.length - 1
                      ? 0
                      : StyleSheet.hairlineWidth,
                  paddingVertical: theme.spacing.md,
                  backgroundColor: isCurrent
                    ? theme.colors.surfaceMuted
                    : 'transparent',
                  borderRadius: isCurrent ? theme.radii.md : 0,
                  paddingHorizontal: isCurrent ? theme.spacing.sm : 0,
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
                    isLiveAligned && isCurrent && wordIdx < liveMatchedWordCount;
                  const isLiveActive =
                    isLiveAligned &&
                    isCurrent &&
                    liveActiveWordIndex === wordIdx;
                  const isLiveMismatch =
                    isLiveAligned &&
                    isCurrent &&
                    liveMismatchWordIndex === wordIdx;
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
                        accessibilityLabel={`மறைக்கப்பட்ட சொல் ${wordIdx + 1}, காட்ட தொடவும்`}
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

                  const hasHighlightMistake = Boolean(wordMistake) || isLiveMismatch;
                  const hasActiveHighlight = isDemoActive || isLiveActive;
                  const hasMatchedHighlight = isDemoRecited || isLiveMatched;

                  const textColor = hasHighlightMistake
                    ? theme.colors.danger
                    : hasActiveHighlight
                      ? theme.colors.goldText
                      : hasMatchedHighlight || isAyahLiveCompleted
                        ? theme.colors.primary
                        : theme.colors.text;

                  const content = (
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
                  );

                  return (
                    <Pressable
                      key={`${ayah.id}-${wordIdx}`}
                      testID={
                        isCurrent ? `recitation-word-${wordIdx}` : undefined
                      }
                      accessibilityRole="button"
                      accessibilityLabel={
                        hasHighlightMistake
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
                          backgroundColor: hasActiveHighlight
                            ? theme.colors.goldSoft
                            : hasHighlightMistake
                              ? theme.colors.dangerSoft
                              : 'transparent',
                          borderBottomWidth: hasHighlightMistake ? 2 : 0,
                          borderBottomColor: hasHighlightMistake
                            ? theme.colors.danger
                            : 'transparent',
                          borderStyle: hasHighlightMistake ? 'dashed' : 'solid',
                        },
                      ]}
                    >
                      {content}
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
                      borderColor: ayahHasMistake
                        ? theme.colors.danger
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
                      ayahHasMistake
                        ? theme.colors.danger
                        : isCurrent
                          ? theme.colors.onPrimarySoft
                          : theme.colors.goldText
                    }
                  >
                    {toArabicIndicDigits(ayah.ayahNumber)}
                  </AppText>
                </Pressable>
              </View>
            </View>
          );
        })}

        {windowEnd < ayahs.length ? (
          <View style={{ marginTop: theme.spacing.sm, alignItems: 'center' }}>
            <AppText variant="caption" color={theme.colors.textMuted}>
              மேலும் {ayahs.length - windowEnd} வசனங்கள் உள்ளன
            </AppText>
          </View>
        ) : null}
      </View>

      {showTamilTranslation ? (
        <View
          style={[
            styles.translationBox,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.lg,
              padding: theme.spacing.lg,
              marginTop: theme.spacing.md,
            },
          ]}
        >
          <AppText variant="label" color={theme.colors.textMuted}>
            தமிழ் விளக்கம் · வசனம் {currentAyah.ayahNumber}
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
            {currentAyah.tamil}
          </AppText>
          {currentAyah.isPlaceholder ? (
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
    </ScrollView>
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
  mushafSurface: {
    borderWidth: 1,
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
  translationBox: {
    borderWidth: 1,
  },
});
