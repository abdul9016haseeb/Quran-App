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
  /** Shown only for actionable states (downloading, errors, missing key, analyzing). */
  noticeText?: string | null;
  noticeTone?: 'default' | 'warning' | 'danger' | 'primary';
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
  noticeText = null,
  noticeTone = 'default',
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
  const noticeColor =
    noticeTone === 'danger'
      ? theme.colors.danger
      : noticeTone === 'warning'
        ? theme.colors.warning
        : noticeTone === 'primary'
          ? theme.colors.primary
          : theme.colors.textSecondary;

  return (
    <View
      style={[
        styles.dock,
        {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.border,
          paddingHorizontal: theme.spacing.lg,
          paddingTop: isListening || noticeText ? theme.spacing.xs : theme.spacing.sm,
          paddingBottom: Math.max(insets.bottom, theme.spacing.sm),
        },
      ]}
    >
      {isListening ? (
        <DockListeningStrip
          theme={theme}
          mode={mode}
          elapsedSec={elapsedSec}
          speechActive={speechActive}
          canCancel={canCancel}
          onCancel={onCancel}
        />
      ) : null}

      {noticeText ? (
        <AppText
          variant="caption"
          color={noticeColor}
          align="center"
          accessibilityLiveRegion="polite"
          numberOfLines={2}
          style={{ marginBottom: theme.spacing.xs }}
        >
          {noticeText}
        </AppText>
      ) : null}

      <DockControlsRow
        theme={theme}
        mode={mode}
        phase={phase}
        mistakeCount={mistakeCount}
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

interface DockListeningStripProps {
  theme: AppTheme;
  mode: RecitationMode;
  elapsedSec: number;
  speechActive: boolean;
  canCancel: boolean;
  onCancel: () => void;
}

const DockListeningStrip = React.memo(function DockListeningStrip({
  theme,
  mode,
  elapsedSec,
  speechActive,
  canCancel,
  onCancel,
}: DockListeningStripProps) {
  return (
    <View style={[styles.listeningRow, { marginBottom: theme.spacing.xs }]}>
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
            { backgroundColor: theme.colors.danger },
          ]}
        />
        <AppText
          variant="label"
          color={theme.colors.text}
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {formatRecitationTimer(elapsedSec)}
        </AppText>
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
      </View>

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
  mistakeCount: number;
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
  mistakeCount,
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
      <View style={styles.sideGroupLeft}>
        <DockIconButton
          name="list-outline"
          label={
            mistakeCount > 0
              ? `பிழை பட்டியல் மற்றும் பகுப்பாய்வு (${mistakeCount} பிழைகள்)`
              : 'பிழை பட்டியலைத் திற'
          }
          badgeCount={mistakeCount}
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

      <View style={styles.sideGroupRight}>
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
    </View>
  );
});

function DockIconButton({
  name,
  label,
  active = false,
  disabled = false,
  badgeCount = 0,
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
  badgeCount?: number;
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
            : theme.colors.surfaceMuted,
          borderColor: active ? theme.colors.primary : theme.colors.border,
          opacity: disabled ? 0.35 : pressed ? 0.72 : 1,
        },
      ]}
    >
      <Ionicons
        name={name}
        size={20}
        color={active ? theme.colors.onPrimarySoft : theme.colors.text}
      />
      {badgeCount > 0 ? (
        <View
          style={[
            styles.badge,
            {
              backgroundColor: theme.colors.danger,
              borderColor: theme.colors.surface,
            },
          ]}
        >
          <AppText
            variant="label"
            color={theme.colors.onPrimary}
            style={styles.badgeText}
          >
            {badgeCount > 99 ? '99+' : String(badgeCount)}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dock: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  listeningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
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
  sideGroupLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 10,
  },
  sideGroupRight: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
  },
  dockIconBtn: {
    width: 44,
    height: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 9,
    lineHeight: 11,
    fontVariant: ['tabular-nums'],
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
