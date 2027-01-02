import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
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
import { isReciterAudioAvailable } from '../audio/audioSource';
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

const PREPEND_INITIAL_BUFFER = 6;
const PREPEND_BATCH_SIZE = 15;
const PREPEND_THRESHOLD_PX = 600;
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 30 };

interface AudioSnapshot {
  activeAyah: number | null;
  isPlaying: boolean;
  isBuffering: boolean;
}

const INITIAL_AUDIO_SNAPSHOT: AudioSnapshot = {
  activeAyah: null,
  isPlaying: false,
  isBuffering: false,
};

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
  const ayahs = useMemo(
    () => (dbAyahs.length > 0 ? dbAyahs : getPlaceholderAyahs(surah)),
    [dbAyahs, surah],
  );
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
  const [audioSession, setAudioSession] = useState<{
    initialAyah: number;
    seq: number;
  } | null>(null);
  const [audioSnapshot, setAudioSnapshot] = useState<AudioSnapshot>(
    INITIAL_AUDIO_SNAPSHOT,
  );
  const audioToggleRef = useRef<((ayahNumber: number) => void) | null>(null);
  const isAyahAudioAvailable = isReciterAudioAvailable(reciterId);

  const activeAyah = audioSession ? audioSnapshot.activeAyah : null;
  const isAyahPlaying = audioSession ? audioSnapshot.isPlaying : false;
  const isAyahBuffering = audioSession ? audioSnapshot.isBuffering : false;

  const toggleAyahAudio = useCallback((ayahNumber: number) => {
    if (audioToggleRef.current) {
      audioToggleRef.current(ayahNumber);
      return;
    }
    setAudioSession((prev) => ({
      initialAyah: ayahNumber,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, []);

  const handleAudioSnapshot = useCallback((next: AudioSnapshot) => {
    setAudioSnapshot((prev) =>
      prev.activeAyah === next.activeAyah &&
      prev.isPlaying === next.isPlaying &&
      prev.isBuffering === next.isBuffering
        ? prev
        : next,
    );
  }, []);

  const handleAudioClosed = useCallback(() => {
    audioToggleRef.current = null;
    setAudioSession(null);
    setAudioSnapshot(INITIAL_AUDIO_SNAPSHOT);
  }, []);

  const targetIndex = useMemo(() => {
    if (targetAyah == null) {
      return null;
    }
    const index = ayahNumbers.indexOf(targetAyah);
    return index >= 0 ? index : null;
  }, [ayahNumbers, targetAyah]);

  const targetKey = `${surah.id}:${targetAyah ?? 0}`;
  const initialWindowStart =
    targetIndex != null && targetIndex > 0 ? targetIndex : 0;
  const [windowState, setWindowState] = useState(() => ({
    key: targetKey,
    start: initialWindowStart,
  }));
  const windowStart =
    windowState.key === targetKey ? windowState.start : initialWindowStart;

  const visibleAyahs = useMemo(
    () => (windowStart > 0 ? ayahs.slice(windowStart) : ayahs),
    [ayahs, windowStart],
  );
  const visibleAyahNumbers = useMemo(
    () =>
      windowStart > 0 ? ayahNumbers.slice(windowStart) : ayahNumbers,
    [ayahNumbers, windowStart],
  );

  // If audio jumps to an ayah before the sliced window (e.g. "previous" button),
  // expand the window automatically so it can be scrolled into view.
  const effectiveWindowStart = useMemo(() => {
    if (activeAyah == null || windowStart === 0) {
      return windowStart;
    }
    const activeIndex = ayahNumbers.indexOf(activeAyah);
    if (activeIndex >= 0 && activeIndex < windowStart) {
      return activeIndex;
    }
    return windowStart;
  }, [activeAyah, ayahNumbers, windowStart]);

  const renderAyahs = useMemo(
    () =>
      effectiveWindowStart > 0
        ? ayahs.slice(effectiveWindowStart)
        : visibleAyahs,
    [ayahs, effectiveWindowStart, visibleAyahs],
  );
  const renderAyahNumbers = useMemo(
    () =>
      effectiveWindowStart > 0
        ? ayahNumbers.slice(effectiveWindowStart)
        : visibleAyahNumbers,
    [ayahNumbers, effectiveWindowStart, visibleAyahNumbers],
  );

  const lastPrependStartRef = useRef<number | null>(null);

  const prependPreviousAyahs = useCallback(
    (count: number) => {
      setWindowState((prev) => {
        const currentStart =
          prev.key === targetKey ? prev.start : initialWindowStart;
        const baseStart = Math.min(currentStart, effectiveWindowStart);
        if (baseStart <= 0) {
          return prev;
        }
        return {
          key: targetKey,
          start: Math.max(0, baseStart - count),
        };
      });
    },
    [effectiveWindowStart, initialWindowStart, targetKey],
  );

  // Immediately warm a small buffer above the deep-linked ayah after frame 1
  // so pulling down to scroll upward works naturally without any extra button.
  useEffect(() => {
    lastPrependStartRef.current = null;
    if (initialWindowStart <= 0) {
      return undefined;
    }
    const frameId = requestAnimationFrame(() => {
      prependPreviousAyahs(PREPEND_INITIAL_BUFFER);
    });
    return () => cancelAnimationFrame(frameId);
    // Intentionally runs once per deep-link targetKey so frame 1 lands directly on targetAyah.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey, initialWindowStart]);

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

  const { setFlatListRef, onScrollToIndexFailed } = useAyahAutoscroll({
    surahId: surah.id,
    ayahNumbers: renderAyahNumbers,
    activeAyah,
    isPlaying: isAyahPlaying,
    // When sliced directly to targetAyah, it is already at index 0 on frame 1.
    targetAyah: effectiveWindowStart > 0 ? null : targetAyah,
  });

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

  const handleOpenAppearance = useCallback(() => {
    navigation.navigate('Appearance');
  }, [navigation]);

  const [visibleAyahState, setVisibleAyahState] = useState<{
    surahId: number;
    ayahNumber: number;
  } | null>(null);
  const handleViewableItemsChanged = useCallback(
    ({
      viewableItems,
    }: {
      viewableItems: { item: Ayah | null; isViewable: boolean }[];
    }) => {
      const first = viewableItems.find(
        (token) => token.isViewable && token.item != null,
      );
      if (!first?.item) return;
      const ayahNumber = first.item.ayahNumber;
      setVisibleAyahState((prev) =>
        prev?.surahId === surah.id && prev.ayahNumber === ayahNumber
          ? prev
          : { surahId: surah.id, ayahNumber },
      );
    },
    [surah.id],
  );
  const visibleAyah =
    visibleAyahState?.surahId === surah.id
      ? visibleAyahState.ayahNumber
      : null;

  const handleToggleAyahBookmark = useCallback(
    (ayah: Ayah) => {
      toggleBookmark({
        id: `bookmark-${surah.id}-${ayah.ayahNumber}`,
        surahId: surah.id,
        ayahNumber: ayah.ayahNumber,
        surahName: surah.nameTamil,
        note: '',
        addedLabel: 'இன்று',
        createdAt: Date.now(),
      });
    },
    [surah.id, surah.nameTamil, toggleBookmark],
  );

  const focusedAyah = activeAyah ?? visibleAyah ?? targetAyah;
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
      createdAt: Date.now(),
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
        ) : null}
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
              onPress={handleOpenAppearance}
            />
          </>
        }
      />

      <SurahAyahList
        key={`${surah.id}:${targetAyah ?? 0}`}
        ayahs={renderAyahs}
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
        onScroll={effectiveWindowStart > 0 ? handleListScroll : undefined}
        onViewableItemsChanged={handleViewableItemsChanged}
        maintainVisiblePosition={effectiveWindowStart > 0}
        listHeader={effectiveWindowStart > 0 ? undefined : renderHeader}
        bottomInset={insets.bottom}
      />

      {audioSession ? (
        <SurahAudioController
          surahId={surah.id}
          surahName={surah.nameTamil}
          reciterId={reciterId}
          reciterName={reciter.name}
          ayahNumbers={ayahNumbers}
          initialAyah={audioSession.initialAyah}
          initialSeq={audioSession.seq}
          bottomInset={insets.bottom}
          toggleRef={audioToggleRef}
          onSnapshot={handleAudioSnapshot}
          onOpenReciters={handleOpenReciters}
          onClosed={handleAudioClosed}
        />
      ) : null}
    </Screen>
  );
}

/**
 * Lazily mounts `useAyahAudio` only after the user presses Play so opening a
 * Surah never creates a native ExoPlayer instance during the push transition.
 */
function SurahAudioController({
  surahId,
  surahName,
  reciterId,
  reciterName,
  ayahNumbers,
  initialAyah,
  initialSeq,
  bottomInset,
  toggleRef,
  onSnapshot,
  onOpenReciters,
  onClosed,
}: {
  surahId: number;
  surahName: string;
  reciterId: string;
  reciterName: string;
  ayahNumbers: readonly number[];
  initialAyah: number;
  initialSeq: number;
  bottomInset: number;
  toggleRef: React.MutableRefObject<((ayahNumber: number) => void) | null>;
  onSnapshot: (snapshot: AudioSnapshot) => void;
  onOpenReciters: () => void;
  onClosed: () => void;
}) {
  const audio = useAyahAudio({ surahId, reciterId, ayahNumbers });
  const { toggle, activeAyah, isPlaying, isBuffering, close } = audio;
  const lastSeqRef = useRef(0);

  useEffect(() => {
    toggleRef.current = toggle;
    return () => {
      if (toggleRef.current === toggle) {
        toggleRef.current = null;
      }
    };
  }, [toggle, toggleRef]);

  useEffect(() => {
    if (lastSeqRef.current === initialSeq) return;
    lastSeqRef.current = initialSeq;
    toggle(initialAyah);
  }, [initialAyah, initialSeq, toggle]);

  useEffect(() => {
    onSnapshot({ activeAyah, isPlaying, isBuffering });
  }, [activeAyah, isBuffering, isPlaying, onSnapshot]);

  const handleToggle = useCallback(() => {
    if (activeAyah != null) {
      toggle(activeAyah);
    }
  }, [activeAyah, toggle]);

  const handleClose = useCallback(() => {
    close();
    onClosed();
  }, [close, onClosed]);

  if (activeAyah == null) {
    return null;
  }

  return (
    <AudioDock
      player={audio.player}
      reciterName={reciterName}
      activeLabel={`${surahName} · வசனம் ${activeAyah}`}
      isPlaying={isPlaying}
      isBuffering={isBuffering}
      error={audio.error}
      bottomInset={bottomInset}
      getRepeatOne={audio.getRepeatOne}
      subscribeRepeatOne={audio.subscribeRepeatOne}
      onToggleRepeatOne={audio.toggleRepeatOne}
      onTogglePlay={handleToggle}
      onNext={audio.next}
      onPrevious={audio.previous}
      onOpenReciters={onOpenReciters}
      onClose={handleClose}
    />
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
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onViewableItemsChanged: (info: {
    viewableItems: { item: Ayah | null; isViewable: boolean }[];
  }) => void;
  maintainVisiblePosition: boolean;
  listHeader?: React.ReactElement;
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
  onScroll,
  onViewableItemsChanged,
  maintainVisiblePosition,
  listHeader,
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

  const maintainVisibleContentPosition = useMemo(
    () => (maintainVisiblePosition ? { minIndexForVisible: 0 } : undefined),
    [maintainVisiblePosition],
  );

  return (
    <FlatList<Ayah>
      ref={setFlatListRef}
      data={ayahs}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      ItemSeparatorComponent={renderSeparator}
      ListHeaderComponent={listHeader}
      contentContainerStyle={contentContainerStyle}
      maintainVisibleContentPosition={maintainVisibleContentPosition}
      onScroll={onScroll}
      onViewableItemsChanged={onViewableItemsChanged}
      viewabilityConfig={VIEWABILITY_CONFIG}
      scrollEventThrottle={16}
      showsVerticalScrollIndicator={false}
      initialNumToRender={3}
      maxToRenderPerBatch={3}
      updateCellsBatchingPeriod={40}
      windowSize={7}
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
