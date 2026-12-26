import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { useAppTheme } from '../../app/providers/PreferencesProvider';
import { AppText } from '../../components/ui/AppText';
import { IconButton } from '../../components/ui/IconButton';
import { SearchField } from '../../components/ui/SearchField';
import { MOCK_SURAHS } from '../../data/mock/surahs';
import type { Surah } from '../../types/content';

interface SurahAyahPickerModalProps {
  visible: boolean;
  currentSurahId: number;
  currentAyahNumber: number;
  onClose: () => void;
  onSelect: (surahId: number, ayahNumber: number) => void;
}

export function SurahAyahPickerModal(props: SurahAyahPickerModalProps) {
  if (!props.visible) {
    return null;
  }
  return (
    <SurahAyahPickerContent
      key={`${props.currentSurahId}:${props.currentAyahNumber}`}
      {...props}
    />
  );
}

function SurahAyahPickerContent({
  visible,
  currentSurahId,
  currentAyahNumber,
  onClose,
  onSelect,
}: SurahAyahPickerModalProps) {
  const theme = useAppTheme();
  const [selectedSurahId, setSelectedSurahId] = useState(currentSurahId);
  const [surahQuery, setSurahQuery] = useState('');
  const [ayahJumpText, setAyahJumpText] = useState('');
  const [ayahJumpError, setAyahJumpError] = useState<string | null>(null);

  const filteredSurahs = useMemo(() => {
    const trimmed = surahQuery.trim().toLowerCase();
    if (!trimmed) {
      return MOCK_SURAHS as Surah[];
    }
    return (MOCK_SURAHS as Surah[]).filter(
      (s) =>
        String(s.id) === trimmed ||
        s.nameTamil.toLowerCase().includes(trimmed) ||
        s.nameTransliteration.toLowerCase().includes(trimmed) ||
        s.nameArabic.includes(surahQuery.trim()),
    );
  }, [surahQuery]);

  const selectedSurah: Surah | undefined = useMemo(
    () => MOCK_SURAHS.find((s) => s.id === selectedSurahId) ?? MOCK_SURAHS[0],
    [selectedSurahId],
  );

  const maxAyah = selectedSurah?.ayahCount ?? 1;
  const ayahNumbers = useMemo(
    () => Array.from({ length: maxAyah }, (_, idx) => idx + 1),
    [maxAyah],
  );

  const handleAyahJump = () => {
    const parsed = Number(ayahJumpText.trim());
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > maxAyah) {
      setAyahJumpError(`1 முதல் ${maxAyah} வரை உள்ளிடவும்`);
      return;
    }
    setAyahJumpError(null);
    onSelect(selectedSurahId, parsed);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.backdrop,
          { backgroundColor: theme.colors.overlay },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="அத்தியாயத் தேர்வை மூடு"
          onPress={onClose}
          style={styles.backdropDismiss}
        />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.background,
              borderTopLeftRadius: theme.radii.xxl,
              borderTopRightRadius: theme.radii.xxl,
              paddingTop: theme.spacing.sm,
            },
          ]}
        >
          <View
            style={[
              styles.grabber,
              { backgroundColor: theme.colors.borderStrong },
            ]}
          />

          <View
            style={[
              styles.header,
              {
                paddingHorizontal: theme.spacing.lg,
                paddingBottom: theme.spacing.md,
                borderBottomColor: theme.colors.divider,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <AppText variant="heading">அத்தியாயம் · வசனம்</AppText>
              <AppText variant="caption" color={theme.colors.textMuted}>
                {selectedSurah?.nameTamil ?? ''} · {maxAyah} வசனங்கள்
              </AppText>
            </View>
            <IconButton
              name="close"
              label="மூடு"
              variant="soft"
              onPress={onClose}
            />
          </View>

          <View
            style={{
              paddingHorizontal: theme.spacing.lg,
              paddingVertical: theme.spacing.sm,
              gap: theme.spacing.sm,
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: theme.colors.divider,
            }}
          >
            <SearchField
              value={surahQuery}
              onChangeText={setSurahQuery}
              placeholder="அத்தியாயம் எண் அல்லது பெயர்…"
            />

            <View style={styles.jumpRow}>
              <TextInput
                accessibilityLabel="வசனம் எண்"
                keyboardType="number-pad"
                value={ayahJumpText}
                onChangeText={(txt) => {
                  setAyahJumpText(txt);
                  if (ayahJumpError) setAyahJumpError(null);
                }}
                onSubmitEditing={handleAyahJump}
                placeholder={`வசனம் (1–${maxAyah})`}
                placeholderTextColor={theme.colors.textMuted}
                returnKeyType="go"
                style={[
                  styles.jumpInput,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: ayahJumpError
                      ? theme.colors.danger
                      : theme.colors.border,
                    borderRadius: theme.radii.md,
                    color: theme.colors.text,
                    fontFamily: theme.fonts.tamilRegular,
                  },
                ]}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="தேர்ந்தெடுத்த வசனத்திற்குச் செல்"
                onPress={handleAyahJump}
                style={[
                  styles.jumpBtn,
                  {
                    backgroundColor: theme.colors.primary,
                    borderRadius: theme.radii.md,
                    paddingHorizontal: theme.spacing.lg,
                  },
                ]}
              >
                <AppText variant="label" color={theme.colors.onPrimary}>
                  செல்
                </AppText>
              </Pressable>
            </View>
            {ayahJumpError ? (
              <AppText variant="caption" color={theme.colors.danger}>
                {ayahJumpError}
              </AppText>
            ) : null}
          </View>

          <View style={styles.columns}>
            <FlatList
              data={filteredSurahs}
              keyExtractor={(item) => String(item.id)}
              style={[
                styles.surahList,
                { borderRightColor: theme.colors.divider },
              ]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => {
                const active = item.id === selectedSurahId;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${item.id}. ${item.nameTamil}`}
                    onPress={() => {
                      setSelectedSurahId(item.id);
                      setAyahJumpError(null);
                    }}
                    style={[
                      styles.surahRow,
                      {
                        backgroundColor: active
                          ? theme.colors.primarySoft
                          : 'transparent',
                        paddingHorizontal: theme.spacing.md,
                      },
                    ]}
                  >
                    <AppText
                      variant="label"
                      color={
                        active
                          ? theme.colors.onPrimarySoft
                          : theme.colors.textMuted
                      }
                      style={{ width: 28 }}
                    >
                      {item.id}
                    </AppText>
                    <View style={{ flex: 1 }}>
                      <AppText
                        variant="bodySmall"
                        color={
                          active
                            ? theme.colors.onPrimarySoft
                            : theme.colors.text
                        }
                        numberOfLines={1}
                      >
                        {item.nameTamil}
                      </AppText>
                      <AppText
                        variant="arabicSmall"
                        color={theme.colors.textMuted}
                        numberOfLines={1}
                      >
                        {item.nameArabic}
                      </AppText>
                    </View>
                    {active ? (
                      <Ionicons
                        name="chevron-forward"
                        size={14}
                        color={theme.colors.onPrimarySoft}
                      />
                    ) : null}
                  </Pressable>
                );
              }}
            />

            <FlatList
              data={ayahNumbers}
              keyExtractor={(num) => String(num)}
              style={styles.ayahList}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item: ayahNum }) => {
                const isCurrent =
                  selectedSurahId === currentSurahId &&
                  ayahNum === currentAyahNumber;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`வசனம் ${ayahNum}`}
                    onPress={() => {
                      onSelect(selectedSurahId, ayahNum);
                      onClose();
                    }}
                    style={[
                      styles.ayahRow,
                      {
                        backgroundColor: isCurrent
                          ? theme.colors.primary
                          : 'transparent',
                        borderRadius: theme.radii.sm,
                        marginHorizontal: theme.spacing.sm,
                        marginVertical: 2,
                      },
                    ]}
                  >
                    <AppText
                      variant="bodySmall"
                      color={
                        isCurrent
                          ? theme.colors.onPrimary
                          : theme.colors.text
                      }
                    >
                      {ayahNum}
                    </AppText>
                  </Pressable>
                );
              }}
            />
          </View>
        </View>
      </View>
    </Modal>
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
    height: '82%',
    overflow: 'hidden',
  },
  grabber: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  jumpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  jumpInput: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  jumpBtn: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  columns: {
    flex: 1,
    flexDirection: 'row',
  },
  surahList: {
    flex: 2.2,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  ayahList: {
    flex: 1,
  },
  surahRow: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  ayahRow: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
