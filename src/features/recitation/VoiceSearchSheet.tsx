import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import { useAppTheme } from '../../app/providers/PreferencesProvider';
import { AppText } from '../../components/ui/AppText';
import { Card } from '../../components/ui/Card';
import { IconButton } from '../../components/ui/IconButton';
import { SampleBadge } from '../../components/ui/SampleBadge';
import { SearchField } from '../../components/ui/SearchField';
import { findSurah } from '../../data/mock/surahs';
import { useQuranSearch } from '../../data/quranRepository';

interface VoiceSearchSheetProps {
  visible: boolean;
  initialQuery?: string;
  devMicAvailable: boolean;
  isListening: boolean;
  speechActive: boolean;
  onClose: () => void;
  onSelectAyah: (surahId: number, ayahNumber: number) => void;
  onOpenInReader: (surahId: number, ayahNumber: number) => void;
}

export function VoiceSearchSheet({
  visible,
  initialQuery = '',
  devMicAvailable,
  isListening,
  speechActive,
  onClose,
  onSelectAyah,
  onOpenInReader,
}: VoiceSearchSheetProps) {
  const theme = useAppTheme();
  const [query, setQuery] = useState(initialQuery);
  const { results } = useQuranSearch(query);

  if (!visible) return null;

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
          accessibilityLabel="குரல் தேடலை மூடு"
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
              <AppText variant="heading">குரல் தேடல்</AppText>
              <AppText variant="caption" color={theme.colors.textMuted}>
                ஆஃப்லைன் குர்ஆன் தேடல் + பரிசோதனை நிலை
              </AppText>
            </View>
            <SampleBadge label="உரைத் தேடல்" />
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
              paddingTop: theme.spacing.md,
              gap: theme.spacing.md,
            }}
          >
            <View
              style={[
                styles.voiceCard,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: speechActive
                    ? theme.colors.primary
                    : theme.colors.border,
                  borderRadius: theme.radii.lg,
                  padding: theme.spacing.md,
                },
              ]}
            >
              <View
                style={[
                  styles.micCircle,
                  {
                    backgroundColor: isListening
                      ? theme.colors.primary
                      : theme.colors.primarySoft,
                  },
                ]}
              >
                <Ionicons
                  name="mic"
                  size={22}
                  color={
                    isListening
                      ? theme.colors.onPrimary
                      : theme.colors.onPrimarySoft
                  }
                />
              </View>
              <View style={{ flex: 1, marginLeft: theme.spacing.md }}>
                <AppText variant="bodySmall" color={theme.colors.text}>
                  {isListening
                    ? speechActive
                      ? 'குரல் உணரப்படுகிறது…'
                      : 'மைக் கேட்கிறது…'
                    : 'குரல்-வழி வசனத் தேடல் இன்னும் தயாராகவில்லை'}
                </AppText>
                <AppText
                  variant="caption"
                  color={theme.colors.textMuted}
                  style={{ marginTop: 2 }}
                >
                  {devMicAvailable
                    ? 'தற்போதைய சாதன மாதிரி அரபு சொல் தேடலை வழங்காது; கீழே உள்ள ஆஃப்லைன் தேடலைப் பயன்படுத்தவும்.'
                    : 'தற்சமயம் கீழே தமிழ் அல்லது அரபு சொற்களைத் தட்டச்சு செய்து ஆஃப்லைனில் தேடுங்கள்.'}
                </AppText>
              </View>
            </View>

            <SearchField
              value={query}
              onChangeText={setQuery}
              placeholder="அரபு அல்லது தமிழ் சொல்லைத் தேடுங்கள்…"
              autoFocus={false}
            />
          </View>

          <FlatList
            data={results}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{
              padding: theme.spacing.lg,
              gap: theme.spacing.sm,
              paddingBottom: theme.spacing.xxl,
            }}
            ListEmptyComponent={
              <Card>
                <AppText variant="bodySmall" color={theme.colors.textSecondary}>
                  {query.trim().length < 2
                    ? 'வசனங்களைக் காண குறைந்தது 2 எழுத்துகளை உள்ளிடவும்.'
                    : 'பொருத்தமான வசனங்கள் கிடைக்கவில்லை.'}
                </AppText>
              </Card>
            }
            renderItem={({ item }) => {
              const surah = findSurah(item.surahId);
              return (
                <Card>
                  <View style={styles.resultTop}>
                    <View
                      style={[
                        styles.verseBadge,
                        {
                          backgroundColor: theme.colors.primarySoft,
                          borderRadius: theme.radii.xs,
                        },
                      ]}
                    >
                      <AppText
                        variant="label"
                        color={theme.colors.onPrimarySoft}
                      >
                        {item.surahId}:{item.ayahNumber}
                      </AppText>
                    </View>
                    <AppText
                      variant="caption"
                      color={theme.colors.textMuted}
                      style={{ marginLeft: theme.spacing.sm, flex: 1 }}
                    >
                      {surah?.nameTamil ?? `அத்தியாயம் ${item.surahId}`}
                    </AppText>
                  </View>

                  <AppText
                    variant="arabicSmall"
                    color={theme.colors.text}
                    numberOfLines={2}
                    style={{ marginTop: theme.spacing.sm }}
                  >
                    {item.arabic}
                  </AppText>
                  <AppText
                    variant="caption"
                    color={theme.colors.textSecondary}
                    numberOfLines={2}
                    style={{ marginTop: theme.spacing.xs }}
                  >
                    {item.tamil}
                  </AppText>

                  <View style={[styles.resultActions, { marginTop: theme.spacing.sm }]}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${item.surahId}:${item.ayahNumber} வசனத்தை ஓதத் திற`}
                      onPress={() => {
                        onSelectAyah(item.surahId, item.ayahNumber);
                        onClose();
                      }}
                      style={[
                        styles.actionBtn,
                        {
                          backgroundColor: theme.colors.primary,
                          borderRadius: theme.radii.pill,
                        },
                      ]}
                    >
                      <AppText variant="label" color={theme.colors.onPrimary}>
                        இங்கே ஓது
                      </AppText>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${item.surahId}:${item.ayahNumber} வசனத்தை வாசிப்பில் திற`}
                      onPress={() => {
                        onOpenInReader(item.surahId, item.ayahNumber);
                        onClose();
                      }}
                      style={[
                        styles.actionBtn,
                        {
                          backgroundColor: theme.colors.surfaceMuted,
                          borderRadius: theme.radii.pill,
                        },
                      ]}
                    >
                      <AppText variant="label" color={theme.colors.text}>
                        வாசிப்பில் திற
                      </AppText>
                    </Pressable>
                  </View>
                </Card>
              );
            }}
          />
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
    height: '86%',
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
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  voiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  micCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  verseBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  resultActions: {
    flexDirection: 'row',
    gap: 8,
  },
  actionBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
