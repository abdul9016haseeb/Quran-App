import React, { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '../../../app/providers/PreferencesProvider';
import { IconButton } from '../../../components/ui/IconButton';
import { SampleBadge } from '../../../components/ui/SampleBadge';
import type { Ayah, ReadingMode } from '../../../types/content';

interface AyahCardProps {
  ayah: Ayah;
  readingMode: ReadingMode;
  arabicFontSize: number;
  tamilFontSize: number;
  bookmarked: boolean;
  active: boolean;
  playing: boolean;
  buffering: boolean;
  playDisabled: boolean;
  onToggleBookmark: (ayah: Ayah) => void;
  onTogglePlay: (ayahNumber: number) => void;
  onRecite?: (ayahNumber: number) => void;
}

function AyahCardComponent({
  ayah,
  readingMode,
  arabicFontSize,
  tamilFontSize,
  bookmarked,
  active,
  playing,
  buffering,
  playDisabled,
  onToggleBookmark,
  onTogglePlay,
  onRecite,
}: AyahCardProps) {
  const theme = useAppTheme();

  const showArabic = readingMode === 'both' || readingMode === 'arabic';
  const showTamil = readingMode === 'both' || readingMode === 'tamil';

  const handleToggleBookmark = useCallback(() => {
    onToggleBookmark(ayah);
  }, [ayah, onToggleBookmark]);

  const handleTogglePlay = useCallback(() => {
    onTogglePlay(ayah.ayahNumber);
  }, [ayah.ayahNumber, onTogglePlay]);

  const handleRecite = useCallback(() => {
    onRecite?.(ayah.ayahNumber);
  }, [ayah.ayahNumber, onRecite]);

  return (
    <View>
      <View style={styles.topRow}>
        <View
          style={[
            styles.badge,
            {
              borderRadius: theme.radii.xs,
              backgroundColor: active
                ? theme.colors.goldSoft
                : theme.colors.primarySoft,
            },
          ]}
        >
          <Text
            maxFontSizeMultiplier={1.8}
            style={[
              styles.badgeText,
              {
                fontFamily: theme.fonts.tamilSemiBold,
                color: active ? theme.colors.goldText : theme.colors.onPrimarySoft,
              },
            ]}
          >
            {ayah.ayahNumber}
          </Text>
        </View>

        {ayah.isPlaceholder ? <SampleBadge style={styles.sampleBadge} /> : null}

        <View style={styles.spacer} />

        <View style={[styles.actions, { gap: theme.spacing.sm }]}>
          {onRecite ? (
            <IconButton
              name="mic-outline"
              label="இந்த வசனத்திலிருந்து ஓது"
              onPress={handleRecite}
              variant="plain"
              size={20}
            />
          ) : null}
          <IconButton
            name={bookmarked ? 'bookmark' : 'bookmark-outline'}
            label={bookmarked ? 'குறிப்பை நீக்கு' : 'குறிப்பில் சேர்'}
            onPress={handleToggleBookmark}
            variant={bookmarked ? 'gold' : 'plain'}
            size={19}
          />
          <IconButton
            name={
              playDisabled
                ? 'volume-mute-outline'
                : buffering
                  ? 'hourglass-outline'
                  : playing
                    ? 'pause-circle'
                    : 'play-circle'
            }
            label={
              playDisabled
                ? 'இந்த ஓதுபவருக்கு ஒலி இல்லை'
                : buffering
                  ? 'ஒலி ஏற்றப்படுகிறது'
                  : playing
                    ? 'இடைநிறுத்து'
                    : 'வசனத்தை இயக்கு'
            }
            onPress={handleTogglePlay}
            variant="plain"
            size={24}
            disabled={playDisabled}
          />
        </View>
      </View>

      {showArabic ? (
        <Text
          maxFontSizeMultiplier={1.8}
          textBreakStrategy="simple"
          style={[
            styles.arabicText,
            {
              fontFamily: theme.fonts.arabic,
              color: theme.colors.text,
              fontSize: arabicFontSize,
              lineHeight: arabicFontSize * 1.75,
              marginTop: theme.spacing.md,
            },
          ]}
        >
          {ayah.arabic}
        </Text>
      ) : null}

      {showTamil ? (
        <Text
          maxFontSizeMultiplier={1.8}
          textBreakStrategy="simple"
          style={{
            fontFamily: theme.fonts.tamilRegular,
            color: theme.colors.textSecondary,
            marginTop: showArabic ? theme.spacing.md : theme.spacing.sm,
            fontSize: tamilFontSize,
            lineHeight: tamilFontSize * 1.75,
          }}
        >
          {ayah.tamil}
        </Text>
      ) : null}

      {ayah.isPlaceholder ? (
        <Text
          maxFontSizeMultiplier={1.8}
          style={{
            fontFamily: theme.fonts.tamilRegular,
            color: theme.colors.goldText,
            marginTop: theme.spacing.sm,
            fontSize: 10,
            lineHeight: 16,
          }}
        >
          இந்த உரை பாட வடிவமைப்புக்கான மாதிரி; குர்ஆன் வசனம் அல்ல.
        </Text>
      ) : null}
    </View>
  );
}

export const AyahCard = React.memo(AyahCardComponent, (prev, next) => {
  return (
    prev.ayah.id === next.ayah.id &&
    prev.readingMode === next.readingMode &&
    prev.arabicFontSize === next.arabicFontSize &&
    prev.tamilFontSize === next.tamilFontSize &&
    prev.bookmarked === next.bookmarked &&
    prev.active === next.active &&
    prev.playing === next.playing &&
    prev.buffering === next.buffering &&
    prev.playDisabled === next.playDisabled &&
    prev.onToggleBookmark === next.onToggleBookmark &&
    prev.onTogglePlay === next.onTogglePlay &&
    prev.onRecite === next.onRecite
  );
});

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  badge: {
    minWidth: 32,
    height: 30,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.3,
  },
  sampleBadge: {
    marginLeft: 8,
  },
  spacer: {
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  arabicText: {
    writingDirection: 'rtl',
    textAlign: 'right',
  },
});
