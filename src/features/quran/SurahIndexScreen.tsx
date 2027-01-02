import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { useAppTheme, usePreferences } from '../../app/providers/PreferencesProvider';
import { AppText } from '../../components/ui/AppText';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { IconButton } from '../../components/ui/IconButton';
import { Screen } from '../../components/ui/Screen';
import { SearchField } from '../../components/ui/SearchField';
import {
  SegmentedControl,
  type SegmentOption,
} from '../../components/ui/SegmentedControl';
import { MOCK_SURAHS, TOTAL_SURAH_COUNT } from '../../data/mock/surahs';
import type { Surah } from '../../types/content';
import { SurahRow } from './components/SurahRow';
import type { RootStackParamList } from '../../navigation/types';

type ListMode = 'surah' | 'juz' | 'page';

const MODES: readonly SegmentOption<ListMode>[] = [
  { value: 'surah', label: 'அத்தியாயம்' },
  { value: 'juz', label: 'ஜுஸ்' },
  { value: 'page', label: 'பக்கம்' },
];

export function SurahIndexScreen() {
  const theme = useAppTheme();
  const { bookmarks } = usePreferences();
  const latestBookmark = bookmarks[0] ?? null;
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<ListMode>('surah');

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return MOCK_SURAHS;
    }

    return MOCK_SURAHS.filter((surah) => {
      return (
        surah.nameTamil.toLowerCase().includes(needle) ||
        surah.nameTransliteration.toLowerCase().includes(needle) ||
        surah.nameArabic.includes(needle) ||
        String(surah.id) === needle
      );
    });
  }, [query]);

  const renderHeader = useMemo(
    () => (
      <View style={{ marginBottom: theme.spacing.sm }}>
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder="அத்தியாயம் அல்லது எண் தேடுங்கள்…"
        />

        {latestBookmark ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`தொடர் வாசிப்பு: ${latestBookmark.surahName}, வசனம் ${latestBookmark.ayahNumber}`}
            onPress={() =>
              navigation.navigate('SurahReader', {
                surahId: latestBookmark.surahId,
                ayahNumber: latestBookmark.ayahNumber,
              })
            }
            style={({ pressed }) => [
              {
                marginTop: theme.spacing.md,
                borderRadius: theme.radii.md,
                backgroundColor: theme.colors.primarySoft,
                padding: theme.spacing.md,
                flexDirection: 'row',
                alignItems: 'center',
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                backgroundColor: theme.colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: 10,
              }}
            >
              <Ionicons
                name="bookmark"
                size={17}
                color={theme.colors.primary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <AppText
                variant="caption"
                color={theme.colors.onPrimarySoft}
                style={{ fontSize: 10 }}
              >
                தொடர் வாசிப்பு · கடைசி குறிப்பு
              </AppText>
              <AppText
                variant="subheading"
                color={theme.colors.onPrimarySoft}
                style={{ fontSize: 15 }}
              >
                {latestBookmark.surahName} : வசனம் {latestBookmark.ayahNumber}
              </AppText>
            </View>
            <Ionicons
              name="arrow-forward"
              size={17}
              color={theme.colors.onPrimarySoft}
            />
          </Pressable>
        ) : null}

        <View style={{ marginTop: theme.spacing.lg }}>
          <SegmentedControl options={MODES} value={mode} onChange={setMode} />
        </View>

        {mode === 'surah' && query ? (
          <View
            style={[
              styles.rowBetween,
              { marginTop: theme.spacing.lg, marginBottom: 6 },
            ]}
          >
            <AppText variant="caption">
              {`${filtered.length} முடிவுகள்`}
            </AppText>
          </View>
        ) : null}
      </View>
    ),
    [query, navigation, mode, filtered.length, latestBookmark, theme]
  );

  const handleSelectSurah = useCallback(
    (surahId: number) => {
      navigation.navigate('SurahReader', { surahId });
    },
    [navigation]
  );

  const renderSurahRow = useCallback(
    ({ item, index }: ListRenderItemInfo<Surah>) => {
      const isFirst = index === 0;
      const isLast = index === filtered.length - 1;
      return (
        <View
          style={[
            styles.rowFrame,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderTopWidth: isFirst ? 1 : 0,
              borderBottomWidth: isLast ? 1 : 0,
              borderTopLeftRadius: isFirst ? theme.radii.lg : 0,
              borderTopRightRadius: isFirst ? theme.radii.lg : 0,
              borderBottomLeftRadius: isLast ? theme.radii.lg : 0,
              borderBottomRightRadius: isLast ? theme.radii.lg : 0,
            },
          ]}
        >
          <SurahRow
            surah={item}
            showDivider={!isLast}
            onSelect={handleSelectSurah}
          />
        </View>
      );
    },
    [filtered.length, handleSelectSurah, theme]
  );

  const keyExtractor = useCallback((item: Surah) => String(item.id), []);

  const contentContainerStyle = useMemo(
    () => ({
      paddingHorizontal: theme.spacing.lg,
      paddingBottom: theme.spacing.xxxl,
    }),
    [theme.spacing.lg, theme.spacing.xxxl]
  );

  const emptyListFooter = useMemo(
    () =>
      mode === 'surah' && filtered.length === 0 ? (
        <Card style={{ marginTop: theme.spacing.md }}>
          <EmptyState
            icon="search-outline"
            title="முடிவுகள் இல்லை"
            description="வேறு அத்தியாயப் பெயர் அல்லது எண்ணை முயலுங்கள்."
          />
        </Card>
      ) : undefined,
    [filtered.length, mode, theme.spacing.md]
  );

  return (
    <Screen edges={['top', 'left', 'right']}>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />

      <View
        style={{
          paddingHorizontal: theme.spacing.lg,
          paddingTop: 6,
          paddingBottom: 10,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <View style={{ flex: 1 }}>
          <AppText variant="title">குர்ஆன்</AppText>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}
          >
            <AppText variant="caption">
              {TOTAL_SURAH_COUNT} அத்தியாயங்கள் · தமிழ்
            </AppText>
          </View>
        </View>
        <IconButton
          name="search-outline"
          label="தேடல்"
          onPress={() => navigation.navigate('Search')}
        />
        <IconButton
          name="settings-outline"
          label="அமைப்புகள்"
          onPress={() => navigation.navigate('MainTabs', { screen: 'Settings' })}
        />
      </View>

      {mode === 'surah' ? (
        <FlatList<Surah>
          data={filtered}
          keyExtractor={keyExtractor}
          renderItem={renderSurahRow}
          ListHeaderComponent={renderHeader}
          ListFooterComponent={emptyListFooter}
          contentContainerStyle={contentContainerStyle}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        />
      ) : (
        <View style={{ paddingHorizontal: theme.spacing.lg }}>
          {renderHeader}
          <Card style={{ marginTop: theme.spacing.lg }}>
            <EmptyState
              icon={mode === 'juz' ? 'albums-outline' : 'document-outline'}
              title={mode === 'juz' ? 'ஜுஸ் பிரிவு' : 'பக்கம் பிரிவு'}
              description="இந்த வழிசெலுத்தல் முறை அடுத்த கட்டத்தில் இணைக்கப்படும். தற்போது அத்தியாய வரிசையைப் பயன்படுத்துங்கள்."
              actionLabel="அத்தியாயங்களுக்குத் திரும்பு"
              onAction={() => setMode('surah')}
            />
          </Card>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowFrame: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
    overflow: 'hidden',
  },
});
