import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '../../../app/providers/PreferencesProvider';
import { AppText } from '../../../components/ui/AppText';
import { IconButton } from '../../../components/ui/IconButton';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { AUDIO_PROVIDER } from '../audioSource';

interface AudioDockProps {
  reciterName: string;
  activeLabel: string;
  isPlaying: boolean;
  isBuffering: boolean;
  progress: number;
  positionSeconds: number;
  durationSeconds: number;
  error: string | null;
  followEnabled: boolean;
  bottomInset: number;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onToggleFollow: () => void;
  onOpenReciters: () => void;
  onClose?: () => void;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

/** Reader audio controls wired to the real AlQuran.cloud ayah stream. */
export function AudioDock({
  reciterName,
  activeLabel,
  isPlaying,
  isBuffering,
  progress,
  positionSeconds,
  durationSeconds,
  error,
  followEnabled,
  bottomInset,
  onTogglePlay,
  onNext,
  onPrevious,
  onToggleFollow,
  onOpenReciters,
  onClose,
}: AudioDockProps) {
  const theme = useAppTheme();

  return (
    <View
      style={[
        styles.dock,
        {
          bottom: bottomInset + 10,
          left: theme.spacing.md,
          right: theme.spacing.md,
          backgroundColor:
            theme.mode === 'dark' ? theme.colors.surfaceElevated : '#FFFFFF',
          borderColor: theme.colors.border,
          borderRadius: theme.radii.lg,
          padding: 10,
        },
        theme.shadows.floating,
      ]}
    >
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="ஓதுபவரை மாற்று"
          onPress={onOpenReciters}
          style={[
            styles.artwork,
            {
              backgroundColor: theme.colors.header,
              borderRadius: theme.radii.sm,
            },
          ]}
        >
          <AppText
            variant="arabicSmall"
            color={theme.colors.gold}
            style={{ fontSize: 18, lineHeight: 26 }}
          >
            ق
          </AppText>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${reciterName}, ${activeLabel}`}
          onPress={onOpenReciters}
          style={styles.info}
        >
          <AppText variant="label" numberOfLines={1} style={{ fontSize: 12 }}>
            {activeLabel}
          </AppText>
          <AppText
            variant="caption"
            color={theme.colors.textMuted}
            numberOfLines={1}
            style={{ fontSize: 10, marginTop: 1 }}
          >
            {reciterName} · {AUDIO_PROVIDER.name}
          </AppText>
        </Pressable>

        <IconButton
          name="play-skip-back"
          label="முந்தைய வசனம்"
          onPress={onPrevious}
          size={17}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? 'இடைநிறுத்து' : 'இயக்கு'}
          accessibilityState={{ busy: isBuffering }}
          onPress={onTogglePlay}
          style={({ pressed }) => ({
            width: 42,
            height: 42,
            borderRadius: 21,
            backgroundColor: theme.colors.primary,
            alignItems: 'center',
            justifyContent: 'center',
            marginHorizontal: 2,
            opacity: pressed ? 0.75 : 1,
          })}
        >
          {isBuffering ? (
            <ActivityIndicator size="small" color={theme.colors.onPrimary} />
          ) : (
            <Ionicons
              name={isPlaying ? 'pause' : 'play'}
              size={20}
              color={theme.colors.onPrimary}
              style={{ marginLeft: isPlaying ? 0 : 2 }}
            />
          )}
        </Pressable>
        <IconButton
          name="play-skip-forward"
          label="அடுத்த வசனம்"
          onPress={onNext}
          size={17}
        />

        {onClose ? (
          <IconButton
            name="close"
            label="இயக்கியை மூடு"
            onPress={onClose}
            size={16}
            variant="soft"
            style={{ marginLeft: 4 }}
          />
        ) : null}
      </View>

      <View style={{ marginTop: 8 }}>
        <View style={styles.progressRow}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <ProgressBar value={progress} height={3} color={theme.colors.gold} />
          </View>
          <AppText variant="caption" style={{ fontSize: 9 }}>
            {formatTime(positionSeconds)} / {formatTime(durationSeconds)}
          </AppText>
        </View>
        <View style={styles.metaRow}>
          <AppText
            variant="caption"
            color={error ? theme.colors.danger : theme.colors.textMuted}
            numberOfLines={1}
            style={{ fontSize: 9, flex: 1, marginRight: 8 }}
          >
            {error ?? AUDIO_PROVIDER.attributionTamil}
          </AppText>
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel={
              followEnabled
                ? 'வசனம் பின்தொடர்தலை நிறுத்து'
                : 'வசனம் பின்தொடர்தலை இயக்கு'
            }
            accessibilityState={{ checked: followEnabled }}
            hitSlop={8}
            onPress={onToggleFollow}
            style={({ pressed }) => [
              styles.followChip,
              {
                borderRadius: theme.radii.pill,
                backgroundColor: followEnabled
                  ? theme.colors.primarySoft
                  : theme.colors.surfaceMuted,
                borderColor: followEnabled
                  ? theme.colors.primary
                  : theme.colors.border,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <Ionicons
              name={followEnabled ? 'locate' : 'locate-outline'}
              size={12}
              color={
                followEnabled
                  ? theme.colors.onPrimarySoft
                  : theme.colors.textMuted
              }
              style={{ marginRight: 4 }}
            />
            <AppText
              variant="label"
              color={
                followEnabled
                  ? theme.colors.onPrimarySoft
                  : theme.colors.textMuted
              }
              style={{ fontSize: 10 }}
            >
              பின்தொடர்
            </AppText>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    position: 'absolute',
    borderWidth: 1,
    zIndex: 20,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  artwork: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  info: {
    flex: 1,
    marginRight: 4,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 5,
  },
  followChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
  },
});
