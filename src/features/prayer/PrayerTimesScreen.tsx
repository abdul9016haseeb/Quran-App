import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { useAppTheme, usePreferences } from '../../app/providers/PreferencesProvider';
import { AppText } from '../../components/ui/AppText';
import { Card } from '../../components/ui/Card';
import { IconButton } from '../../components/ui/IconButton';
import { Screen } from '../../components/ui/Screen';
import {
  SegmentedControl,
  type SegmentOption,
} from '../../components/ui/SegmentedControl';
import { useLiveClock } from '../../hooks/useLiveClock';
import {
  DEFAULT_PRAYER_OFFSETS,
  clampPrayerOffset,
} from '../../services/storage/preferenceSchema';
import { LocationMethodModal } from './components/LocationMethodModal';
import { PrayerRow } from './components/PrayerRow';
import {
  TAMIL_MONTHS,
  computeDailyPrayerSchedule,
  computeMonthlyPrayerSchedule,
  computeNextPrayer,
  computeQiblaBearing,
  formatCountdownTamil,
  getMadhabLabelTamil,
  getMethodLabel,
  hasAnyPrayerOffset,
  type PrayerId,
} from './prayerCalculator';
import type { RootStackParamList } from '../../navigation/types';

type PrayerView = 'today' | 'tomorrow' | 'month';

const VIEWS: readonly SegmentOption<PrayerView>[] = [
  { value: 'today', label: 'இன்று' },
  { value: 'tomorrow', label: 'நாளை' },
  { value: 'month', label: 'மாதவாரி' },
];

export function PrayerTimesScreen() {
  const theme = useAppTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { prayerSettings, setPrayerSettings } = usePreferences();
  const now = useLiveClock();
  const [view, setView] = useState<PrayerView>('today');
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [monthOffset, setMonthOffset] = useState(0);

  const hours = now.getHours();
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  const meridiem = hours < 12 ? 'AM' : 'PM';

  const dayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const minuteKey = `${dayKey}-${now.getHours()}-${now.getMinutes()}`;

  const todaySchedule = useMemo(
    () =>
      computeDailyPrayerSchedule(
        prayerSettings.location.latitude,
        prayerSettings.location.longitude,
        now,
        prayerSettings.method,
        prayerSettings.madhab,
        prayerSettings.offsets,
      ),
    // Recompute only when date, location, method, madhab, or offsets change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayKey, prayerSettings],
  );

  const tomorrowSchedule = useMemo(() => {
    const tomorrow = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
    );
    return computeDailyPrayerSchedule(
      prayerSettings.location.latitude,
      prayerSettings.location.longitude,
      tomorrow,
      prayerSettings.method,
      prayerSettings.madhab,
      prayerSettings.offsets,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey, prayerSettings]);

  const nextPrayer = useMemo(
    () => computeNextPrayer(prayerSettings, now),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [minuteKey, prayerSettings],
  );

  const selectedMonthDate = useMemo(
    () => new Date(now.getFullYear(), now.getMonth() + monthOffset, 1),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayKey, monthOffset],
  );
  const selectedYear = selectedMonthDate.getFullYear();
  const selectedMonthIndex = selectedMonthDate.getMonth();
  const selectedMonthLabel = `${TAMIL_MONTHS[selectedMonthIndex] ?? ''} ${selectedYear}`;

  const monthlyRows = useMemo(
    () =>
      computeMonthlyPrayerSchedule(
        prayerSettings,
        selectedYear,
        selectedMonthIndex,
      ),
    [prayerSettings, selectedMonthIndex, selectedYear],
  );

  const qiblaBearing = useMemo(
    () =>
      computeQiblaBearing(
        prayerSettings.location.latitude,
        prayerSettings.location.longitude,
      ),
    [prayerSettings.location.latitude, prayerSettings.location.longitude],
  );

  const rawTodaySchedule = useMemo(
    () =>
      computeDailyPrayerSchedule(
        prayerSettings.location.latitude,
        prayerSettings.location.longitude,
        now,
        prayerSettings.method,
        prayerSettings.madhab,
        DEFAULT_PRAYER_OFFSETS,
      ),
    // Recompute only when date, location, method, or madhab change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      dayKey,
      prayerSettings.location.latitude,
      prayerSettings.location.longitude,
      prayerSettings.method,
      prayerSettings.madhab,
    ],
  );

  const rawTomorrowSchedule = useMemo(() => {
    const tomorrow = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
    );
    return computeDailyPrayerSchedule(
      prayerSettings.location.latitude,
      prayerSettings.location.longitude,
      tomorrow,
      prayerSettings.method,
      prayerSettings.madhab,
      DEFAULT_PRAYER_OFFSETS,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    dayKey,
    prayerSettings.location.latitude,
    prayerSettings.location.longitude,
    prayerSettings.method,
    prayerSettings.madhab,
  ]);

  const handleAdjustOffset = (prayerId: PrayerId, delta: number) => {
    const nextValue = clampPrayerOffset(
      prayerSettings.offsets[prayerId] + delta,
    );
    setPrayerSettings({
      ...prayerSettings,
      offsets: {
        ...prayerSettings.offsets,
        [prayerId]: nextValue,
      },
    });
  };

  const handleResetOffset = (prayerId: PrayerId) => {
    setPrayerSettings({
      ...prayerSettings,
      offsets: {
        ...prayerSettings.offsets,
        [prayerId]: 0,
      },
    });
  };

  const activeRows =
    view === 'tomorrow' ? tomorrowSchedule.rows : todaySchedule.rows;
  const activeRawRows =
    view === 'tomorrow' ? rawTomorrowSchedule.rows : rawTodaySchedule.rows;
  const offsetsActive = hasAnyPrayerOffset(prayerSettings.offsets);
  const methodSummary = `${getMethodLabel(prayerSettings.method)} · ${getMadhabLabelTamil(prayerSettings.madhab)}${offsetsActive ? ' · ±' : ''}`;
  const timezoneLabel = `UTC${now.getTimezoneOffset() <= 0 ? '+' : '-'}${String(Math.floor(Math.abs(now.getTimezoneOffset()) / 60)).padStart(2, '0')}:${String(Math.abs(now.getTimezoneOffset()) % 60).padStart(2, '0')}`;

  return (
    <Screen edges={['top', 'left', 'right']}>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />

      <View
        style={{
          paddingHorizontal: theme.spacing.lg,
          paddingTop: 6,
          paddingBottom: 8,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <View style={{ flex: 1 }}>
          <AppText variant="title">தொழுகை நேரங்கள்</AppText>
          <AppText variant="caption" style={{ marginTop: 2 }}>
            {prayerSettings.location.districtTamil}
          </AppText>
        </View>
        <IconButton
          name="options-outline"
          label="இருப்பிடம் மற்றும் நேரத் திருத்தம்"
          onPress={() => setSettingsModalOpen(true)}
          variant="soft"
        />
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: theme.spacing.xxxl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`இருப்பிடம்: ${prayerSettings.location.nameTamil}. மாற்றத் தட்டவும்`}
          onPress={() => setSettingsModalOpen(true)}
          style={({ pressed }) => [
            {
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderColor: theme.colors.border,
              paddingHorizontal: theme.spacing.md,
              paddingVertical: 10,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
            <View
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                backgroundColor: theme.colors.primarySoft,
                alignItems: 'center',
                justifyContent: 'center',
                marginRight: 8,
              }}
            >
              <Ionicons
                name={
                  prayerSettings.location.source === 'gps'
                    ? 'locate'
                    : 'location'
                }
                size={15}
                color={theme.colors.primary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="label" style={{ fontSize: 12 }} numberOfLines={1}>
                {prayerSettings.location.nameTamil}
              </AppText>
              <AppText variant="caption" style={{ fontSize: 10 }} numberOfLines={1}>
                {methodSummary} · {timezoneLabel}
              </AppText>
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <AppText
              variant="label"
              color={theme.colors.primary}
              style={{ fontSize: 10 }}
            >
              மாற்று
            </AppText>
            <Ionicons
              name="chevron-forward"
              size={15}
              color={theme.colors.primary}
            />
          </View>
        </Pressable>

        <View style={{ alignItems: 'center', marginTop: theme.spacing.xl }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <AppText
              variant="display"
              style={{
                fontSize: 52,
                lineHeight: 60,
                fontVariant: ['tabular-nums'],
              }}
            >
              {displayHour}:{minutes}
            </AppText>
            <AppText
              variant="label"
              color={theme.colors.textSecondary}
              style={{ fontSize: 14, marginBottom: 8, marginLeft: 4 }}
            >
              {meridiem}
            </AppText>
            <AppText
              variant="caption"
              color={theme.colors.textMuted}
              style={{ marginBottom: 10, marginLeft: 4 }}
            >
              {seconds}
            </AppText>
          </View>
          <AppText variant="caption" color={theme.colors.primary}>
            {nextPrayer.isTomorrow ? 'நாளை ' : ''}
            {nextPrayer.prayer.nameTamil} ·{' '}
            {formatCountdownTamil(nextPrayer.minutesRemaining)}
          </AppText>
        </View>

        <View style={{ marginTop: theme.spacing.lg }}>
          <SegmentedControl options={VIEWS} value={view} onChange={setView} />
        </View>

        {view === 'month' ? (
          <Card
            padded={false}
            style={{ marginTop: theme.spacing.md, overflow: 'hidden' }}
          >
            <View
              style={[
                styles.rowBetween,
                {
                  paddingHorizontal: theme.spacing.sm,
                  paddingVertical: 6,
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: theme.colors.divider,
                },
              ]}
            >
              <IconButton
                name="chevron-back"
                label="முந்தைய மாதம்"
                onPress={() => setMonthOffset((prev) => prev - 1)}
                size={18}
              />
              <AppText variant="subheading" style={{ fontSize: 14 }}>
                {selectedMonthLabel}
              </AppText>
              <IconButton
                name="chevron-forward"
                label="அடுத்த மாதம்"
                onPress={() => setMonthOffset((prev) => prev + 1)}
                size={18}
              />
            </View>
            <View
              style={{
                backgroundColor: theme.colors.primarySoft,
                paddingHorizontal: 10,
                paddingVertical: 8,
                flexDirection: 'row',
              }}
            >
              <AppText
                variant="label"
                color={theme.colors.onPrimarySoft}
                style={{ width: 42, fontSize: 9 }}
              >
                தேதி
              </AppText>
              {['பஜர்', 'லுஹர்', 'அஸ்ர்', 'மக்ரிப்', 'இஷா'].map((label) => (
                <AppText
                  key={label}
                  variant="label"
                  color={theme.colors.onPrimarySoft}
                  align="center"
                  style={{ flex: 1, fontSize: 9 }}
                >
                  {label}
                </AppText>
              ))}
            </View>
            {monthlyRows.map((row, index) => {
              const isTodayRow =
                monthOffset === 0 && row.day === now.getDate();
              return (
                <View
                  key={row.day}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 10,
                    paddingVertical: 9,
                    backgroundColor: isTodayRow
                      ? theme.colors.primarySoft
                      : 'transparent',
                    borderTopWidth:
                      index === 0 ? 0 : StyleSheet.hairlineWidth,
                    borderTopColor: theme.colors.divider,
                  }}
                >
                  <View style={{ width: 42 }}>
                    <AppText
                      variant="label"
                      color={
                        isTodayRow
                          ? theme.colors.onPrimarySoft
                          : theme.colors.text
                      }
                      style={{ fontSize: 11 }}
                    >
                      {row.day}
                    </AppText>
                    <AppText variant="caption" style={{ fontSize: 7 }}>
                      {row.weekday}
                    </AppText>
                  </View>
                  {[row.fajr, row.dhuhr, row.asr, row.maghrib, row.isha].map(
                    (time, timeIndex) => (
                      <AppText
                        key={`${row.day}-${timeIndex}`}
                        variant="caption"
                        align="center"
                        color={
                          isTodayRow
                            ? theme.colors.onPrimarySoft
                            : theme.colors.textSecondary
                        }
                        style={{
                          flex: 1,
                          fontSize: 9,
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        {time}
                      </AppText>
                    ),
                  )}
                </View>
              );
            })}
          </Card>
        ) : (
          <View style={{ marginTop: theme.spacing.md }}>
            {view === 'tomorrow' ? (
              <AppText
                variant="caption"
                style={{ fontSize: 10, marginBottom: 8, marginLeft: 4 }}
              >
                நாளைக்கான நேரங்கள்
              </AppText>
            ) : null}
            {activeRows.map((prayer, index) => {
              const prayerId = prayer.id as PrayerId;
              const baseTimeLabel = activeRawRows[index]?.time;
              return (
                <PrayerRow
                  key={prayer.id}
                  prayer={prayer}
                  highlighted={
                    view === 'today' &&
                    !nextPrayer.isTomorrow &&
                    index === nextPrayer.index
                  }
                  baseTimeLabel={baseTimeLabel}
                  offsetMinutes={prayerSettings.offsets[prayerId]}
                  onAdjustOffset={(delta) => handleAdjustOffset(prayerId, delta)}
                  onResetOffset={() => handleResetOffset(prayerId)}
                />
              );
            })}
          </View>
        )}

        <Card style={{ marginTop: theme.spacing.md, padding: theme.spacing.md }}>
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  backgroundColor: theme.colors.primarySoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: 10,
                }}
              >
                <Ionicons
                  name="notifications-outline"
                  size={17}
                  color={theme.colors.primary}
                />
              </View>
              <View>
                <AppText variant="subheading" style={{ fontSize: 14 }}>
                  தொழுகை அறிவிப்புகள்
                </AppText>
                <AppText variant="caption" style={{ fontSize: 9 }}>
                  அடுத்த கட்டத்தில் இணைக்கப்படும்
                </AppText>
              </View>
            </View>
            <Switch
              value={false}
              disabled
              accessibilityLabel="தொழுகை அறிவிப்புகள் இன்னும் இயக்கப்படவில்லை"
              trackColor={{
                false: theme.colors.surfaceMuted,
                true: theme.colors.surfaceMuted,
              }}
              thumbColor={theme.colors.textMuted}
            />
          </View>
        </Card>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="கிப்லா திசையைத் திற"
          onPress={() => navigation.navigate('Qibla')}
          style={({ pressed }) => [
            {
              marginTop: theme.spacing.md,
              borderRadius: theme.radii.lg,
              backgroundColor: theme.colors.header,
              padding: theme.spacing.lg,
              flexDirection: 'row',
              alignItems: 'center',
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <View
            style={{
              width: 42,
              height: 42,
              borderRadius: 21,
              borderWidth: 1,
              borderColor: theme.colors.gold,
              backgroundColor: theme.colors.headerDeep,
              alignItems: 'center',
              justifyContent: 'center',
              marginRight: theme.spacing.md,
            }}
          >
            <Ionicons
              name="compass-outline"
              size={20}
              color={theme.colors.gold}
            />
          </View>
          <View style={{ flex: 1 }}>
            <AppText
              variant="subheading"
              color={theme.colors.headerText}
              style={{ fontSize: 15 }}
            >
              கிப்லா திசை
            </AppText>
            <AppText
              variant="caption"
              color={theme.colors.headerMuted}
              style={{ fontSize: 10 }}
            >
              {qiblaBearing.toFixed(1)}° · {prayerSettings.location.nameTamil}
            </AppText>
          </View>
          <Ionicons
            name="arrow-forward"
            size={17}
            color={theme.colors.headerMuted}
          />
        </Pressable>
      </ScrollView>

      <LocationMethodModal
        visible={settingsModalOpen}
        settings={prayerSettings}
        onClose={() => setSettingsModalOpen(false)}
        onUpdate={setPrayerSettings}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
