import Ionicons from '@expo/vector-icons/Ionicons';
import { useAudioPlayerStatus, type AudioPlayer } from 'expo-audio';
import React, { useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '../../../app/providers/PreferencesProvider';
import { AppText } from '../../../components/ui/AppText';
import { IconButton } from '../../../components/ui/IconButton';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { AUDIO_PROVIDER } from '../audioSource';

interface AudioDockProps {
  player: AudioPlayer;
  reciterName: string;
  activeLabel: string;
  isPlaying: boolean;
  isBuffering: boolean;
  error: string | null;
  bottomInset: number;
  getRepeatOne: () => boolean;
  subscribeRepeatOne: (listener: () => void) => () => void;
  onToggleRepeatOne: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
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

/**
 * Isolates 250 ms playback progress updates to only the progress bar and timer,
 * preventing SurahReaderScreen and FlatList from re-rendering during audio.
 */
const AudioProgressSection = React.memo(function AudioProgressSection({
  player,
  error,
}: {
  player: AudioPlayer;
  error: string | null;
}) {
  const theme = useAppTheme();
  const status = useAudioPlayerStatus(player);
  const duration = Number.isFinite(status.duration) ? status.duration : 0;
  const position = Number.isFinite(status.currentTime) ? status.currentTime : 0;
  const progress = duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;

  return (
    <View style={{ marginTop: 8 }}>
      <ProgressBar value={progress} height={3} color={theme.colors.gold} />
      <View style={styles.metaRow}>
        <AppText
          variant="caption"
          color={error ? theme.colors.danger : theme.colors.textMuted}
          numberOfLines={1}
          style={{ fontSize: 9, flex: 1, marginRight: 8 }}
        >
          {error ?? AUDIO_PROVIDER.attributionTamil}
        </AppText>
        <AppText variant="caption" style={{ fontSize: 9 }}>
          {formatTime(position)} / {formatTime(duration)}
        </AppText>
      </View>
    </View>
  );
});

/**
 * Subscribes independently to Repeat One state so toggling never forces
 * SurahReaderScreen, FlatList, or AudioDock's outer container to re-render.
 */
const RepeatOneButton = React.memo(function RepeatOneButton({
  getRepeatOne,
  subscribeRepeatOne,
  onToggle,
}: {
  getRepeatOne: () => boolean;
  subscribeRepeatOne: (listener: () => void) => () => void;
  onToggle: () => void;
}) {
  const theme = useAppTheme();
  const repeatOne = useSyncExternalStore(subscribeRepeatOne, getRepeatOne);

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={
        repeatOne
          ? 'ஒரு வசனம் மீண்டும் இயக்குதல் இயக்கத்தில்'
          : 'ஒரு வசனம் மீண்டும் இயக்கு'
      }
      accessibilityState={{ checked: repeatOne }}
      hitSlop={4}
      onPress={onToggle}
      style={({ pressed }) => [
        styles.repeatButton,
        {
          backgroundColor: repeatOne
            ? theme.colors.primarySoft
            : 'transparent',
          borderColor: repeatOne ? theme.colors.primary : 'transparent',
          opacity: pressed ? 0.72 : 1,
        },
      ]}
    >
      <Ionicons
        name="repeat"
        size={18}
        color={repeatOne ? theme.colors.onPrimarySoft : theme.colors.textMuted}
      />
      <View
        pointerEvents="none"
        style={[
          styles.repeatBadge,
          {
            backgroundColor: repeatOne
              ? theme.colors.primary
              : theme.colors.textMuted,
          },
        ]}
      >
        <AppText
          variant="label"
          color={theme.colors.onPrimary}
          style={{ fontSize: 8, lineHeight: 10 }}
        >
          1
        </AppText>
      </View>
    </Pressable>
  );
});

/** Reader audio controls wired to the real AlQuran.cloud ayah stream. */
function AudioDockComponent({
  player,
  reciterName,
  activeLabel,
  isPlaying,
  isBuffering,
  error,
  bottomInset,
  getRepeatOne,
  subscribeRepeatOne,
  onToggleRepeatOne,
  onTogglePlay,
  onNext,
  onPrevious,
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
            style={{ fontSize: 17, lineHeight: 24 }}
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

        <RepeatOneButton
          getRepeatOne={getRepeatOne}
          subscribeRepeatOne={subscribeRepeatOne}
          onToggle={onToggleRepeatOne}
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

      <AudioProgressSection player={player} error={error} />
    </View>
  );
}

export const AudioDock = React.memo(AudioDockComponent);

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
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  info: {
    flex: 1,
    marginRight: 4,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 5,
  },
  repeatButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  repeatBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    minWidth: 12,
    height: 12,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
});
