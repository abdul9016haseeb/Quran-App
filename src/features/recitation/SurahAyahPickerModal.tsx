import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import { useAppTheme } from '../../app/providers/PreferencesProvider';
import { AppText } from '../../components/ui/AppText';
import { IconButton } from '../../components/ui/IconButton';
import { MOCK_SURAHS } from '../../data/mock/surahs';
import type { Surah } from '../../types/content';

interface SurahAyahPickerModalProps {
  visible: boolean;
  currentSurahId: number;
  currentAyahNumber: number;
  onClose: () => void;
  onSelect: (surahId: number, ayahNumber: number) => void;
}

export function SurahAyahPickerModal({
  visible,
  currentSurahId,
  currentAyahNumber,
  onClose,
  onSelect,
}: SurahAyahPickerModalProps) {
  const theme = useAppTheme();
  const [selectedSurahId, setSelectedSurahId] = useState(currentSurahId);

  const selectedSurah: Surah | undefined = useMemo(
    () => MOCK_SURAHS.find((s) => s.id === selectedSurahId) ?? MOCK_SURAHS[0],
    [selectedSurahId],
  );

  const ayahNumbers = useMemo(() => {
    const count = selectedSurah?.ayahCount ?? 1;
    return Array.from({ length: count }, (_, idx) => idx + 1);
  }, [selectedSurah]);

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
                {selectedSurah?.nameTamil ?? ''} · {selectedSurah?.ayahCount ?? 0}{' '}
                வசனங்கள்
              </AppText>
            </View>
            <IconButton
              name="close"
              label="மூடு"
              variant="soft"
              onPress={onClose}
            />
          </View>

          <View style={styles.columns}>
            <FlatList
              data={MOCK_SURAHS as Surah[]}
              keyExtractor={(item) => String(item.id)}
              style={[
                styles.surahList,
                { borderRightColor: theme.colors.divider },
              ]}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => {
                const active = item.id === selectedSurahId;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${item.id}. ${item.nameTamil}`}
                    onPress={() => setSelectedSurahId(item.id)}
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
    height: '76%',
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
