import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '../../app/providers/PreferencesProvider';
import type { AppTheme } from '../../theme/tokens';
import { AppText } from '../../components/ui/AppText';
import {
  formatRecitationTimer,
  type RecitationMode,
  type RecitationPhase,
} from './recitationLogic';

interface RecitationDockProps {
  mode: RecitationMode;
  phase: RecitationPhase;
  elapsedSec: number;
  speechActive: boolean;
  mistakeCount: number;
  hideVerses: boolean;
  statusText: string;
  micLabel: string;
  micDisabled?: boolean;
  canPeek: boolean;
  canRevealAyah: boolean;
  canCancel: boolean;
  onOpenMistakes: () => void;
  onToggleHideVerses: () => void;
  onPeekWord: () => void;
  onRevealAyah: () => void;
  onMicPress: () => void;
  onCancel: () => void;
}

const WAVE_HEIGHTS = [6, 12, 8, 16, 10, 14, 7];

export function RecitationDock({
  mode,
  phase,
  elapsedSec,
  speechActive,
  mistakeCount,
  hideVerses,
  statusText,
  micLabel,
  micDisabled = false,
  canPeek,
  canRevealAyah,
  canCancel,
  onOpenMistakes,
  onToggleHideVerses,
  onPeekWord,
  onRevealAyah,
  onMicPress,
  onCancel,
}: RecitationDockProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();

  const isListening = phase === 'listening';
  const isCompleted = phase === 'completed';

  return (
    <View
      style={[
        styles.dock,
        {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.border,
          paddingHorizontal: theme.spacing.lg,
          paddingTop: theme.spacing.sm,
          paddingBottom: Math.max(insets.bottom, theme.spacing.md),
        },
      ]}
    >
      <DockPillRow
        theme={theme}
        mode={mode}
        phase={phase}
        elapsedSec={elapsedSec}
        speechActive={speechActive}
        mistakeCount={mistakeCount}
        canCancel={canCancel}
        onOpenMistakes={onOpenMistakes}
        onCancel={onCancel}
      />

      <AppText
        variant="caption"
        color={
          isCompleted
            ? theme.colors.success
            : isListening
              ? theme.colors.primary
              : theme.colors.textSecondary
        }
        accessibilityLiveRegion="polite"
        numberOfLines={2}
        style={{ marginTop: theme.spacing.xs, marginBottom: theme.spacing.sm }}
      >
        {statusText}
      </AppText>

      <DockControlsRow
        theme={theme}
        mode={mode}
        phase={phase}
        hideVerses={hideVerses}
        micLabel={micLabel}
        micDisabled={micDisabled}
        canPeek={canPeek}
        canRevealAyah={canRevealAyah}
        onOpenMistakes={onOpenMistakes}
        onToggleHideVerses={onToggleHideVerses}
        onPeekWord={onPeekWord}
        onRevealAyah={onRevealAyah}
        onMicPress={onMicPress}
      />
    </View>
  );
}

interface DockPillRowProps {
  theme: AppTheme;
  mode: RecitationMode;
  phase: RecitationPhase;
  elapsedSec: number;
  speechActive: boolean;
  mistakeCount: number;
  canCancel: boolean;
  onOpenMistakes: () => void;
  onCancel: () => void;
}

const DockPillRow = React.memo(function DockPillRow({
  theme,
  mode,
  phase,
  elapsedSec,
  speechActive,
  mistakeCount,
  canCancel,
  onOpenMistakes,
  onCancel,
}: DockPillRowProps) {
  const isListening = phase === 'listening';
  const isCompleted = phase === 'completed';

  return (
    <View style={styles.pillRow}>
      <View
        style={[
          styles.timerPill,
          {
            backgroundColor: theme.colors.surfaceMuted,
            borderColor: theme.colors.border,
            borderRadius: theme.radii.pill,
          },
        ]}
      >
        <View
          style={[
            styles.statusDot,
            {
              backgroundColor: isListening
                ? theme.colors.danger
                : isCompleted
                  ? theme.colors.success
                  : theme.colors.textMuted,
            },
          ]}
        />
        <AppText
          variant="label"
          color={theme.colors.text}
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {formatRecitationTimer(elapsedSec)}
        </AppText>
        {isListening ? (
          <View accessible={false} style={styles.miniWave}>
            {WAVE_HEIGHTS.map((h, idx) => (
              <View
                key={idx}
                style={{
                  width: 2.5,
                  height: speechActive || mode === 'demo' ? h : 4,
                  borderRadius: 2,
                  backgroundColor:
                    speechActive || mode === 'demo'
                      ? theme.colors.primary
                      : theme.colors.borderStrong,
                }}
              />
            ))}
          </View>
        ) : null}
      </View>

      {mistakeCount > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${mistakeCount} ${mistakeCount === 1 ? 'பிழை' : 'பிழைகள்'}, பட்டியலைப் பார்`}
          onPress={onOpenMistakes}
          style={[
            styles.mistakePill,
            {
              backgroundColor: theme.colors.danger,
              borderRadius: theme.radii.pill,
              paddingHorizontal: theme.spacing.md,
            },
          ]}
        >
          <Ionicons
            name="alert-circle-outline"
            size={14}
            color={theme.colors.onPrimary}
          />
          <AppText
            variant="label"
            color={theme.colors.onPrimary}
            style={{ marginLeft: theme.spacing.xs }}
          >
            {mistakeCount} {mistakeCount === 1 ? 'பிழை' : 'பிழைகள்'}
          </AppText>
        </Pressable>
      ) : null}

      {canCancel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="பதிவை ரத்து செய்"
          onPress={onCancel}
          style={[
            styles.cancelPill,
            {
              borderColor: theme.colors.borderStrong,
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radii.pill,
              paddingHorizontal: theme.spacing.md,
            },
          ]}
        >
          <Ionicons
            name="close"
            size={15}
            color={theme.colors.textSecondary}
          />
          <AppText
            variant="label"
            color={theme.colors.textSecondary}
            style={{ marginLeft: theme.spacing.xxs }}
          >
            ரத்து
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
});

interface DockControlsRowProps {
  theme: AppTheme;
  mode: RecitationMode;
  phase: RecitationPhase;
  hideVerses: boolean;
  micLabel: string;
  micDisabled: boolean;
  canPeek: boolean;
  canRevealAyah: boolean;
  onOpenMistakes: () => void;
  onToggleHideVerses: () => void;
  onPeekWord: () => void;
  onRevealAyah: () => void;
  onMicPress: () => void;
}

const DockControlsRow = React.memo(function DockControlsRow({
  theme,
  mode,
  phase,
  hideVerses,
  micLabel,
  micDisabled,
  canPeek,
  canRevealAyah,
  onOpenMistakes,
  onToggleHideVerses,
  onPeekWord,
  onRevealAyah,
  onMicPress,
}: DockControlsRowProps) {
  const isListening = phase === 'listening';
  const isCompleted = phase === 'completed';
  const micIcon: 'mic' | 'pause' | 'stop' | 'play' | 'refresh' =
    isListening
      ? mode === 'mic'
        ? 'stop'
        : 'pause'
      : phase === 'paused'
        ? 'play'
        : isCompleted
          ? 'refresh'
          : 'mic';

  return (
    <View style={styles.controlsRow}>
      <View
        style={[
          styles.toolCluster,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: theme.radii.pill,
          },
          theme.shadows.card,
        ]}
      >
        <DockIconButton
          name="list-outline"
          label="பிழை பட்டியலைத் திற"
          onPress={onOpenMistakes}
        />
        <DockIconButton
          name={hideVerses ? 'eye-off-outline' : 'eye-outline'}
          label={
            hideVerses
              ? 'மறைக்கப்பட்ட வசனங்களைக் காட்டு'
              : 'மனப்பாடத்திற்கு வசனங்களை மறை'
          }
          active={hideVerses}
          onPress={onToggleHideVerses}
        />
        <DockIconButton
          name="chevron-back"
          label="அடுத்த சொல்லைக் காட்டு"
          disabled={!canPeek}
          onPress={onPeekWord}
        />
        <DockIconButton
          name="play-back-outline"
          label="இந்த வசனத்தை முழுவதும் காட்டு"
          disabled={!canRevealAyah}
          onPress={onRevealAyah}
        />
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={micLabel}
        accessibilityState={{ busy: isListening, disabled: micDisabled }}
        disabled={micDisabled}
        onPress={onMicPress}
        style={({ pressed }) => [
          styles.micHalo,
          {
            backgroundColor: isListening
              ? theme.colors.primarySoft
              : theme.colors.surfaceMuted,
            borderColor: isListening
              ? theme.colors.primary
              : theme.colors.borderStrong,
            opacity: micDisabled ? 0.45 : pressed ? 0.85 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.micCore,
            {
              backgroundColor: isListening
                ? theme.colors.primary
                : theme.colors.header,
            },
            theme.shadows.floating,
          ]}
        >
          <Ionicons
            name={micIcon}
            size={22}
            color={theme.colors.headerText}
          />
        </View>
      </Pressable>
    </View>
  );
});

function DockIconButton({
  name,
  label,
  active = false,
  disabled = false,
  onPress,
}: {
  name:
    | 'list-outline'
    | 'eye-outline'
    | 'eye-off-outline'
    | 'chevron-back'
    | 'play-back-outline';
  label: string;
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const theme = useAppTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.dockIconBtn,
        {
          borderRadius: theme.radii.pill,
          backgroundColor: active
            ? theme.colors.primarySoft
            : 'transparent',
          opacity: disabled ? 0.35 : pressed ? 0.7 : 1,
        },
      ]}
    >
      <Ionicons
        name={name}
        size={20}
        color={active ? theme.colors.onPrimarySoft : theme.colors.text}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dock: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  timerPill: {
    minHeight: 32,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    gap: 6,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  miniWave: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginLeft: 2,
  },
  mistakePill: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
  },
  cancelPill: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  toolCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  dockIconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micHalo: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micCore: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
