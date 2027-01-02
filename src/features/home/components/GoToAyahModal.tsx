import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '../../../app/providers/PreferencesProvider';
import { AppText } from '../../../components/ui/AppText';
import { IconButton } from '../../../components/ui/IconButton';
import { CANONICAL_SURAHS, findCanonicalSurah } from '../../../data/canonicalSurahs';
import type { Surah } from '../../../types/content';

type SheetTab = 'reference' | 'picker';

const KEY_HEIGHT = 54;
const KEY_GAP = 10;
const WHEEL_ITEM_HEIGHT = 44;
const WHEEL_VISIBLE_ROWS = 7;
const WHEEL_PADDING_VERTICAL =
  ((WHEEL_VISIBLE_ROWS - 1) / 2) * WHEEL_ITEM_HEIGHT;
const WHEEL_HEIGHT = WHEEL_VISIBLE_ROWS * WHEEL_ITEM_HEIGHT;

export interface ParsedAyahReference {
  surahId: number;
  ayahNumber: number;
}

export type ParseReferenceResult =
  | { ok: true; value: ParsedAyahReference }
  | { ok: false; error: string };

/**
 * Parses a "surah:ayah" reference (e.g. "10:20") or plain surah number ("10" → 10:1)
 * against canonical surah metadata.
 */
export function parseAyahReference(raw: string): ParseReferenceResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: '10:20 போன்ற குறிப்பை உள்ளிடவும்',
    };
  }

  const parts = trimmed.split(':');
  if (parts.length > 2) {
    return {
      ok: false,
      error: 'சரியான வடிவத்தில் உள்ளிடவும் (எ.கா: 10:20)',
    };
  }

  const surahText = (parts[0] ?? '').trim();
  if (!/^\d+$/.test(surahText)) {
    return {
      ok: false,
      error: '1 முதல் 114 வரை உள்ள அத்தியாய எண்ணை உள்ளிடவும்',
    };
  }

  const surahId = Number(surahText);
  const surah = findCanonicalSurah(surahId);
  if (!surah) {
    return {
      ok: false,
      error: '1 முதல் 114 வரை உள்ள அத்தியாய எண்ணை உள்ளிடவும்',
    };
  }

  if (parts.length === 1 || (parts[1] ?? '').trim() === '') {
    return {
      ok: true,
      value: { surahId: surah.id, ayahNumber: 1 },
    };
  }

  const ayahText = (parts[1] ?? '').trim();
  if (!/^\d+$/.test(ayahText)) {
    return {
      ok: false,
      error: `வசன எண் 1 முதல் ${surah.ayahCount} வரை இருக்க வேண்டும்`,
    };
  }

  const ayahNumber = Number(ayahText);
  if (ayahNumber < 1 || ayahNumber > surah.ayahCount) {
    return {
      ok: false,
      error: `${surah.nameTamil} (${surah.id}): 1–${surah.ayahCount} வரை மட்டுமே`,
    };
  }

  return {
    ok: true,
    value: { surahId: surah.id, ayahNumber },
  };
}

interface GoToAyahModalProps {
  visible: boolean;
  initialSurahId?: number;
  initialAyahNumber?: number;
  onClose: () => void;
  onSelect: (surahId: number, ayahNumber: number) => void;
}

export function GoToAyahModal({
  visible,
  initialSurahId = 1,
  initialAyahNumber = 1,
  onClose,
  onSelect,
}: GoToAyahModalProps) {
  if (!visible) {
    return null;
  }

  return (
    <GoToAyahContent
      key={`${initialSurahId}:${initialAyahNumber}`}
      initialSurahId={initialSurahId}
      initialAyahNumber={initialAyahNumber}
      onClose={onClose}
      onSelect={onSelect}
    />
  );
}

interface GoToAyahContentProps {
  initialSurahId: number;
  initialAyahNumber: number;
  onClose: () => void;
  onSelect: (surahId: number, ayahNumber: number) => void;
}

function GoToAyahContent({
  initialSurahId,
  initialAyahNumber,
  onClose,
  onSelect,
}: GoToAyahContentProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<SheetTab>('reference');
  const [referenceInput, setReferenceInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const safeInitialSurah = findCanonicalSurah(initialSurahId) ?? CANONICAL_SURAHS[0];
  const initialSurah = safeInitialSurah ? safeInitialSurah.id : 1;
  const initialMaxAyah = safeInitialSurah ? safeInitialSurah.ayahCount : 7;
  const safeInitialAyah = Math.min(Math.max(initialAyahNumber, 1), initialMaxAyah);

  const [selectedSurahId, setSelectedSurahId] = useState(initialSurah);
  const [selectedAyahNumber, setSelectedAyahNumber] = useState(safeInitialAyah);

  const selectedSurah = useMemo(
    () => findCanonicalSurah(selectedSurahId) ?? CANONICAL_SURAHS[0],
    [selectedSurahId],
  );
  const maxAyah = selectedSurah ? selectedSurah.ayahCount : 7;
  const ayahNumbers = useMemo(
    () => Array.from({ length: maxAyah }, (_, index) => index + 1),
    [maxAyah],
  );

  const surahListRef = useRef<FlatList<Surah> | null>(null);
  const ayahListRef = useRef<FlatList<number> | null>(null);

  const selectSurah = useCallback(
    (nextSurahId: number) => {
      const nextSurah = findCanonicalSurah(nextSurahId);
      const nextMaxAyah = nextSurah ? nextSurah.ayahCount : 7;
      setSelectedSurahId(nextSurahId);
      if (selectedAyahNumber > nextMaxAyah) {
        setSelectedAyahNumber(nextMaxAyah);
        ayahListRef.current?.scrollToOffset({
          offset: (nextMaxAyah - 1) * WHEEL_ITEM_HEIGHT,
          animated: false,
        });
      }
    },
    [selectedAyahNumber],
  );

  const handleDigit = useCallback((digit: string) => {
    setError(null);
    setReferenceInput((prev) => {
      const colonIndex = prev.indexOf(':');
      if (colonIndex === -1) {
        if (prev.length >= 3) {
          return prev;
        }
        return prev + digit;
      }
      const ayahPart = prev.slice(colonIndex + 1);
      if (ayahPart.length >= 3) {
        return prev;
      }
      return prev + digit;
    });
  }, []);

  const handleColon = useCallback(() => {
    setError(null);
    setReferenceInput((prev) => {
      if (!prev || prev.includes(':')) {
        return prev;
      }
      return `${prev}:`;
    });
  }, []);

  const handleBackspace = useCallback(() => {
    setError(null);
    setReferenceInput((prev) => prev.slice(0, -1));
  }, []);

  const handleSubmitReference = useCallback(() => {
    const parsed = parseAyahReference(referenceInput);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setError(null);
    onSelect(parsed.value.surahId, parsed.value.ayahNumber);
    onClose();
  }, [onClose, onSelect, referenceInput]);

  const handleSubmitPicker = useCallback(() => {
    const clampedAyah = Math.min(Math.max(selectedAyahNumber, 1), maxAyah);
    onSelect(selectedSurahId, clampedAyah);
    onClose();
  }, [maxAyah, onClose, onSelect, selectedAyahNumber, selectedSurahId]);

  const handleSurahScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const rawIndex = Math.round(
        event.nativeEvent.contentOffset.y / WHEEL_ITEM_HEIGHT,
      );
      const clampedIndex = Math.min(
        Math.max(rawIndex, 0),
        CANONICAL_SURAHS.length - 1,
      );
      const nextSurah = CANONICAL_SURAHS[clampedIndex];
      if (nextSurah && nextSurah.id !== selectedSurahId) {
        selectSurah(nextSurah.id);
      }
    },
    [selectSurah, selectedSurahId],
  );

  const handleAyahScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const rawIndex = Math.round(
        event.nativeEvent.contentOffset.y / WHEEL_ITEM_HEIGHT,
      );
      const clampedAyah = Math.min(Math.max(rawIndex + 1, 1), maxAyah);
      if (clampedAyah !== selectedAyahNumber) {
        setSelectedAyahNumber(clampedAyah);
      }
    },
    [maxAyah, selectedAyahNumber],
  );

  const handlePressSurahItem = useCallback(
    (index: number, surahId: number) => {
      selectSurah(surahId);
      surahListRef.current?.scrollToOffset({
        offset: index * WHEEL_ITEM_HEIGHT,
        animated: true,
      });
    },
    [selectSurah],
  );

  const handlePressAyahItem = useCallback((ayahNumber: number) => {
    setSelectedAyahNumber(ayahNumber);
    ayahListRef.current?.scrollToOffset({
      offset: (ayahNumber - 1) * WHEEL_ITEM_HEIGHT,
      animated: true,
    });
  }, []);

  const selectedSurahIndex = Math.max(
    CANONICAL_SURAHS.findIndex((item) => item.id === selectedSurahId),
    0,
  );
  const selectedAyahIndex = Math.max(
    Math.min(selectedAyahNumber - 1, ayahNumbers.length - 1),
    0,
  );

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="வசனத்திற்கு செல்ல சாளரத்தை மூடு"
          onPress={onClose}
          style={styles.backdropDismiss}
        />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surface,
              borderTopLeftRadius: theme.radii.xxl,
              borderTopRightRadius: theme.radii.xxl,
              paddingBottom: Math.max(insets.bottom, theme.spacing.lg),
            },
          ]}
        >
          <View
            style={[
              styles.grabber,
              {
                backgroundColor: theme.colors.borderStrong,
                marginTop: theme.spacing.sm,
                marginBottom: theme.spacing.sm,
              },
            ]}
          />

          <View
            style={[
              styles.header,
              { paddingHorizontal: theme.spacing.lg },
            ]}
          >
            <AppText
              variant="heading"
              style={{ fontFamily: theme.fonts.tamilBold }}
            >
              வசனத்திற்கு செல்ல
            </AppText>
            <IconButton name="close" label="மூடு" onPress={onClose} />
          </View>

          <View
            style={[
              styles.tabRow,
              {
                borderBottomColor: theme.colors.divider,
                marginTop: theme.spacing.xs,
              },
            ]}
          >
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'reference' }}
              accessibilityLabel="குறிப்பை உள்ளிடவும்"
              onPress={() => setActiveTab('reference')}
              style={[
                styles.tabButton,
                { flex: 1.35 },
              ]}
            >
              <AppText
                variant="bodySmall"
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
                color={
                  activeTab === 'reference'
                    ? theme.colors.primary
                    : theme.colors.textMuted
                }
                style={{
                  fontFamily:
                    activeTab === 'reference'
                      ? theme.fonts.tamilSemiBold
                      : theme.fonts.tamilMedium,
                }}
              >
                குறிப்பை உள்ளிடவும்
              </AppText>
              <View
                style={[
                  styles.tabIndicator,
                  {
                    backgroundColor:
                      activeTab === 'reference'
                        ? theme.colors.primary
                        : 'transparent',
                  },
                ]}
              />
            </Pressable>

            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'picker' }}
              accessibilityLabel="தேர்வு"
              onPress={() => setActiveTab('picker')}
              style={[
                styles.tabButton,
                { flex: 0.85 },
              ]}
            >
              <AppText
                variant="bodySmall"
                numberOfLines={1}
                color={
                  activeTab === 'picker'
                    ? theme.colors.primary
                    : theme.colors.textMuted
                }
                style={{
                  fontFamily:
                    activeTab === 'picker'
                      ? theme.fonts.tamilSemiBold
                      : theme.fonts.tamilMedium,
                }}
              >
                தேர்வு
              </AppText>
              <View
                style={[
                  styles.tabIndicator,
                  {
                    backgroundColor:
                      activeTab === 'picker'
                        ? theme.colors.primary
                        : 'transparent',
                  },
                ]}
              />
            </Pressable>
          </View>

          {activeTab === 'reference' ? (
            <View
              style={{
                paddingHorizontal: theme.spacing.lg,
                paddingTop: theme.spacing.lg,
              }}
            >
              <View
                accessibilityLabel={
                  referenceInput
                    ? `உள்ளிட்ட குறிப்பு ${referenceInput}`
                    : 'உதாரணம் 10:20'
                }
                style={[
                  styles.displayBox,
                  {
                    backgroundColor: theme.colors.primarySoft,
                    borderRadius: theme.radii.lg,
                    borderWidth: error ? 1 : 0,
                    borderColor: error ? theme.colors.danger : 'transparent',
                  },
                ]}
              >
                <AppText
                  variant="display"
                  color={
                    referenceInput
                      ? theme.colors.primary
                      : theme.colors.textMuted
                  }
                  style={{
                    fontFamily: theme.fonts.tamilBold,
                    fontVariant: ['tabular-nums'],
                    letterSpacing: 1,
                    opacity: referenceInput ? 1 : 0.45,
                  }}
                >
                  {referenceInput || '10:20'}
                </AppText>
              </View>

              <AppText
                variant="caption"
                align="center"
                color={error ? theme.colors.danger : theme.colors.textSecondary}
                style={{
                  marginTop: theme.spacing.sm,
                  marginBottom: theme.spacing.md,
                  minHeight: 36,
                }}
              >
                {error ??
                  'குறிப்பு: 10வது அத்தியாயம் 20வது வசனத்திற்கு செல்ல 10:20 என்று உள்ளிடவும்'}
              </AppText>

              <View style={styles.keypad}>
                <View style={styles.keypadRow}>
                  <KeypadKey label="1" onPress={() => handleDigit('1')} />
                  <KeypadKey label="2" onPress={() => handleDigit('2')} />
                  <KeypadKey label="3" onPress={() => handleDigit('3')} />
                  <KeypadIconKey
                    icon="backspace-outline"
                    label="அழி"
                    onPress={handleBackspace}
                  />
                </View>

                <View style={styles.keypadMiddle}>
                  <View style={styles.keypadMiddleLeft}>
                    <View style={styles.keypadRow}>
                      <KeypadKey label="4" onPress={() => handleDigit('4')} />
                      <KeypadKey label="5" onPress={() => handleDigit('5')} />
                      <KeypadKey label="6" onPress={() => handleDigit('6')} />
                    </View>
                    <View style={styles.keypadRow}>
                      <KeypadKey label="7" onPress={() => handleDigit('7')} />
                      <KeypadKey label="8" onPress={() => handleDigit('8')} />
                      <KeypadKey label="9" onPress={() => handleDigit('9')} />
                    </View>
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="முக்காற்புள்ளி :"
                    onPress={handleColon}
                    style={({ pressed }) => [
                      styles.colonKey,
                      {
                        backgroundColor: theme.colors.primarySoft,
                        borderRadius: theme.radii.md,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <AppText
                      variant="display"
                      color={theme.colors.text}
                      style={{ fontFamily: theme.fonts.tamilBold }}
                    >
                      :
                    </AppText>
                  </Pressable>
                </View>

                <View style={styles.keypadRow}>
                  <KeypadKey label="0" onPress={() => handleDigit('0')} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="செல்"
                    onPress={handleSubmitReference}
                    style={({ pressed }) => [
                      styles.goButton,
                      {
                        backgroundColor: theme.colors.primary,
                        borderRadius: theme.radii.md,
                        opacity: pressed ? 0.85 : 1,
                      },
                    ]}
                  >
                    <AppText
                      variant="subheading"
                      color={theme.colors.onPrimary}
                      style={{ fontFamily: theme.fonts.tamilBold }}
                    >
                      செல்
                    </AppText>
                    <Ionicons
                      name="arrow-forward"
                      size={20}
                      color={theme.colors.onPrimary}
                      style={{ marginLeft: theme.spacing.sm }}
                    />
                  </Pressable>
                </View>
              </View>
            </View>
          ) : (
            <View
              style={{
                paddingTop: theme.spacing.sm,
              }}
            >
              <View style={styles.wheelContainer}>
                <View
                  style={[
                    styles.surahWheelColumn,
                    { borderRightColor: theme.colors.divider },
                  ]}
                >
                  <FlatList
                    ref={surahListRef}
                    data={CANONICAL_SURAHS}
                    keyExtractor={(item) => String(item.id)}
                    showsVerticalScrollIndicator={false}
                    snapToInterval={WHEEL_ITEM_HEIGHT}
                    decelerationRate="fast"
                    initialScrollIndex={selectedSurahIndex}
                    getItemLayout={(_, index) => ({
                      length: WHEEL_ITEM_HEIGHT,
                      offset: WHEEL_ITEM_HEIGHT * index,
                      index,
                    })}
                    contentContainerStyle={{
                      paddingVertical: WHEEL_PADDING_VERTICAL,
                    }}
                    onMomentumScrollEnd={handleSurahScrollEnd}
                    onScrollEndDrag={handleSurahScrollEnd}
                    renderItem={({ item, index }) => {
                      const distance = Math.abs(index - selectedSurahIndex);
                      const active = distance === 0;
                      const opacity =
                        distance === 0
                          ? 1
                          : distance === 1
                            ? 0.88
                            : distance === 2
                              ? 0.65
                              : 0.42;
                      const scale =
                        distance === 0
                          ? 1
                          : distance === 1
                            ? 0.92
                            : distance === 2
                              ? 0.84
                              : 0.76;

                      return (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          accessibilityLabel={`${item.id}. ${item.nameTamil}`}
                          onPress={() => handlePressSurahItem(index, item.id)}
                          style={styles.wheelItem}
                        >
                          <AppText
                            variant="subheading"
                            numberOfLines={1}
                            color={
                              active ? theme.colors.primary : theme.colors.text
                            }
                            style={{
                              opacity,
                              fontFamily: active
                                ? theme.fonts.tamilBold
                                : theme.fonts.tamilRegular,
                              transform: [{ scale }],
                            }}
                          >
                            {item.id}. {item.nameTamil}
                          </AppText>
                        </Pressable>
                      );
                    }}
                  />
                </View>

                <View style={styles.ayahWheelColumn}>
                  <FlatList
                    ref={ayahListRef}
                    data={ayahNumbers}
                    keyExtractor={(item) => String(item)}
                    showsVerticalScrollIndicator={false}
                    snapToInterval={WHEEL_ITEM_HEIGHT}
                    decelerationRate="fast"
                    initialScrollIndex={selectedAyahIndex}
                    getItemLayout={(_, index) => ({
                      length: WHEEL_ITEM_HEIGHT,
                      offset: WHEEL_ITEM_HEIGHT * index,
                      index,
                    })}
                    contentContainerStyle={{
                      paddingVertical: WHEEL_PADDING_VERTICAL,
                    }}
                    onMomentumScrollEnd={handleAyahScrollEnd}
                    onScrollEndDrag={handleAyahScrollEnd}
                    renderItem={({ item: ayahNumber, index }) => {
                      const distance = Math.abs(index - selectedAyahIndex);
                      const active = distance === 0;
                      const opacity =
                        distance === 0
                          ? 1
                          : distance === 1
                            ? 0.88
                            : distance === 2
                              ? 0.65
                              : 0.42;
                      const scale =
                        distance === 0
                          ? 1
                          : distance === 1
                            ? 0.92
                            : distance === 2
                              ? 0.84
                              : 0.76;

                      return (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          accessibilityLabel={`வசனம் ${ayahNumber}`}
                          onPress={() => handlePressAyahItem(ayahNumber)}
                          style={styles.wheelItem}
                        >
                          <AppText
                            variant="subheading"
                            color={
                              active ? theme.colors.primary : theme.colors.text
                            }
                            style={{
                              opacity,
                              fontFamily: active
                                ? theme.fonts.tamilBold
                                : theme.fonts.tamilRegular,
                              fontVariant: ['tabular-nums'],
                              transform: [{ scale }],
                            }}
                          >
                            {ayahNumber}
                          </AppText>
                        </Pressable>
                      );
                    }}
                  />
                </View>
              </View>

              <View
                style={{
                  paddingHorizontal: theme.spacing.lg,
                  paddingTop: theme.spacing.md,
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="செல்"
                  onPress={handleSubmitPicker}
                  style={({ pressed }) => [
                    styles.pickerGoButton,
                    {
                      backgroundColor: theme.colors.primary,
                      borderRadius: theme.radii.md,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <AppText
                    variant="subheading"
                    color={theme.colors.onPrimary}
                    style={{ fontFamily: theme.fonts.tamilBold }}
                  >
                    செல்
                  </AppText>
                  <Ionicons
                    name="arrow-forward"
                    size={20}
                    color={theme.colors.onPrimary}
                    style={{ marginLeft: theme.spacing.sm }}
                  />
                </Pressable>
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

function KeypadKey({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const theme = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.key,
        {
          backgroundColor: theme.colors.primarySoft,
          borderRadius: theme.radii.md,
          opacity: pressed ? 0.72 : 1,
        },
      ]}
    >
      <AppText
        variant="heading"
        color={theme.colors.text}
        style={{
          fontFamily: theme.fonts.tamilSemiBold,
          fontVariant: ['tabular-nums'],
        }}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

function KeypadIconKey({
  icon,
  label,
  onPress,
}: {
  icon: 'backspace-outline';
  label: string;
  onPress: () => void;
}) {
  const theme = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.key,
        {
          backgroundColor: theme.colors.primarySoft,
          borderRadius: theme.radii.md,
          opacity: pressed ? 0.72 : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={22} color={theme.colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdropDismiss: {
    flex: 1,
  },
  sheet: {
    overflow: 'hidden',
  },
  grabber: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
  },
  tabRow: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabButton: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 12,
  },
  tabIndicator: {
    height: 3,
    width: '100%',
    marginTop: 10,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
  },
  displayBox: {
    minHeight: 68,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  keypad: {
    gap: KEY_GAP,
  },
  keypadRow: {
    flexDirection: 'row',
    gap: KEY_GAP,
  },
  keypadMiddle: {
    flexDirection: 'row',
    gap: KEY_GAP,
  },
  keypadMiddleLeft: {
    flex: 3,
    gap: KEY_GAP,
  },
  key: {
    flex: 1,
    height: KEY_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colonKey: {
    flex: 1,
    height: KEY_HEIGHT * 2 + KEY_GAP,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goButton: {
    flex: 3,
    height: KEY_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelContainer: {
    height: WHEEL_HEIGHT,
    flexDirection: 'row',
  },
  surahWheelColumn: {
    flex: 2.3,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  ayahWheelColumn: {
    flex: 1,
  },
  wheelItem: {
    height: WHEEL_ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  pickerGoButton: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
