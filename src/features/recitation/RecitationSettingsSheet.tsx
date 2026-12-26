import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';

import { useAppTheme } from '../../app/providers/PreferencesProvider';
import { AppText } from '../../components/ui/AppText';
import { Card } from '../../components/ui/Card';
import { IconButton } from '../../components/ui/IconButton';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { SampleBadge } from '../../components/ui/SampleBadge';
import {
  ARABIC_FONT_SIZE_MAX,
  ARABIC_FONT_SIZE_MIN,
} from '../../services/storage/preferenceSchema';
import type { RecitationMode, RecitationSettings } from './recitationLogic';

interface RecitationSettingsSheetProps {
  visible: boolean;
  settings: RecitationSettings;
  arabicFontSize: number;
  onArabicFontSizeChange: (size: number) => void;
  mode?: RecitationMode;
  devEngineAvailable: boolean;
  modelReady: boolean;
  referenceDownloaded: boolean;
  preparingModel: boolean;
  fetchingReference: boolean;
  isListening: boolean;
  onClose: () => void;
  onChange: (next: RecitationSettings) => void;
  onModeChange?: (mode: RecitationMode) => void;
  onPrepareModel?: () => void;
  onFetchReferencePack?: () => void;
}

export function RecitationSettingsSheet({
  visible,
  settings,
  arabicFontSize,
  onArabicFontSizeChange,
  mode = 'mic',
  devEngineAvailable,
  modelReady,
  referenceDownloaded,
  preparingModel,
  fetchingReference,
  isListening,
  onClose,
  onChange,
  onModeChange,
  onPrepareModel,
  onFetchReferencePack,
}: RecitationSettingsSheetProps) {
  const theme = useAppTheme();

  const update = <K extends keyof RecitationSettings>(
    key: K,
    value: RecitationSettings[K],
  ) => {
    const next: RecitationSettings = { ...settings, [key]: value };
    if (key === 'detectMistakes' && value === false) {
      next.detectTashkeel = false;
    }
    onChange(next);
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
          accessibilityLabel="ஓதல் அமைப்புகளை மூடு"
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
              <AppText variant="heading">ஓதல் அமைப்புகள்</AppText>
              <AppText variant="caption" color={theme.colors.textMuted}>
                இந்த அமர்வுக்கு மட்டும் (தற்காலிகம்)
              </AppText>
            </View>
            <IconButton
              name="close"
              label="மூடு"
              variant="soft"
              onPress={onClose}
            />
          </View>

          <ScrollView
            contentContainerStyle={{
              padding: theme.spacing.lg,
              gap: theme.spacing.md,
              paddingBottom: theme.spacing.xxl,
            }}
            showsVerticalScrollIndicator={false}
          >
            <Card>
              <AppText
                variant="label"
                color={theme.colors.textMuted}
                style={{ marginBottom: theme.spacing.sm }}
              >
                பிழை கண்டறிதல்
              </AppText>

              <ToggleRow
                label="பிழைகளைக் கண்டறி"
                description="தவறான, விடுபட்ட மற்றும் கூடுதல் சொற்களுக்கான பரிசோதனைக் குறிப்புகள்."
                value={settings.detectMistakes}
                onValueChange={(v) => update('detectMistakes', v)}
              />

              <View
                style={[
                  styles.divider,
                  { backgroundColor: theme.colors.divider },
                ]}
              />

              <ToggleRow
                label="தஷ்கீல் (குறியீடுகள்) கண்டறி"
                description="தற்போதைய சாதன மாதிரி தஷ்கீல்-தனிப் பகுப்பாய்வை ஆதரிக்கவில்லை."
                value={settings.detectTashkeel}
                disabled={!settings.detectMistakes}
                badge={<SampleBadge label="ஆதரவில்லை" />}
                onValueChange={(v) => update('detectTashkeel', v)}
              />
            </Card>

            <Card>
              <AppText
                variant="label"
                color={theme.colors.textMuted}
                style={{ marginBottom: theme.spacing.sm }}
              >
                மனப்பாடம் மற்றும் ஓதல்
              </AppText>

              <ToggleRow
                label="வசனங்களை மறைத்துத் தொடங்கு"
                description="மனப்பாடப் பயிற்சிக்கு அரபு சொற்களைக் கோடுகளாக மறைக்கும்."
                value={settings.hideVersesOnStart}
                onValueChange={(v) => update('hideVersesOnStart', v)}
              />

              <View
                style={[
                  styles.divider,
                  { backgroundColor: theme.colors.divider },
                ]}
              />

              <ToggleRow
                label="2 வினாடி மௌனத்தில் நிறுத்து"
                description="உண்மையான மைக் பதிவின் போது 2 வினாடி அமைதிக்குப் பின் பதிவை நிறுத்தும்."
                value={settings.autoStopOnSilence}
                onValueChange={(v) => update('autoStopOnSilence', v)}
              />

              <View
                style={[
                  styles.divider,
                  { backgroundColor: theme.colors.divider },
                ]}
              />

              <ToggleRow
                label="தமிழ் விளக்கம் காட்டு"
                description="முஸ்ஹஃப் பகுதிக்குக் கீழே தமிழ் பொருளைக் காட்டும்."
                value={settings.showTamilTranslation}
                onValueChange={(v) => update('showTamilTranslation', v)}
              />

              <View
                style={[
                  styles.divider,
                  { backgroundColor: theme.colors.divider },
                ]}
              />

              <View style={styles.fontSizeRow}>
                <View style={{ flex: 1, marginRight: theme.spacing.md }}>
                  <AppText variant="bodySmall" color={theme.colors.text}>
                    அரபு எழுத்து அளவு
                  </AppText>
                  <AppText
                    variant="caption"
                    color={theme.colors.textMuted}
                    style={{ marginTop: 2 }}
                  >
                    முஸ்ஹஃப் மற்றும் வாசிப்புப் பக்கத்தில் சேமிக்கப்படும்.
                  </AppText>
                </View>

                <View style={styles.stepper}>
                  <IconButton
                    name="remove"
                    label="அரபு எழுத்து அளவைக் குறை"
                    variant="soft"
                    size={18}
                    disabled={arabicFontSize <= ARABIC_FONT_SIZE_MIN}
                    onPress={() => onArabicFontSizeChange(arabicFontSize - 2)}
                  />
                  <AppText
                    testID="recitation-arabic-font-size"
                    variant="bodySmall"
                    color={theme.colors.text}
                    style={styles.sizeValue}
                  >
                    {arabicFontSize}px
                  </AppText>
                  <IconButton
                    name="add"
                    label="அரபு எழுத்து அளவை அதிகரி"
                    variant="soft"
                    size={18}
                    disabled={arabicFontSize >= ARABIC_FONT_SIZE_MAX}
                    onPress={() => onArabicFontSizeChange(arabicFontSize + 2)}
                  />
                </View>
              </View>
            </Card>

            {devEngineAvailable ? (
              <Card>
                <View style={styles.engineHeader}>
                  <Ionicons
                    name="hardware-chip-outline"
                    size={18}
                    color={theme.colors.primary}
                  />
                  <AppText
                    variant="subheading"
                    style={{ marginLeft: theme.spacing.sm, flex: 1 }}
                  >
                    பரிசோதனை ஒலி இயந்திரம் (R&D)
                  </AppText>
                  <SampleBadge label="DEV" />
                </View>

                <AppText
                  variant="bodySmall"
                  color={theme.colors.textSecondary}
                  style={{ marginTop: theme.spacing.xs }}
                >
                  மாதிரி: {modelReady ? 'தயார்' : 'தயாராகவில்லை'} · குறிப்புத்
                  தொகுப்பு: {referenceDownloaded ? 'உள்ளது' : 'இல்லை'}
                </AppText>

                <View style={{ gap: theme.spacing.sm, marginTop: theme.spacing.md }}>
                  {onPrepareModel ? (
                    <PrimaryButton
                      label={
                        preparingModel
                          ? 'தயாராகிறது…'
                          : modelReady
                            ? 'மாதிரி தயாராக உள்ளது'
                            : 'மாதிரி தயார் செய்'
                      }
                      icon="cube-outline"
                      variant={modelReady ? 'soft' : 'solid'}
                      disabled={preparingModel || isListening}
                      onPress={onPrepareModel}
                    />
                  ) : null}

                  {onFetchReferencePack ? (
                    <PrimaryButton
                      label={
                        fetchingReference
                          ? 'பதிவிறக்குகிறது…'
                          : referenceDownloaded
                            ? 'குறிப்புத் தொகுப்பு உள்ளது'
                            : 'குறிப்புத் தொகுப்பு பதிவிறக்கு'
                      }
                      icon="cloud-download-outline"
                      variant="soft"
                      disabled={fetchingReference || isListening}
                      onPress={onFetchReferencePack}
                    />
                  ) : null}
                </View>

                <AppText
                  variant="caption"
                  color={theme.colors.textMuted}
                  style={{ marginTop: theme.spacing.sm }}
                >
                  குறிப்புத் தொகுப்பு உங்கள் அனுமதியின்றி பதிவிறக்கப்படாது.
                  ஒலிப் பதிவுகள் தொலைபேசியில் மட்டுமே செயலாக்கப்படும்.
                </AppText>

                {onModeChange ? (
                  <>
                    <View
                      style={[
                        styles.divider,
                        { backgroundColor: theme.colors.divider },
                      ]}
                    />
                    <ToggleRow
                      label="UI மாதிரி முன்னோட்டம் (Demo)"
                      description="மைக் இன்றி வடிவமைப்பைச் சோதிக்க மட்டும்; உண்மையான ஒலி அங்கீகாரம் அல்ல."
                      value={mode === 'demo'}
                      disabled={isListening}
                      onValueChange={(enabled) =>
                        onModeChange(enabled ? 'demo' : 'mic')
                      }
                    />
                  </>
                ) : null}
              </Card>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function ToggleRow({
  label,
  description,
  value,
  disabled = false,
  badge,
  onValueChange,
}: {
  label: string;
  description: string;
  value: boolean;
  disabled?: boolean;
  badge?: React.ReactNode;
  onValueChange: (value: boolean) => void;
}) {
  const theme = useAppTheme();

  return (
    <View
      style={[
        styles.toggleRow,
        { opacity: disabled ? 0.5 : 1 },
      ]}
    >
      <View style={{ flex: 1, marginRight: theme.spacing.md }}>
        <View style={styles.toggleTitleRow}>
          <AppText variant="bodySmall" color={theme.colors.text}>
            {label}
          </AppText>
          {badge ? <View style={{ marginLeft: theme.spacing.xs }}>{badge}</View> : null}
        </View>
        <AppText
          variant="caption"
          color={theme.colors.textMuted}
          style={{ marginTop: 2 }}
        >
          {description}
        </AppText>
      </View>
      <Switch
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{
          false: theme.colors.borderStrong,
          true: theme.colors.primary,
        }}
        thumbColor={theme.colors.surface}
      />
    </View>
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
    maxHeight: '86%',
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
  toggleRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
  },
  toggleTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 8,
  },
  fontSizeRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sizeValue: {
    minWidth: 44,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  engineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
