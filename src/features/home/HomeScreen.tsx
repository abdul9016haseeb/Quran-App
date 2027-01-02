import Ionicons from '@expo/vector-icons/Ionicons';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme, usePreferences } from '../../app/providers/PreferencesProvider';
import { useNotifyHomeReady } from '../../app/startupReadiness';
import { AppText } from '../../components/ui/AppText';
import { Card } from '../../components/ui/Card';
import { IconButton, type IoniconName } from '../../components/ui/IconButton';
import { Pill } from '../../components/ui/Pill';
import { SectionHeading } from '../../components/ui/SectionHeading';
import {
  APP_NAME_ARABIC,
  APP_NAME_TAMIL,
  APP_TAGLINE,
} from '../../constants/app';
import { useLiveClock } from '../../hooks/useLiveClock';
import {
  computeNextPrayer,
  formatCountdownTamil,
  getMethodLabel,
} from '../prayer/prayerCalculator';
import type { RootStackParamList } from '../../navigation/types';
import { GoToAyahModal } from './components/GoToAyahModal';

const continueTarget = { surahId: 2, ayah: 255 };

export function HomeScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { resolvedMode, setThemePreference } = usePreferences();
  const [goToAyahOpen, setGoToAyahOpen] = useState(false);
  const handleRootLayout = useNotifyHomeReady();

  const openSettingsTab = useCallback(
    () => navigation.navigate('MainTabs', { screen: 'Settings' }),
    [navigation],
  );
  const openPrayerTab = useCallback(
    () => navigation.navigate('MainTabs', { screen: 'Prayer' }),
    [navigation],
  );
  const openQuranTab = useCallback(
    () => navigation.navigate('MainTabs', { screen: 'Quran' }),
    [navigation],
  );

  return (
    <View
      onLayout={handleRootLayout}
      style={{ flex: 1, backgroundColor: theme.colors.background }}
    >
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={{ paddingBottom: theme.spacing.xxl }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={{
            backgroundColor: theme.colors.header,
            paddingTop: insets.top + 10,
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: 66,
            borderBottomLeftRadius: 30,
            borderBottomRightRadius: 30,
            overflow: 'hidden',
          }}
        >
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: 220,
              height: 220,
              borderRadius: 110,
              backgroundColor: 'rgba(255,255,255,0.05)',
              right: -70,
              top: -80,
            }}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: 120,
              height: 120,
              borderRadius: 60,
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.10)',
              right: 30,
              bottom: -30,
            }}
          />

          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <AppText
                  variant="arabicSmall"
                  color={theme.colors.gold}
                  style={{ fontSize: 18, lineHeight: 24 }}
                >
                  {APP_NAME_ARABIC}
                </AppText>
                <View
                  style={{
                    width: 4,
                    height: 4,
                    borderRadius: 2,
                    backgroundColor: theme.colors.gold,
                    marginHorizontal: 8,
                  }}
                />
                <AppText
                  variant="caption"
                  color={theme.colors.headerMuted}
                  style={{ letterSpacing: 0.8, fontSize: 10 }}
                >
                  TAMIL QURAN
                </AppText>
              </View>
              <AppText
                variant="title"
                color={theme.colors.headerText}
                style={{ fontSize: 27, lineHeight: 36, marginTop: 2 }}
              >
                {APP_NAME_TAMIL}
              </AppText>
              <AppText
                variant="caption"
                color={theme.colors.headerMuted}
                style={{ marginTop: 1 }}
              >
                {APP_TAGLINE}
              </AppText>
            </View>

            <View style={{ flexDirection: 'row', gap: 6 }}>
              <IconButton
                name="compass-outline"
                label="கிப்லா திசை"
                onPress={() => navigation.navigate('Qibla')}
                variant="onGreen"
              />
              <IconButton
                name={resolvedMode === 'dark' ? 'sunny-outline' : 'moon-outline'}
                label="தோற்ற முறையை மாற்று"
                onPress={() =>
                  setThemePreference(resolvedMode === 'dark' ? 'light' : 'dark')
                }
                variant="onGreen"
              />
              <IconButton
                name="settings-outline"
                label="அமைப்புகள்"
                onPress={openSettingsTab}
                variant="onGreen"
              />
            </View>
          </View>
        </View>

        <View style={{ paddingHorizontal: theme.spacing.lg }}>
          <NextPrayerCard onOpenPrayer={openPrayerTab} />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`மாதிரித் தொடர் வாசிப்பு: அல்பகரா, வசனம் ${continueTarget.ayah}`}
            onPress={() =>
              navigation.navigate('SurahReader', {
                surahId: continueTarget.surahId,
              })
            }
            style={({ pressed }) => [
              {
                marginTop: theme.spacing.lg,
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                borderWidth: 1,
                borderRadius: theme.radii.lg,
                padding: theme.spacing.lg,
                flexDirection: 'row',
                alignItems: 'center',
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: theme.colors.primarySoft,
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: theme.spacing.md,
              }}
            >
              <Ionicons
                name="book-outline"
                size={20}
                color={theme.colors.primary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="caption" color={theme.colors.textMuted}>
                தொடர் வாசிப்பு · மாதிரி
              </AppText>
              <AppText variant="subheading" style={{ marginTop: 1 }}>
                அல்பகரா · வசனம் {continueTarget.ayah}
              </AppText>
              <AppText variant="caption" style={{ fontSize: 10 }}>
                பாகம் 3 · தமிழ் மொழிபெயர்ப்புடன்
              </AppText>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <AppText
                variant="label"
                color={theme.colors.primary}
                style={{ fontSize: 11 }}
              >
                தொடர்
              </AppText>
              <Ionicons
                name="chevron-forward"
                size={16}
                color={theme.colors.textMuted}
                style={{ marginTop: 4 }}
              />
            </View>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="குர்ஆனைப் படிக்கத் தொடங்கு"
            onPress={openQuranTab}
            style={({ pressed }) => [
              {
                marginTop: theme.spacing.lg,
                backgroundColor: theme.colors.header,
                borderRadius: theme.radii.xl,
                padding: theme.spacing.xl,
                overflow: 'hidden',
                opacity: pressed ? 0.92 : 1,
              },
            ]}
          >
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                width: 170,
                height: 170,
                borderRadius: 85,
                backgroundColor: 'rgba(255,255,255,0.05)',
                right: -50,
                top: -50,
              }}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <AppText
                  variant="caption"
                  color={theme.colors.gold}
                  style={{ fontSize: 10, letterSpacing: 1 }}
                >
                  அல் குர்ஆன்
                </AppText>
                <AppText
                  variant="heading"
                  color={theme.colors.headerText}
                  style={{ fontSize: 21, lineHeight: 30, marginTop: 3 }}
                >
                  அமைதியுடன்{'\n'}வாசிக்கத் தொடங்குங்கள்
                </AppText>
                <AppText
                  variant="caption"
                  color={theme.colors.headerMuted}
                  style={{ marginTop: 4 }}
                >
                  114 அத்தியாயங்கள் · தமிழ் விளக்கம்
                </AppText>
                <View
                  style={{
                    marginTop: theme.spacing.md,
                    alignSelf: 'flex-start',
                    backgroundColor: theme.colors.headerText,
                    borderRadius: theme.radii.pill,
                    paddingHorizontal: 16,
                    paddingVertical: 9,
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}
                >
                  <AppText
                    variant="label"
                    color={theme.colors.headerDeep}
                    style={{ fontSize: 12 }}
                  >
                    படிக்க
                  </AppText>
                  <Ionicons
                    name="arrow-forward"
                    size={15}
                    color={theme.colors.headerDeep}
                    style={{ marginLeft: 6 }}
                  />
                </View>
              </View>

              <View
                style={{
                  width: 100,
                  height: 100,
                  borderRadius: 50,
                  borderWidth: 1.5,
                  borderColor: theme.colors.gold,
                  backgroundColor: theme.colors.headerDeep,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <View
                  style={{
                    width: 82,
                    height: 82,
                    borderRadius: 41,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: 'rgba(197,160,89,0.45)',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AppText
                    variant="arabic"
                    color={theme.colors.gold}
                    style={{ fontSize: 24, lineHeight: 40 }}
                  >
                    القرآن
                  </AppText>
                </View>
              </View>
            </View>
          </Pressable>

          <View
            style={{
              marginTop: theme.spacing.lg,
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderWidth: 1,
              borderRadius: theme.radii.pill,
              flexDirection: 'row',
              alignItems: 'center',
              paddingVertical: 4,
            }}
          >
            <QuickAction
              icon="search-outline"
              label="தேடல்"
              onPress={() => setGoToAyahOpen(true)}
            />
            <View
              style={{
                width: StyleSheet.hairlineWidth,
                height: 22,
                backgroundColor: theme.colors.divider,
              }}
            />
            <QuickAction
              icon="compass-outline"
              label="கிப்லா"
              onPress={() => navigation.navigate('Qibla')}
            />
            <View
              style={{
                width: StyleSheet.hairlineWidth,
                height: 22,
                backgroundColor: theme.colors.divider,
              }}
            />
            <QuickAction
              icon="bookmark-outline"
              label="குறிப்புகள்"
              onPress={() => navigation.navigate('Bookmarks')}
            />
          </View>

          <SectionHeading
            title="கூடுதல்"
            style={{ marginTop: theme.spacing.xxl, marginBottom: theme.spacing.md }}
          />

          <View style={[styles.grid, { rowGap: theme.spacing.md }]}>
            <ExploreCard
              icon="options-outline"
              title="வாசிப்பு அனுபவம்"
              caption="எழுத்துரு அளவு, தோற்றம்"
              onPress={() => navigation.navigate('Appearance')}
            />
            <ExploreCard
              icon="mic-outline"
              title="ஓதுபவர் தேர்வு"
              caption="ஒலி அமைப்புகள்"
              onPress={() => navigation.navigate('ReciterPicker')}
            />
            <ExploreCard
              icon="time-outline"
              title="தொழுகை நேரம்"
              caption="இன்றைய அட்டவணை"
              onPress={openPrayerTab}
            />
            <ExploreCard
              icon="mic-circle-outline"
              title="ஒலியுடன் ஓது"
              caption="ஓதும்போது அரபு சொற்கள் தோன்றும்"
              badge="மாதிரி"
              tone="recitation"
              onPress={() => navigation.navigate('Recitation')}
            />
          </View>
        </View>
      </ScrollView>

      <GoToAyahModal
        visible={goToAyahOpen}
        onClose={() => setGoToAyahOpen(false)}
        onSelect={(surahId, ayahNumber) =>
          navigation.navigate('SurahReader', { surahId, ayahNumber })
        }
      />
    </View>
  );
}

function NextPrayerCard({ onOpenPrayer }: { onOpenPrayer: () => void }) {
  const theme = useAppTheme();
  const { prayerSettings } = usePreferences();
  const now = useLiveClock(30_000);
  const nextPrayer = computeNextPrayer(prayerSettings, now);

  return (
        <Card
          elevated
          style={{ marginTop: -52, borderRadius: theme.radii.lg }}
        >
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Ionicons
                name={
                  prayerSettings.location.source === 'gps'
                    ? 'locate-outline'
                    : 'location-outline'
                }
                size={15}
                color={theme.colors.textSecondary}
              />
              <AppText
                variant="caption"
                color={theme.colors.textSecondary}
                style={{ marginLeft: 3 }}
              >
                {prayerSettings.location.nameTamil}
              </AppText>
            </View>
            <AppText
              variant="caption"
              color={theme.colors.textMuted}
              style={{ fontSize: 10 }}
            >
              {getMethodLabel(prayerSettings.method)}
            </AppText>
          </View>

          <View
            style={[
              styles.rowBetween,
              {
                marginTop: theme.spacing.sm,
                gap: theme.spacing.sm,
                flexWrap: 'wrap',
              },
            ]}
          >
            <View style={{ flexShrink: 0 }}>
              <AppText
                variant="subheading"
                color={theme.colors.primary}
                style={{ fontFamily: theme.fonts.serifSemiBold }}
              >
                {nextPrayer.prayer.nameTamil}
              </AppText>
              <AppText
                variant="display"
                numberOfLines={1}
                style={{
                  fontVariant: ['tabular-nums'],
                  marginTop: 1,
                }}
              >
                {nextPrayer.prayer.time}
              </AppText>
            </View>
            <Pill
              label="தொழுகை நேரம்"
              icon="arrow-forward"
              iconPosition="right"
              onPress={onOpenPrayer}
            />
          </View>

          <View
            style={{
              marginTop: 8,
              paddingTop: 10,
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: theme.colors.divider,
            }}
          >
            <AppText variant="caption" style={{ fontSize: 11 }}>
              {nextPrayer.isTomorrow ? 'நாளை ' : 'அடுத்த தொழுகை · '}
              {formatCountdownTamil(nextPrayer.minutesRemaining)}
            </AppText>
          </View>
        </Card>
  );
}

function QuickAction({
  icon,
  label,
  onPress,
}: {
  icon: IoniconName;
  label: string;
  onPress: () => void;
}) {
  const theme = useAppTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 10,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <Ionicons name={icon} size={17} color={theme.colors.primary} />
      <AppText
        variant="label"
        color={theme.colors.text}
        style={{ fontSize: 11, marginLeft: 5 }}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

function ExploreCard({
  icon,
  title,
  caption,
  badge,
  tone = 'default',
  onPress,
}: {
  icon: IoniconName;
  title: string;
  caption: string;
  badge?: string;
  tone?: 'default' | 'recitation';
  onPress?: () => void;
}) {
  const theme = useAppTheme();
  const isRecitation = tone === 'recitation';
  const iconContainerColor = isRecitation
    ? theme.colors.primarySoft
    : theme.colors.goldSoft;
  const iconColor = isRecitation ? theme.colors.primary : theme.colors.goldText;
  const borderColor = isRecitation
    ? theme.colors.borderStrong
    : theme.colors.border;

  const content = (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: theme.spacing.md,
        }}
      >
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: theme.radii.sm,
            backgroundColor: iconContainerColor,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={icon} size={19} color={iconColor} />
        </View>
        {badge ? (
          <View
            style={{
              paddingHorizontal: 7,
              paddingVertical: 3,
              borderRadius: theme.radii.xs,
              backgroundColor: theme.colors.goldSoft,
            }}
          >
            <AppText
              variant="label"
              color={theme.colors.goldText}
              style={{ fontSize: 9, letterSpacing: 0.2 }}
            >
              {badge}
            </AppText>
          </View>
        ) : null}
      </View>
      <AppText variant="subheading" style={{ fontSize: 15 }}>
        {title}
      </AppText>
      <AppText variant="caption" style={{ fontSize: 10, marginTop: 2 }}>
        {caption}
      </AppText>
    </>
  );

  const cardStyle = {
    width: '48.4%' as const,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor,
    borderRadius: theme.radii.lg,
    padding: theme.spacing.lg,
  };

  if (!onPress) {
    return (
      <View
        accessibilityLabel={badge ? `${title}, ${badge}` : title}
        style={cardStyle}
      >
        {content}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [cardStyle, { opacity: pressed ? 0.75 : 1 }]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
});
