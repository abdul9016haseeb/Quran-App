import React, { useCallback, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '../../../app/providers/PreferencesProvider';
import { AppText } from '../../../components/ui/AppText';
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
  onToggleBookmark: () => void;
  onTogglePlay: () => void;
  onContainerRef?: (ayahNumber: number, node: ComponentRef<typeof View> | null) => void;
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
  onContainerRef,
}: AyahCardProps) {
  const theme = useAppTheme();

  const showArabic = readingMode === 'both' || readingMode === 'arabic';
  const showTamil = readingMode === 'both' || readingMode === 'tamil';

  const handleContainerRef = useCallback(
    (node: ComponentRef<typeof View> | null) => {
      onContainerRef?.(ayah.ayahNumber, node);
    },
    [ayah.ayahNumber, onContainerRef],
  );

  return (
    <View ref={handleContainerRef} collapsable={false}>
      <View style={styles.topRow}>
        <View
          style={{
            minWidth: 32,
            height: 30,
            paddingHorizontal: 8,
            borderRadius: theme.radii.xs,
            backgroundColor: active
              ? theme.colors.goldSoft
              : theme.colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <AppText
            variant="label"
            color={active ? theme.colors.goldText : theme.colors.onPrimarySoft}
            style={{ fontSize: 12 }}
          >
            {ayah.ayahNumber}
          </AppText>
        </View>

        {ayah.isPlaceholder ? <SampleBadge style={{ marginLeft: 8 }} /> : null}

        <View style={{ flex: 1 }} />

        <IconButton
          name={bookmarked ? 'bookmark' : 'bookmark-outline'}
          label={bookmarked ? 'குறிப்பை நீக்கு' : 'குறிப்பில் சேர்'}
          onPress={onToggleBookmark}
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
          onPress={onTogglePlay}
          variant="plain"
          size={24}
          disabled={playDisabled}
        />
      </View>

      {showArabic ? (
        <AppText
          variant="arabic"
          align="right"
          style={{
            fontSize: arabicFontSize,
            lineHeight: arabicFontSize * 1.75,
            marginTop: theme.spacing.md,
          }}
        >
          {ayah.arabic}
        </AppText>
      ) : null}

      {showTamil ? (
        <AppText
          variant="readerTamil"
          color={theme.colors.textSecondary}
          style={{
            marginTop: showArabic ? theme.spacing.md : theme.spacing.sm,
            fontSize: tamilFontSize,
            lineHeight: tamilFontSize * 1.75,
          }}
        >
          {ayah.tamil}
        </AppText>
      ) : null}

      {ayah.isPlaceholder ? (
        <AppText
          variant="caption"
          color={theme.colors.goldText}
          style={{ marginTop: theme.spacing.sm, fontSize: 10 }}
        >
          இந்த உரை பாட வடிவமைப்புக்கான மாதிரி; குர்ஆன் வசனம் அல்ல.
        </AppText>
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
    prev.onContainerRef === next.onContainerRef
  );
});

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
