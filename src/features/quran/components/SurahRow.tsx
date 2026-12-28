import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '../../../app/providers/PreferencesProvider';
import { getRevelationLabel } from '../../../data/mock/surahs';
import type { Surah } from '../../../types/content';

interface SurahRowProps {
  surah: Surah;
  onPress?: () => void;
  onSelect?: (surahId: number) => void;
  showDivider?: boolean;
}

function SurahRowComponent({
  surah,
  onPress,
  onSelect,
  showDivider = true,
}: SurahRowProps) {
  const theme = useAppTheme();

  const handlePress = useCallback(() => {
    if (onSelect) {
      onSelect(surah.id);
      return;
    }
    onPress?.();
  }, [onPress, onSelect, surah.id]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${surah.nameTamil}, ${surah.ayahCount} வசனங்கள்`}
      onPress={handlePress}
      style={({ pressed }) => [
        styles.container,
        {
          paddingVertical: 13,
          paddingHorizontal: theme.spacing.lg,
          borderBottomWidth: showDivider ? StyleSheet.hairlineWidth : 0,
          borderBottomColor: theme.colors.divider,
          backgroundColor: pressed
            ? theme.colors.surfaceMuted
            : theme.colors.surface,
        },
      ]}
    >
      <View style={styles.badgeWrap}>
        <View
          style={[
            styles.badgeDiamond,
            { backgroundColor: theme.colors.primarySoft },
          ]}
        />
        <Text
          maxFontSizeMultiplier={1.8}
          style={[
            styles.badgeText,
            {
              fontFamily: theme.fonts.tamilSemiBold,
              color: theme.colors.onPrimarySoft,
            },
          ]}
        >
          {surah.id}
        </Text>
      </View>

      <View style={styles.textBlock}>
        <Text
          maxFontSizeMultiplier={1.8}
          numberOfLines={1}
          textBreakStrategy="simple"
          style={[
            styles.titleText,
            {
              fontFamily: theme.fonts.tamilSemiBold,
              fontSize: theme.fontSize.subheading,
              lineHeight: theme.lineHeight.subheading,
              color: theme.colors.text,
            },
          ]}
        >
          {surah.nameTamil}
        </Text>
        <Text
          maxFontSizeMultiplier={1.8}
          numberOfLines={1}
          textBreakStrategy="simple"
          style={[
            styles.subtitleText,
            {
              fontFamily: theme.fonts.tamilRegular,
              fontSize: theme.fontSize.caption,
              lineHeight: theme.lineHeight.caption,
              color: theme.colors.textMuted,
            },
          ]}
        >
          {surah.meaningTamil} · {surah.ayahCount} வசனங்கள் ·{' '}
          {getRevelationLabel(surah.revelation)}
        </Text>
      </View>

      <Text
        maxFontSizeMultiplier={1.8}
        style={[
          styles.arabicText,
          {
            fontFamily: theme.fonts.arabic,
            color: theme.colors.textSecondary,
            marginLeft: theme.spacing.sm,
          },
        ]}
      >
        {surah.nameArabic}
      </Text>

      <Ionicons
        name="chevron-forward"
        size={16}
        color={theme.colors.textMuted}
        style={styles.chevron}
      />
    </Pressable>
  );
}

export const SurahRow = React.memo(SurahRowComponent);

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  badgeWrap: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  badgeDiamond: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderRadius: 7,
    transform: [{ rotate: '45deg' }],
  },
  badgeText: {
    fontSize: 12,
    lineHeight: 16,
  },
  textBlock: {
    flex: 1,
  },
  titleText: {
    fontSize: 16,
  },
  subtitleText: {
    marginTop: 1,
  },
  arabicText: {
    fontSize: 20,
    lineHeight: 34,
    writingDirection: 'rtl',
  },
  chevron: {
    marginLeft: 6,
  },
});
