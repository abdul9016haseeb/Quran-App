import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '../../../app/providers/PreferencesProvider';
import { AppText } from '../../../components/ui/AppText';
import {
  PRAYER_OFFSET_MAX,
  PRAYER_OFFSET_MIN,
} from '../../../services/storage/preferenceSchema';
import { formatOffsetBadge } from '../prayerCalculator';
import type { PrayerTime } from '../../../types/content';

interface PrayerRowProps {
  prayer: PrayerTime;
  highlighted?: boolean;
  baseTimeLabel?: string;
  offsetMinutes?: number;
  onAdjustOffset?: (delta: number) => void;
  onResetOffset?: () => void;
}

export function PrayerRow({
  prayer,
  highlighted = false,
  baseTimeLabel,
  offsetMinutes = 0,
  onAdjustOffset,
  onResetOffset,
}: PrayerRowProps) {
  const theme = useAppTheme();
  const showAdjustStrip = onAdjustOffset != null;
  const hasOffset = offsetMinutes !== 0;
  const atMin = offsetMinutes <= PRAYER_OFFSET_MIN;
  const atMax = offsetMinutes >= PRAYER_OFFSET_MAX;

  const subtleColor = highlighted
    ? theme.colors.onPrimarySoft
    : theme.colors.textMuted;
  const dividerColor = highlighted
    ? theme.colors.borderStrong
    : theme.colors.divider;
  const stepperBg = highlighted
    ? theme.colors.surface
    : theme.colors.surfaceMuted;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: highlighted
            ? theme.colors.primarySoft
            : theme.colors.surface,
          borderColor: highlighted ? theme.colors.primary : theme.colors.border,
          borderRadius: theme.radii.md,
          marginBottom: 8,
        },
        highlighted && theme.mode === 'light' ? theme.shadows.card : null,
      ]}
    >
      <View
        accessibilityLabel={`${prayer.nameTamil}, ${prayer.time}${hasOffset ? `, திருத்தம் ${formatOffsetBadge(offsetMinutes)} நிமிடம்` : ''}`}
        style={[
          styles.row,
          {
            paddingVertical: 11,
            paddingHorizontal: theme.spacing.md,
          },
        ]}
      >
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: highlighted
              ? theme.colors.primary
              : theme.colors.surfaceMuted,
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: theme.spacing.md,
          }}
        >
          <Ionicons
            name={prayer.icon}
            size={18}
            color={
              highlighted ? theme.colors.onPrimary : theme.colors.textSecondary
            }
          />
        </View>

        <View style={{ flex: 1 }}>
          <AppText
            variant="subheading"
            color={highlighted ? theme.colors.onPrimarySoft : undefined}
          >
            {prayer.nameTamil}
          </AppText>
          <AppText
            variant="caption"
            color={subtleColor}
            style={{ opacity: highlighted ? 0.75 : 1 }}
          >
            {prayer.nameArabic}
          </AppText>
        </View>

        <View style={styles.timeGroup}>
          <AppText
            variant="subheading"
            color={highlighted ? theme.colors.onPrimarySoft : theme.colors.text}
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {prayer.time}
          </AppText>
          {hasOffset ? (
            <View
              style={[
                styles.offsetPill,
                {
                  backgroundColor: highlighted
                    ? theme.colors.primary
                    : theme.colors.goldSoft,
                  borderRadius: theme.radii.xs,
                },
              ]}
            >
              <AppText
                variant="label"
                color={
                  highlighted ? theme.colors.onPrimary : theme.colors.goldText
                }
                style={{ fontSize: 10, fontVariant: ['tabular-nums'] }}
              >
                {formatOffsetBadge(offsetMinutes)}
              </AppText>
            </View>
          ) : null}
        </View>

        <Ionicons
          name="notifications-outline"
          size={17}
          color={subtleColor}
          style={{ marginLeft: 10 }}
        />
      </View>

      {showAdjustStrip ? (
        <View
          style={[
            styles.adjustStrip,
            {
              borderTopColor: dividerColor,
              paddingHorizontal: theme.spacing.md,
            },
          ]}
        >
          <View style={styles.baseTimeWrap}>
            {baseTimeLabel ? (
              <AppText
                variant="caption"
                color={subtleColor}
                numberOfLines={1}
                style={{
                  fontSize: 10,
                  fontVariant: ['tabular-nums'],
                  opacity: highlighted ? 0.85 : 1,
                }}
              >
                கணக்கு: {baseTimeLabel}
              </AppText>
            ) : null}
          </View>

          <View style={styles.stepper}>
            {hasOffset && onResetOffset ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${prayer.nameTamil} திருத்தத்தை பூஜ்ஜியமாக மீட்டமை`}
                hitSlop={6}
                onPress={onResetOffset}
                style={({ pressed }) => [
                  styles.resetButton,
                  {
                    opacity: pressed ? 0.65 : 1,
                  },
                ]}
              >
                <Ionicons
                  name="refresh-outline"
                  size={15}
                  color={highlighted ? theme.colors.onPrimarySoft : theme.colors.primary}
                />
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${prayer.nameTamil} ஒரு நிமிடம் குறை`}
              disabled={atMin}
              hitSlop={6}
              onPress={() => onAdjustOffset(-1)}
              style={({ pressed }) => [
                styles.stepButton,
                {
                  backgroundColor: stepperBg,
                  borderRadius: theme.radii.sm,
                  opacity: atMin ? 0.35 : pressed ? 0.7 : 1,
                },
              ]}
            >
              <Ionicons
                name="remove"
                size={16}
                color={highlighted ? theme.colors.primary : theme.colors.text}
              />
            </Pressable>

            <AppText
              variant="label"
              align="center"
              color={
                hasOffset
                  ? highlighted
                    ? theme.colors.onPrimarySoft
                    : theme.colors.primary
                  : subtleColor
              }
              style={styles.offsetValue}
            >
              {formatOffsetBadge(offsetMinutes)} நிமி
            </AppText>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${prayer.nameTamil} ஒரு நிமிடம் கூட்டு`}
              disabled={atMax}
              hitSlop={6}
              onPress={() => onAdjustOffset(1)}
              style={({ pressed }) => [
                styles.stepButton,
                {
                  backgroundColor: stepperBg,
                  borderRadius: theme.radii.sm,
                  opacity: atMax ? 0.35 : pressed ? 0.7 : 1,
                },
              ]}
            >
              <Ionicons
                name="add"
                size={16}
                color={highlighted ? theme.colors.primary : theme.colors.text}
              />
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  timeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  offsetPill: {
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  adjustStrip: {
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  baseTimeWrap: {
    flex: 1,
    paddingRight: 8,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  resetButton: {
    minWidth: 32,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offsetValue: {
    minWidth: 50,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
});
