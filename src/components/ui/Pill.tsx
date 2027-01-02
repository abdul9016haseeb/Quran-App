import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, type ViewStyle } from 'react-native';

import { useAppTheme } from '../../app/providers/PreferencesProvider';
import { AppText } from './AppText';
import { type IoniconName } from './IconButton';

interface PillProps {
  label: string;
  onPress?: () => void;
  icon?: IoniconName;
  iconPosition?: 'left' | 'right';
  selected?: boolean;
  disabled?: boolean;
  tone?: 'neutral' | 'primary' | 'gold';
  style?: ViewStyle;
}

export function Pill({
  label,
  onPress,
  icon,
  iconPosition = 'left',
  selected = false,
  disabled = false,
  tone = 'neutral',
  style,
}: PillProps) {
  const theme = useAppTheme();

  const baseTone = tone === 'gold' ? theme.colors.goldSoft : theme.colors.surface;
  const activeTone = tone === 'gold' ? theme.colors.gold : theme.colors.primary;

  const backgroundColor = selected ? activeTone : baseTone;
  const borderColor = selected
    ? activeTone
    : tone === 'gold'
      ? theme.colors.goldSoft
      : theme.colors.border;
  const contentColor = selected
    ? tone === 'gold'
      ? theme.colors.text
      : theme.colors.onPrimary
    : tone === 'gold'
      ? theme.colors.goldText
      : theme.colors.textSecondary;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled || !onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor,
          borderColor,
          borderRadius: theme.radii.pill,
          paddingHorizontal: theme.spacing.md,
          opacity: disabled ? 0.45 : pressed ? 0.72 : 1,
        },
        style,
      ]}
    >
      {icon && iconPosition === 'left' ? (
        <Ionicons
          name={icon}
          size={14}
          color={contentColor}
          style={{ marginRight: 5 }}
        />
      ) : null}
      <AppText
        variant="label"
        color={contentColor}
        numberOfLines={1}
        style={styles.label}
      >
        {label}
      </AppText>
      {icon && iconPosition === 'right' ? (
        <Ionicons
          name={icon}
          size={14}
          color={contentColor}
          style={{ marginLeft: 5 }}
        />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 44,
    maxWidth: '100%',
    flexShrink: 1,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    flexShrink: 1,
  },
});
