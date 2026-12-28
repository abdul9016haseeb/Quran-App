import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useMemo } from 'react';
import {
  FlatList,
  Pressable,
  type ListRenderItemInfo,
  StyleSheet,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme, usePreferences } from '../../app/providers/PreferencesProvider';
import { AppText } from '../../components/ui/AppText';
import { Card } from '../../components/ui/Card';
import { IconButton } from '../../components/ui/IconButton';
import { SampleBadge } from '../../components/ui/SampleBadge';
import { Screen } from '../../components/ui/Screen';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import {
  SegmentedControl,
  type SegmentOption,
} from '../../components/ui/SegmentedControl';
import { MOCK_RECITERS } from '../../data/mock/reciters';
import { getPlaceholderAyahs } from '../../data/mock/sampleAyahs';
import {
  findSurah,
  getRevelationLabel,
  MOCK_SURAHS,
} from '../../data/mock/surahs';
import { useSurahAyahs } from '../../data/quranRepository';
import { AudioDock } from '../audio/components/AudioDock';
import { useAyahAudio } from '../audio/useAyahAudio';
import { AyahCard } from './components/AyahCard';
import { useAyahAutoscroll } from './useAyahAutoscroll';
import type { Ayah, ReadingMode } from '../../types/content';
import type { RootStackParamList } from '../../navigation/types';

const READING_MODES: readonly SegmentOption<ReadingMode>[] = [
  { value: 'both', label: 'இரண்டும்' },
  { value: 'arabic', label: 'அரபு' },
  { value: 'tamil', label: 'தமிழ்' },
];

export function SurahReaderScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'SurahReader'>>();
  const {
    readingMode,
    setReadingMode,
    arabicFontSize,
    tamilFontSize,
    reciterId,
    bookmarks,
    isBookmarked,
    toggleBookmark,
  } = usePreferences();

  const surah = findSurah(route.params.surahId) ?? MOCK_SURAHS[0]!;
  const requestedAyah = route.params.ayahNumber;
  const targetAyah =
    typeof requestedAyah === 'number' &&
    Number.isInteger(requestedAyah) &&
    requestedAyah > 0
      ? requestedAyah
      : null;
  const { ayahs: dbAyahs } = useSurahAyahs(surah.id);
  const placeholderAyahs = useMemo(() => getPlaceholderAyahs(surah), [surah]);
  const ayahs = dbAyahs.length > 0 ? dbAyahs : placeholderAyahs;
  const isPlaceholder = ayahs.length === 0 || ayahs[0]?.isPlaceholder;
  const reciter =
    MOCK_RECITERS.find((item) => item.id === reciterId) ?? MOCK_RECITERS[0]!;

  const bookmarkedAyahs = useMemo(() => {
    const set = new Set<number>();
    for (const item of bookmarks) {
      if (item.surahId === surah.id) {
        set.add(item.ayahNumber);
      }
    }
    return set;
  }, [bookmarks, surah.id]);

  const ayahNumbers = useMemo(
    () => ayahs.map((item) => item.ayahNumber),
    [ayahs],
  );
  const audio = useAyahAudio({ surahId: surah.id, reciterId, ayahNumbers });
  const activeAyah = audio.activeAyah;
  const {
    toggle: toggleAyahAudio,
    isPlaying: isAyahPlaying,
    isBuffering: isAyahBuffering,
    audioAvailable: isAyahAudioAvailable,
  } = audio;

  const { setFlatListRef, onScrollToIndexFailed } = useAyahAutoscroll({
    surahId: surah.id,
    ayahNumbers,
    activeAyah,
    isPlaying: isAyahPlaying,
    targetAyah,
  });

  const handleAudioDockToggle = useCallback(() => {
    if (activeAyah != null) {
      toggleAyahAudio(activeAyah);
    }
  }, [activeAyah, toggleAyahAudio]);

  const handleReciteAyah = useCallback(
    (ayahNumber: number) => {
      navigation.navigate('Recitation', {
        surahId: surah.id,
        ayahNumber,
      });
    },
    [navigation, surah.id],
  );

  const handleOpenReciters = useCallback(() => {
    navigation.navigate('ReciterPicker');
  }, [navigation]);

  const handleToggleAyahBookmark = useCallback(
    (ayah: Ayah) => {
      toggleBookmark({
        id: `bookmark-${surah.id}-${ayah.ayahNumber}`,
        surahId: surah.id,
        ayahNumber: ayah.ayahNumber,
        surahName: surah.nameTamil,
        note: '',
        addedLabel: 'இன்று',
      });
    },
    [surah.id, surah.nameTamil, toggleBookmark],
  );

  const focusedAyah = activeAyah ?? targetAyah;
  const activeBookmarked =
    focusedAyah != null ? isBookmarked(surah.id, focusedAyah) : false;

  const handleHeaderBookmark = useCallback(() => {
    const bookmarkAyah = focusedAyah ?? 1;
    toggleBookmark({
      id: `bookmark-${surah.id}-${bookmarkAyah}`,
      surahId: surah.id,
      ayahNumber: bookmarkAyah,
      surahName: surah.nameTamil,
      note: '',
      addedLabel: 'இன்று',
    });
  }, [surah.id, surah.nameTamil, focusedAyah, toggleBookmark]);

  const renderHeader = useMemo(
    () => (
      <View style={{ marginBottom: theme.spacing.lg }}>
        <View style={[styles.metaRow, { marginBottom: theme.spacing.md }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
            <AppText
              variant="arabicSmall"
              color={theme.colors.textSecondary}
              style={{ fontSize: 18, lineHeight: 26 }}
            >
              {surah.nameArabic}
            </AppText>
            <View
              style={{
                width: 3,
                height: 3,
                borderRadius: 1.5,
                backgroundColor: theme.colors.textMuted,
                marginHorizontal: 8,
              }}
            />
            <AppText variant="caption" numberOfLines={1}>
              {surah.nameTransliteration}
            </AppText>
          </View>
          {isPlaceholder ? <SampleBadge /> : null}
        </View>

        <SegmentedControl
          options={READING_MODES}
          value={readingMode}
          onChange={setReadingMode}
        />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="இந்த வசனத்தை ஒலியுடன் ஓது"
          onPress={() =>
            navigation.navigate('Recitation', {
              surahId: surah.id,
              ayahNumber: focusedAyah ?? 1,
            })
          }
          style={({ pressed }) => [
            styles.reciteLink,
            {
              marginTop: theme.spacing.md,
              backgroundColor: theme.colors.primarySoft,
              borderRadius: theme.radii.pill,
              paddingHorizontal: theme.spacing.lg,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <Ionicons
            name="mic-outline"
            size={16}
            color={theme.colors.onPrimarySoft}
          />
          <AppText
            variant="label"
            color={theme.colors.onPrimarySoft}
            style={{
              fontSize: theme.fontSize.caption,
              marginHorizontal: theme.spacing.sm,
            }}
          >
            ஒலியுடன் ஓது
          </AppText>
          <Ionicons
            name="chevron-forward"
            size={14}
            color={theme.colors.onPrimarySoft}
          />
        </Pressable>

        <View
          style={{
            marginTop: theme.spacing.lg,
            borderRadius: theme.radii.xl,
            borderWidth: 1,
            borderColor: theme.colors.goldSoft,
            backgroundColor: theme.colors.surface,
            padding: theme.spacing.xl,
            alignItems: 'center',
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              marginBottom: 8,
            }}
          >
            <View
              style={{
                width: 28,
                height: StyleSheet.hairlineWidth,
                backgroundColor: theme.colors.gold,
              }}
            />
            <Ionicons
              name="star-outline"
              size={14}
              color={theme.colors.gold}
              style={{ marginHorizontal: 8 }}
            />
            <View
              style={{
                width: 28,
                height: StyleSheet.hairlineWidth,
                backgroundColor: theme.colors.gold,
              }}
            />
          </View>

          <AppText
            variant="arabic"
            align="center"
            style={{ fontSize: 30, lineHeight: 48 }}
          >
            {surah.nameArabic}
          </AppText>
          <AppText
            variant="heading"
            align="center"
            style={{ marginTop: 2, fontSize: 18 }}
          >
            {surah.nameTamil}
          </AppText>
          <AppText
            variant="caption"
            align="center"
            style={{ marginTop: 4, fontSize: 11 }}
          >
            {surah.meaningTamil} · {getRevelationLabel(surah.revelation)} ·{' '}
            {surah.ayahCount} வசனங்கள்
          </AppText>

          {surah.id !== 1 && surah.id !== 9 ? (
            <View
              style={{
                marginTop: theme.spacing.md,
                paddingTop: theme.spacing.md,
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.goldSoft,
                alignItems: 'center',
                width: '100%',
              }}
            >
              <AppText
                variant="arabic"
                align="center"
                style={{
                  fontSize: 22,
                  lineHeight: 36,
                  color: theme.colors.goldText,
                }}
              >
                بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ
              </AppText>
              <AppText
                variant="caption"
                align="center"
                color={theme.colors.textSecondary}
                style={{ marginTop: 2, fontSize: 11 }}
              >
                பேரருளாளன் பேரன்பாளன் அல்லாஹ்வின் பெயரால்
              </AppText>
            </View>
          ) : null}
        </View>

        {isPlaceholder ? (
          <Card
            tone="gold"
            style={{
              marginTop: theme.spacing.md,
              flexDirection: 'row',
              alignItems: 'flex-start',
            }}
          >
            <Ionicons
              name="flask-outline"
              size={17}
              color={theme.colors.goldText}
              style={{ marginTop: 1, marginRight: 8 }}
            />
            <AppText
              variant="caption"
              color={theme.colors.goldText}
              style={{ flex: 1, fontSize: 10, lineHeight: 16 }}
            >
              ஆஃப்லைன் தரவுத்தளத்தைப் படிக்க முடியாததால், இந்தத் திரையில்
              வடிவமைப்புக்கான மாதிரி உரை காட்டப்படுகிறது; இது குர்ஆன் வசனம்
              அல்ல.
            </AppText>
          </Card>
        ) : (
          <View
            style={{
              marginTop: theme.spacing.sm,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <Ionicons
              name="shield-checkmark-outline"
              size={13}
              color={theme.colors.primary}
            />
            <AppText
              variant="caption"
              color={theme.colors.textMuted}
              style={{ fontSize: 10 }}
            >
              உத்மானி அரபு: Tanzil · தமிழாக்கம்: ஷேக் உமர் ஷரீஃப் (QuranEnc)
            </AppText>
          </View>
        )}
      </View>
    ),
    [
      theme,
      surah,
      isPlaceholder,
      readingMode,
      setReadingMode,
      focusedAyah,
      navigation,
    ]
  );

  const renderFooter = useMemo(
    () => (
      <View
        style={{
          marginTop: theme.spacing.lg,
          flexDirection: 'row',
          alignItems: 'flex-start',
          paddingHorizontal: 4,
        }}
      >
        <Ionicons
          name="information-circle-outline"
          size={15}
          color={theme.colors.textMuted}
          style={{ marginTop: 1, marginRight: 6 }}
        />
        <AppText
          variant="caption"
          style={{ flex: 1, fontSize: 10, lineHeight: 16 }}
        >
          தோற்றம், வாசிப்புப் பயன்முறை, எழுத்துரு அளவு மற்றும் ஓதுபவர்
          சாதனத்தில் சேமிக்கப்படுகிறார்கள்; குறிப்புகள் இந்த அமர்வில் மட்டுமே
          நிலைத்திருக்கும்.
        </AppText>
      </View>
    ),
    [theme]
  );

  return (
    <Screen edges={['top', 'left', 'right']}>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />

      <ScreenHeader
        title={`${surah.id}. ${surah.nameTamil}`}
        subtitle={`${surah.ayahCount} வசனங்கள் · ${getRevelationLabel(surah.revelation)}`}
        right={
          <>
            <IconButton
              name={activeBookmarked ? 'bookmark' : 'bookmark-outline'}
              label="குறிப்பை மாற்று"
              onPress={handleHeaderBookmark}
              variant={activeBookmarked ? 'gold' : 'plain'}
            />
            <IconButton
              name="text-outline"
              label="வாசிப்பு அமைப்புகள்"
              onPress={() => navigation.navigate('Appearance')}
            />
          </>
        }
      />

      <SurahAyahList
        ayahs={ayahs}
        readingMode={readingMode}
        arabicFontSize={arabicFontSize}
        tamilFontSize={tamilFontSize}
        activeAyah={activeAyah}
        isAyahPlaying={isAyahPlaying}
        isAyahBuffering={isAyahBuffering}
        isAyahAudioAvailable={isAyahAudioAvailable}
        bookmarkedAyahs={bookmarkedAyahs}
        onToggleBookmark={handleToggleAyahBookmark}
        onTogglePlay={toggleAyahAudio}
        onRecite={handleReciteAyah}
        setFlatListRef={setFlatListRef}
        onScrollToIndexFailed={onScrollToIndexFailed}
        listHeader={renderHeader}
        listFooter={renderFooter}
        bottomInset={insets.bottom}
      />

      {activeAyah != null ? (
        <AudioDock
          player={audio.player}
          reciterName={reciter.name}
          activeLabel={`${surah.nameTamil} · வசனம் ${activeAyah}`}
          isPlaying={audio.isPlaying}
          isBuffering={audio.isBuffering}
          error={audio.error}
          bottomInset={insets.bottom}
          getRepeatOne={audio.getRepeatOne}
          subscribeRepeatOne={audio.subscribeRepeatOne}
          onToggleRepeatOne={audio.toggleRepeatOne}
          onTogglePlay={handleAudioDockToggle}
          onNext={audio.next}
          onPrevious={audio.previous}
          onOpenReciters={handleOpenReciters}
          onClose={audio.close}
        />
      ) : null}
    </Screen>
  );
}

interface SurahAyahListProps {
  ayahs: readonly Ayah[];
  readingMode: ReadingMode;
  arabicFontSize: number;
  tamilFontSize: number;
  activeAyah: number | null;
  isAyahPlaying: boolean;
  isAyahBuffering: boolean;
  isAyahAudioAvailable: boolean;
  bookmarkedAyahs: ReadonlySet<number>;
  onToggleBookmark: (ayah: Ayah) => void;
  onTogglePlay: (ayahNumber: number) => void;
  onRecite: (ayahNumber: number) => void;
  setFlatListRef: (node: FlatList<Ayah> | null) => void;
  onScrollToIndexFailed: (info: {
    index: number;
    highestMeasuredFrameIndex: number;
    averageItemLength: number;
  }) => void;
  listHeader: React.ReactElement;
  listFooter: React.ReactElement;
  bottomInset: number;
}

/**
 * Memoised virtualised ayah list tuned so upcoming verses render well ahead of
 * scrolling without Android subview clipping stalls or audio-tick re-renders.
 */
const SurahAyahList = React.memo(function SurahAyahList({
  ayahs,
  readingMode,
  arabicFontSize,
  tamilFontSize,
  activeAyah,
  isAyahPlaying,
  isAyahBuffering,
  isAyahAudioAvailable,
  bookmarkedAyahs,
  onToggleBookmark,
  onTogglePlay,
  onRecite,
  setFlatListRef,
  onScrollToIndexFailed,
  listHeader,
  listFooter,
  bottomInset,
}: SurahAyahListProps) {
  const theme = useAppTheme();

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<Ayah>) => (
      <AyahCard
        ayah={item}
        readingMode={readingMode}
        arabicFontSize={arabicFontSize}
        tamilFontSize={tamilFontSize}
        bookmarked={bookmarkedAyahs.has(item.ayahNumber)}
        active={activeAyah === item.ayahNumber}
        playing={activeAyah === item.ayahNumber && isAyahPlaying}
        buffering={activeAyah === item.ayahNumber && isAyahBuffering}
        playDisabled={!isAyahAudioAvailable}
        onToggleBookmark={onToggleBookmark}
        onTogglePlay={onTogglePlay}
        onRecite={onRecite}
      />
    ),
    [
      readingMode,
      arabicFontSize,
      tamilFontSize,
      bookmarkedAyahs,
      activeAyah,
      isAyahPlaying,
      isAyahBuffering,
      isAyahAudioAvailable,
      onToggleBookmark,
      onTogglePlay,
      onRecite,
    ],
  );

  const keyExtractor = useCallback((item: Ayah) => item.id, []);

  const renderSeparator = useCallback(
    () => (
      <View
        style={{
          height: StyleSheet.hairlineWidth * 2,
          backgroundColor: theme.colors.textMuted,
          opacity: 0.35,
          marginVertical: theme.spacing.lg,
        }}
      />
    ),
    [theme.colors.textMuted, theme.spacing.lg],
  );

  const contentContainerStyle = useMemo(
    () => ({
      padding: theme.spacing.lg,
      paddingBottom:
        activeAyah != null
          ? 136 + bottomInset
          : theme.spacing.xl + bottomInset,
    }),
    [activeAyah, bottomInset, theme.spacing.lg, theme.spacing.xl],
  );

  return (
    <FlatList<Ayah>
      ref={setFlatListRef}
      data={ayahs}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      ItemSeparatorComponent={renderSeparator}
      ListHeaderComponent={listHeader}
      ListFooterComponent={listFooter}
      contentContainerStyle={contentContainerStyle}
      showsVerticalScrollIndicator={false}
      initialNumToRender={8}
      maxToRenderPerBatch={4}
      updateCellsBatchingPeriod={25}
      windowSize={9}
      removeClippedSubviews={false}
      onScrollToIndexFailed={onScrollToIndexFailed}
    />
  );
});

const styles = StyleSheet.create({
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reciteLink: {
    minHeight: 44,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
  },
});
