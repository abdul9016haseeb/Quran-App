import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '../../../app/providers/PreferencesProvider';
import { AppText } from '../../../components/ui/AppText';
import { formatOffsetBadge } from '../prayerCalculator';
import type { PrayerTime } from '../../../types/content';

interface PrayerRowProps {
  prayer: PrayerTime;
  highlighted?: boolean;
  offsetMinutes?: number;
}

export const PrayerRow = React.memo(function PrayerRow({
  prayer,
  highlighted = false,
  offsetMinutes = 0,
}: PrayerRowProps) {
  const theme = useAppTheme();
  const hasOffset = offsetMinutes !== 0;

  return (
    <View
      accessibilityLabel={`${prayer.nameTamil}, ${prayer.time}${hasOffset ? `, திருத்தம் ${formatOffsetBadge(offsetMinutes)}` : ''}`}
      style={[
        styles.row,
        {
          backgroundColor: highlighted
            ? theme.colors.primarySoft
            : theme.colors.surface,
          borderColor: highlighted ? theme.colors.primary : theme.colors.border,
          borderRadius: theme.radii.md,
          paddingVertical: 12,
          paddingHorizontal: theme.spacing.md,
          marginBottom: 8,
        },
        highlighted && theme.mode === 'light' ? theme.shadows.card : null,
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
          color={highlighted ? theme.colors.onPrimarySoft : theme.colors.textMuted}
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
        color={
          highlighted ? theme.colors.onPrimarySoft : theme.colors.textMuted
        }
        style={{ marginLeft: 10 }}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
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
});
