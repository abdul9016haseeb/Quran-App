import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { useAppTheme, usePreferences } from '../../app/providers/PreferencesProvider';
import { AppText } from '../../components/ui/AppText';
import { Card } from '../../components/ui/Card';
import { Screen } from '../../components/ui/Screen';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { useLiveClock } from '../../hooks/useLiveClock';
import {
  DEFAULT_PRAYER_OFFSETS,
  PRAYER_OFFSET_MAX,
  PRAYER_OFFSET_MIN,
  clampPrayerOffset,
} from '../../services/storage/preferenceSchema';
import { LocationMethodModal } from './components/LocationMethodModal';
import {
  PRAYER_META,
  computeDailyPrayerSchedule,
  formatOffsetDurationTamil,
  formatPrayerTime12h,
  getMadhabLabelTamil,
  getMethodLabel,
  type PrayerId,
} from './prayerCalculator';

type EditableField = 'hour' | 'minute';

function getHour12(date: Date): number {
  const h = date.getHours() % 12;
  return h === 0 ? 12 : h;
}

function toTwoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

function minutesFromMidnight(hour12: number, minute: number, isPm: boolean): number {
  const clampedHour = Math.min(12, Math.max(1, hour12));
  const clampedMin = Math.min(59, Math.max(0, minute));
  const hour24 = (clampedHour % 12) + (isPm ? 12 : 0);
  return hour24 * 60 + clampedMin;
}

function computeOffsetFromTypedTime(
  rawDate: Date,
  typedHour12: number,
  typedMinute: number,
  isPm: boolean,
): number {
  const rawMinutes = rawDate.getHours() * 60 + rawDate.getMinutes();
  const targetMinutes = minutesFromMidnight(typedHour12, typedMinute, isPm);
  let diff = targetMinutes - rawMinutes;
  if (diff > 720) diff -= 1440;
  if (diff < -720) diff += 1440;
  return clampPrayerOffset(diff);
}

export function PrayerAdjustScreen() {
  const theme = useAppTheme();
  const { prayerSettings, setPrayerSettings } = usePreferences();
  const now = useLiveClock(60_000, { dayOnly: true });
  const [locationModalOpen, setLocationModalOpen] = useState(false);

  const dayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;

  const rawSchedule = useMemo(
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

  const adjustedSchedule = useMemo(
    () =>
      computeDailyPrayerSchedule(
        prayerSettings.location.latitude,
        prayerSettings.location.longitude,
        now,
        prayerSettings.method,
        prayerSettings.madhab,
        prayerSettings.offsets,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayKey, prayerSettings],
  );

  const setPrayerOffset = (prayerId: PrayerId, nextOffset: number) => {
    setPrayerSettings({
      ...prayerSettings,
      offsets: {
        ...prayerSettings.offsets,
        [prayerId]: clampPrayerOffset(nextOffset),
      },
    });
  };

  const methodSummary = `${prayerSettings.location.nameTamil} · ${getMethodLabel(prayerSettings.method)} · ${getMadhabLabelTamil(prayerSettings.madhab)}`;

  return (
    <Screen edges={['top', 'left', 'right']}>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />

      <ScreenHeader
        title="நேரத் திருத்தம்"
        subtitle={methodSummary}
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingTop: theme.spacing.xs,
            paddingBottom: theme.spacing.xxxl,
            gap: theme.spacing.sm,
          }}
          showsVerticalScrollIndicator={false}
        >
          {PRAYER_META.map((meta) => {
            const rawDate = rawSchedule.times[meta.id];
            const finalDate = adjustedSchedule.times[meta.id];
            const offset = prayerSettings.offsets[meta.id];

            return (
              <PrayerTimeEditorCard
                key={meta.id}
                prayerId={meta.id}
                nameTamil={meta.nameTamil}
                rawDate={rawDate}
                finalDate={finalDate}
                offset={offset}
                onChangeOffset={(next) => setPrayerOffset(meta.id, next)}
              />
            );
          })}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="இருப்பிடம் மற்றும் கணக்கீட்டு முறையை மாற்று"
            onPress={() => setLocationModalOpen(true)}
            style={({ pressed }) => [
              styles.locationLink,
              {
                marginTop: theme.spacing.xs,
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.md,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <Ionicons
              name="location-outline"
              size={18}
              color={theme.colors.primary}
              style={{ marginRight: theme.spacing.sm }}
            />
            <AppText variant="bodySmall" style={{ flex: 1 }}>
              நகரம் / கணக்கீட்டு முறையை மாற்று
            </AppText>
            <Ionicons
              name="chevron-forward"
              size={16}
              color={theme.colors.textMuted}
            />
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>

      <LocationMethodModal
        visible={locationModalOpen}
        settings={prayerSettings}
        onClose={() => setLocationModalOpen(false)}
        onUpdate={setPrayerSettings}
      />
    </Screen>
  );
}

interface PrayerTimeEditorCardProps {
  prayerId: PrayerId;
  nameTamil: string;
  rawDate: Date;
  finalDate: Date;
  offset: number;
  onChangeOffset: (nextOffset: number) => void;
}

function PrayerTimeEditorCard({
  nameTamil,
  rawDate,
  finalDate,
  offset,
  onChangeOffset,
}: PrayerTimeEditorCardProps) {
  const theme = useAppTheme();
  const [selectedField, setSelectedField] = useState<EditableField>('hour');
  const [hourDraft, setHourDraft] = useState<string | null>(null);
  const [minuteDraft, setMinuteDraft] = useState<string | null>(null);

  const displayHour = getHour12(finalDate);
  const displayMinute = finalDate.getMinutes();
  const isPm = finalDate.getHours() >= 12;
  const meridiem = isPm ? 'PM' : 'AM';
  const hasOffset = offset !== 0;

  const hourValue = hourDraft ?? toTwoDigits(displayHour);
  const minuteValue = minuteDraft ?? toTwoDigits(displayMinute);

  const resolveDrafts = (nextHourRaw?: string | null, nextMinRaw?: string | null) => {
    const hText = (nextHourRaw ?? hourDraft ?? '').trim();
    const mText = (nextMinRaw ?? minuteDraft ?? '').trim();
    const hNum = hText === '' ? displayHour : Number(hText);
    const mNum = mText === '' ? displayMinute : Number(mText);
    if (!Number.isFinite(hNum) || !Number.isFinite(mNum)) {
      return offset;
    }
    return computeOffsetFromTypedTime(rawDate, hNum, mNum, isPm);
  };

  const handleHourChange = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 2);
    setHourDraft(digits);
    const parsed = Number(digits);
    if (digits.length > 0 && parsed >= 1 && parsed <= 12) {
      const nextOffset = computeOffsetFromTypedTime(
        rawDate,
        parsed,
        displayMinute,
        isPm,
      );
      onChangeOffset(nextOffset);
    }
  };

  const handleMinuteChange = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 2);
    setMinuteDraft(digits);
    const parsed = Number(digits);
    if (digits.length > 0 && parsed >= 0 && parsed <= 59) {
      const nextOffset = computeOffsetFromTypedTime(
        rawDate,
        displayHour,
        parsed,
        isPm,
      );
      onChangeOffset(nextOffset);
    }
  };

  const commitHourBlur = () => {
    if (hourDraft != null) {
      const nextOffset = resolveDrafts(hourDraft, null);
      onChangeOffset(nextOffset);
      setHourDraft(null);
    }
  };

  const commitMinuteBlur = () => {
    if (minuteDraft != null) {
      const nextOffset = resolveDrafts(null, minuteDraft);
      onChangeOffset(nextOffset);
      setMinuteDraft(null);
    }
  };

  const handleStep = (direction: -1 | 1) => {
    const baseOffset = resolveDrafts();
    setHourDraft(null);
    setMinuteDraft(null);
    const delta = selectedField === 'hour' ? direction * 60 : direction;
    onChangeOffset(clampPrayerOffset(baseOffset + delta));
  };

  const handleReset = () => {
    setHourDraft(null);
    setMinuteDraft(null);
    onChangeOffset(0);
  };

  const atMin = offset <= PRAYER_OFFSET_MIN;
  const atMax = offset >= PRAYER_OFFSET_MAX;

  const selectedLabel = selectedField === 'hour' ? 'மணி' : 'நிமிடம்';
  const rawTimeLabel = formatPrayerTime12h(rawDate);

  return (
    <Card style={{ paddingHorizontal: theme.spacing.md, paddingVertical: 10 }}>
      <View style={styles.mainRow}>
        <View style={styles.leftInfo}>
          <AppText
            variant="subheading"
            numberOfLines={1}
            style={{ fontFamily: theme.fonts.tamilBold, fontSize: 15 }}
          >
            {nameTamil}
          </AppText>

          <View style={styles.calcRow}>
            <AppText
              variant="caption"
              color={theme.colors.textMuted}
              numberOfLines={1}
              style={styles.calcText}
            >
              கணக்கு: {rawTimeLabel}
            </AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${nameTamil} திருத்தத்தை பூஜ்ஜியமாக மீட்டமை`}
              disabled={!hasOffset}
              hitSlop={8}
              onPress={handleReset}
              style={({ pressed }) => [
                styles.reloadBtn,
                {
                  backgroundColor: hasOffset
                    ? theme.colors.primarySoft
                    : theme.colors.surfaceMuted,
                  borderRadius: theme.radii.xs,
                  opacity: !hasOffset ? 0.4 : pressed ? 0.65 : 1,
                },
              ]}
            >
              <Ionicons
                name="refresh"
                size={13}
                color={hasOffset ? theme.colors.primary : theme.colors.textMuted}
              />
            </Pressable>
          </View>
        </View>

        <View style={styles.rightBoxes}>
          <TextInput
            accessibilityLabel={`${nameTamil} மணி`}
            keyboardType="number-pad"
            maxLength={2}
            value={hourValue}
            selectTextOnFocus
            onFocus={() => setSelectedField('hour')}
            onPressIn={() => setSelectedField('hour')}
            onChangeText={handleHourChange}
            onBlur={commitHourBlur}
            style={[
              styles.timeBox,
              {
                fontFamily: theme.fonts.tamilBold,
                color: theme.colors.text,
                backgroundColor: theme.colors.surface,
                borderColor:
                  selectedField === 'hour'
                    ? theme.colors.primary
                    : theme.colors.border,
                borderWidth: selectedField === 'hour' ? 2 : 1,
                borderRadius: theme.radii.sm,
              },
            ]}
          />

          <AppText
            variant="subheading"
            color={theme.colors.text}
            style={[styles.colon, { fontFamily: theme.fonts.tamilBold }]}
          >
            :
          </AppText>

          <TextInput
            accessibilityLabel={`${nameTamil} நிமிடம்`}
            keyboardType="number-pad"
            maxLength={2}
            value={minuteValue}
            selectTextOnFocus
            onFocus={() => setSelectedField('minute')}
            onPressIn={() => setSelectedField('minute')}
            onChangeText={handleMinuteChange}
            onBlur={commitMinuteBlur}
            style={[
              styles.timeBox,
              {
                fontFamily: theme.fonts.tamilBold,
                color: theme.colors.text,
                backgroundColor: theme.colors.surface,
                borderColor:
                  selectedField === 'minute'
                    ? theme.colors.primary
                    : theme.colors.border,
                borderWidth: selectedField === 'minute' ? 2 : 1,
                borderRadius: theme.radii.sm,
              },
            ]}
          />

          <View
            accessibilityLabel={`${nameTamil} ${meridiem}`}
            style={[
              styles.meridiemBox,
              {
                backgroundColor: theme.colors.surfaceMuted,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.sm,
              },
            ]}
          >
            <AppText
              variant="label"
              color={theme.colors.textSecondary}
              style={{ fontFamily: theme.fonts.tamilBold, fontSize: 12 }}
            >
              {meridiem}
            </AppText>
          </View>
        </View>
      </View>

      <View
        style={[
          styles.adjustFooter,
          { borderTopColor: theme.colors.divider },
        ]}
      >
        <View style={styles.footerLeft}>
          <AppText
            variant="caption"
            color={theme.colors.textSecondary}
            style={{ fontSize: 11 }}
          >
            மாற்றம்: {selectedLabel}
          </AppText>
          {hasOffset ? (
            <View
              style={[
                styles.offsetPill,
                {
                  backgroundColor: theme.colors.goldSoft,
                  borderRadius: theme.radii.xs,
                },
              ]}
            >
              <AppText
                variant="label"
                color={theme.colors.goldText}
                style={styles.offsetTag}
              >
                {formatOffsetDurationTamil(offset)}
              </AppText>
            </View>
          ) : null}
        </View>

        <View style={styles.stepper}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${nameTamil} ${selectedLabel} குறை`}
            disabled={atMin}
            hitSlop={6}
            onPress={() => handleStep(-1)}
            style={({ pressed }) => [
              styles.stepBtn,
              {
                backgroundColor: theme.colors.surfaceMuted,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.sm,
                opacity: atMin ? 0.35 : pressed ? 0.7 : 1,
              },
            ]}
          >
            <Ionicons name="remove" size={18} color={theme.colors.text} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${nameTamil} ${selectedLabel} கூட்டு`}
            disabled={atMax}
            hitSlop={6}
            onPress={() => handleStep(1)}
            style={({ pressed }) => [
              styles.stepBtn,
              {
                backgroundColor: theme.colors.surfaceMuted,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.sm,
                opacity: atMax ? 0.35 : pressed ? 0.7 : 1,
              },
            ]}
          >
            <Ionicons name="add" size={18} color={theme.colors.text} />
          </Pressable>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  leftInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  calcRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 6,
  },
  calcText: {
    fontSize: 10,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  reloadBtn: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rightBoxes: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  timeBox: {
    width: 46,
    height: 42,
    textAlign: 'center',
    fontSize: 18,
    fontVariant: ['tabular-nums'],
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  meridiemBox: {
    width: 42,
    height: 42,
    marginLeft: 5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colon: {
    marginHorizontal: 3,
    fontSize: 18,
  },
  adjustFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 8,
    paddingTop: 7,
  },
  footerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  offsetPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  offsetTag: {
    fontSize: 10,
    fontVariant: ['tabular-nums'],
  },
  stepper: {
    flexDirection: 'row',
    gap: 6,
  },
  stepBtn: {
    width: 40,
    height: 36,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationLink: {
    minHeight: 48,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
});
