import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '../../app/providers/PreferencesProvider';
import { AppText } from '../../components/ui/AppText';
import { Card } from '../../components/ui/Card';
import { IconButton } from '../../components/ui/IconButton';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SampleBadge } from '../../components/ui/SampleBadge';
import {
  SegmentedControl,
  type SegmentOption,
} from '../../components/ui/SegmentedControl';
import {
  formatSessionRangeLabel,
  getMistakeCategoryLabel,
  type RecitationMistakeItem,
  type RecitationSessionRecord,
} from './recitationLogic';

type SheetTab = 'current' | 'history' | 'analysis';

const BASE_TABS: readonly SegmentOption<SheetTab>[] = [
  { value: 'current', label: 'பிழைகள்' },
  { value: 'history', label: 'கடந்தவை' },
];

const ALL_TABS: readonly SegmentOption<SheetTab>[] = [
  { value: 'current', label: 'பிழைகள்' },
  { value: 'history', label: 'கடந்தவை' },
  { value: 'analysis', label: 'ஆய்வு' },
];

interface MistakesSheetProps {
  visible: boolean;
  currentMistakes: readonly RecitationMistakeItem[];
  history: readonly RecitationSessionRecord[];
  devExportAvailable: boolean;
  savingCopy: boolean;
  lastSavedPath?: string | null;
  analyzing?: boolean;
  canAnalyze?: boolean;
  referenceDownloaded?: boolean;
  lastCapturedText?: string;
  matchedUnits?: number;
  totalRefUnits?: number;
  extraUnitsAfterAyah?: number;
  analysisSummary?: string | null;
  analysisExactMatch?: boolean;
  analysisRecordMeta?: string | null;
  sessionLogSavedText?: string | null;
  lastCompletedTakeId?: number | null;
  onClose: () => void;
  onJumpToAyah: (surahId: number, ayahNumber: number) => void;
  onRetryAyah: (surahId: number, ayahNumber: number) => void;
  onToggleHideMistake: (mistakeId: string) => void;
  onFindSimilarVerses: (surahId: number, ayahNumber: number) => void;
  onAnalyze?: () => void;
  onSaveCopy?: () => void;
}

export function MistakesSheet({
  visible,
  currentMistakes,
  history,
  devExportAvailable,
  savingCopy,
  lastSavedPath,
  analyzing = false,
  canAnalyze = false,
  referenceDownloaded = false,
  lastCapturedText = '',
  matchedUnits = 0,
  totalRefUnits = 0,
  extraUnitsAfterAyah = 0,
  analysisSummary = null,
  analysisExactMatch = false,
  analysisRecordMeta = null,
  sessionLogSavedText = null,
  lastCompletedTakeId = null,
  onClose,
  onJumpToAyah,
  onRetryAyah,
  onToggleHideMistake,
  onFindSimilarVerses,
  onAnalyze,
  onSaveCopy,
}: MistakesSheetProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<SheetTab>('current');
  const [collapsedSessions, setCollapsedSessions] = useState<
    Readonly<Record<string, boolean>>
  >({});

  if (!visible) return null;

  const activeView: SheetTab =
    !devExportAvailable && view === 'analysis' ? 'current' : view;
  const tabs = devExportAvailable ? ALL_TABS : BASE_TABS;

  const toggleSession = (id: string) => {
    setCollapsedSessions((prev) => ({ ...prev, [id]: !prev[id] }));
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
          accessibilityLabel="பிழை பட்டியலை மூடு"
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
              <AppText variant="heading">
                {activeView === 'current'
                  ? 'பிழைகள்'
                  : activeView === 'history'
                    ? 'கடந்த பிழைகள்'
                    : 'ஆய்வு & ஏற்றுமதி'}
              </AppText>
              <AppText variant="caption" color={theme.colors.textMuted}>
                {activeView === 'current'
                  ? `${currentMistakes.length} ${currentMistakes.length === 1 ? 'குறிப்பு' : 'குறிப்புகள்'}`
                  : activeView === 'history'
                    ? `${history.length} ${history.length === 1 ? 'அமர்வு' : 'அமர்வுகள்'} (நினைவகத்தில் மட்டும்)`
                    : lastCompletedTakeId != null
                      ? `பதிவு takeId=${lastCompletedTakeId}`
                      : 'R&D ஒலிப் பகுப்பாய்வு'}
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
              paddingTop: theme.spacing.sm,
              paddingBottom: theme.spacing.xs,
            }}
          >
            <SegmentedControl
              options={tabs}
              value={activeView}
              onChange={setView}
            />
          </View>

          <ScrollView
            contentContainerStyle={{
              padding: theme.spacing.lg,
              paddingBottom: Math.max(insets.bottom, theme.spacing.xxl),
              gap: theme.spacing.md,
            }}
            showsVerticalScrollIndicator={false}
          >
            {activeView === 'analysis' ? (
              <>
                <Card>
                  <View style={styles.cardTop}>
                    <AppText
                      variant="label"
                      color={theme.colors.textMuted}
                      style={{ flex: 1 }}
                    >
                      நேரடி ஒலி அலகுகள் (R&D)
                    </AppText>
                    {totalRefUnits > 0 ? (
                      <AppText variant="label" color={theme.colors.primary}>
                        {matchedUnits}/{totalRefUnits} அலகுகள்
                        {extraUnitsAfterAyah > 0
                          ? ` (+${extraUnitsAfterAyah})`
                          : ''}
                      </AppText>
                    ) : null}
                  </View>

                  {totalRefUnits > 0 ? (
                    <View style={{ marginTop: theme.spacing.xs }}>
                      <ProgressBar
                        value={matchedUnits / totalRefUnits}
                        height={4}
                        color={theme.colors.primary}
                      />
                    </View>
                  ) : null}

                  <AppText
                    variant="arabicSmall"
                    color={theme.colors.text}
                    style={{ marginTop: theme.spacing.sm }}
                  >
                    {lastCapturedText.length > 0
                      ? lastCapturedText
                      : 'இன்னும் ஒலிப் பதிவு எதுவும் இல்லை'}
                  </AppText>
                </Card>

                <View style={styles.analysisActions}>
                  {onAnalyze ? (
                    <PrimaryButton
                      label={analyzing ? 'பகுப்பாய்வு…' : 'பகுப்பாய்வு செய்'}
                      icon="analytics-outline"
                      disabled={!canAnalyze}
                      onPress={onAnalyze}
                      style={{ flex: 1 }}
                    />
                  ) : null}
                  {onSaveCopy ? (
                    <PrimaryButton
                      label={savingCopy ? 'சேமிக்கிறது…' : 'Save Copy'}
                      icon="download-outline"
                      variant="soft"
                      disabled={savingCopy}
                      onPress={onSaveCopy}
                      style={{ flex: 1 }}
                    />
                  ) : null}
                </View>

                {analysisSummary ? (
                  <Card>
                    <AppText
                      variant="label"
                      color={
                        analysisExactMatch
                          ? theme.colors.success
                          : theme.colors.text
                      }
                    >
                      {analysisSummary}
                    </AppText>
                    {analysisRecordMeta ? (
                      <AppText
                        variant="caption"
                        color={theme.colors.textMuted}
                        style={{ marginTop: theme.spacing.xxs }}
                      >
                        {analysisRecordMeta}
                      </AppText>
                    ) : null}
                  </Card>
                ) : !referenceDownloaded ? (
                  <AppText variant="label" color={theme.colors.warning}>
                    பகுப்பாய்வுக்கு அமைப்புகளில் குறிப்புத் தொகுப்பைப் பதிவிறக்கவும்.
                  </AppText>
                ) : null}

                {sessionLogSavedText ? (
                  <AppText variant="caption" color={theme.colors.success}>
                    {sessionLogSavedText}
                  </AppText>
                ) : null}

                {lastSavedPath ? (
                  <AppText variant="caption" color={theme.colors.success}>
                    சேமிக்கப்பட்டது: {lastSavedPath}
                  </AppText>
                ) : null}
              </>
            ) : activeView === 'current' ? (
              currentMistakes.length === 0 ? (
                <Card>
                  <AppText variant="subheading">பிழை எதுவும் பதிவாகவில்லை</AppText>
                  <AppText
                    variant="bodySmall"
                    color={theme.colors.textSecondary}
                    style={{ marginTop: theme.spacing.xs }}
                  >
                    இது உண்மையான ஓதல் சான்று அல்ல; பரிசோதனை பகுப்பாய்வு
                    முடிவு அல்லது மாதிரி முன்னோட்டம் மட்டுமே இங்கே காட்டப்படும்.
                  </AppText>
                </Card>
              ) : (
                currentMistakes.map((item) => (
                  <MistakeCard
                    key={item.id}
                    item={item}
                    onJump={() => {
                      onJumpToAyah(item.surahId, item.ayahNumber);
                      onClose();
                    }}
                    onRetry={() => {
                      onRetryAyah(item.surahId, item.ayahNumber);
                      onClose();
                    }}
                    onToggleHide={() => onToggleHideMistake(item.id)}
                    onFindSimilar={() => {
                      onFindSimilarVerses(item.surahId, item.ayahNumber);
                      onClose();
                    }}
                  />
                ))
              )
            ) : history.length === 0 ? (
              <Card>
                <AppText variant="subheading">கடந்த அமர்வுகள் இல்லை</AppText>
                <AppText
                  variant="bodySmall"
                  color={theme.colors.textSecondary}
                  style={{ marginTop: theme.spacing.xs }}
                >
                  முடிவடைந்த அமர்வுகள் இந்த பயன்பாட்டு அமர்வில் மட்டும்
                  காட்டப்படும். நிரந்தர சேமிப்பகம் இல்லை.
                </AppText>
              </Card>
            ) : (
              history.map((session) => {
                const collapsed = Boolean(collapsedSessions[session.id]);
                return (
                  <View key={session.id} style={{ gap: theme.spacing.sm }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${session.surahNameTamil} அமர்வு சுருக்கத்தை ${collapsed ? 'விரிவாக்கு' : 'மடி'}`}
                      onPress={() => toggleSession(session.id)}
                      style={[
                        styles.sessionHeader,
                        {
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.colors.border,
                          borderRadius: theme.radii.lg,
                          padding: theme.spacing.md,
                        },
                      ]}
                    >
                      <Ionicons
                        name="return-down-back-outline"
                        size={18}
                        color={theme.colors.textSecondary}
                      />
                      <View style={{ flex: 1, marginHorizontal: theme.spacing.sm }}>
                        <AppText variant="bodySmall" color={theme.colors.text}>
                          {formatSessionRangeLabel(
                            session.surahNameTamil,
                            session.startAyah,
                            session.endAyah,
                          )}
                        </AppText>
                        <AppText variant="caption" color={theme.colors.textMuted}>
                          {session.startedAtLabel}
                          {session.recordId
                            ? ` · recordId=${session.recordId.slice(0, 12)}`
                            : ''}
                          {session.takeKey
                            ? ` · takeKey=${session.takeKey}`
                            : ''}
                        </AppText>
                      </View>
                      <SampleBadge
                        label={
                          session.source === 'demo' ? 'மாதிரி' : 'R&D'
                        }
                      />
                      <Ionicons
                        name={collapsed ? 'chevron-down' : 'chevron-up'}
                        size={18}
                        color={theme.colors.textMuted}
                        style={{ marginLeft: theme.spacing.xs }}
                      />
                    </Pressable>

                    {!collapsed ? (
                      session.mistakes.length === 0 ? (
                        <Card>
                          <AppText
                            variant="bodySmall"
                            color={theme.colors.textSecondary}
                          >
                            {session.source === 'decoder' &&
                            session.exactMatch === true
                              ? 'டிகோடர் ஒப்பீடு: ஒலி அலகு வேறுபாடு இல்லை (இது தஜ்வீத் மதிப்பீடு அல்ல).'
                              : 'இந்த அமர்வில் பிழைக் குறிப்புகள் இல்லை.'}
                          </AppText>
                        </Card>
                      ) : (
                        session.mistakes.map((item) => (
                          <MistakeCard
                            key={item.id}
                            item={item}
                            onJump={() => {
                              onJumpToAyah(item.surahId, item.ayahNumber);
                              onClose();
                            }}
                            onRetry={() => {
                              onRetryAyah(item.surahId, item.ayahNumber);
                              onClose();
                            }}
                            onToggleHide={() => onToggleHideMistake(item.id)}
                            onFindSimilar={() => {
                              onFindSimilarVerses(item.surahId, item.ayahNumber);
                              onClose();
                            }}
                          />
                        ))
                      )
                    ) : null}
                  </View>
                );
              })
            )}

            <View style={styles.infoNote}>
              <Ionicons
                name="information-circle-outline"
                size={16}
                color={theme.colors.primary}
              />
              <AppText
                variant="caption"
                color={theme.colors.textSecondary}
                style={{ flex: 1, marginLeft: theme.spacing.xs }}
              >
                பிழை கண்டறிதல் பற்றி: இது பரிசோதனை ஒலிப் பகுப்பாய்வு / மாதிரி
                முன்னோட்டம் மட்டுமே. குர்ஆன் உச்சரிப்பு அல்லது தஜ்வீத்
                சரித்தன்மைக்கு அதிகாரப்பூர்வ தீர்ப்பு அல்ல.
              </AppText>
            </View>

            {activeView !== 'analysis' && lastSavedPath ? (
              <AppText variant="caption" color={theme.colors.success}>
                சேமிக்கப்பட்டது: {lastSavedPath}
              </AppText>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function MistakeCard({
  item,
  onJump,
  onRetry,
  onToggleHide,
  onFindSimilar,
}: {
  item: RecitationMistakeItem;
  onJump: () => void;
  onRetry: () => void;
  onToggleHide: () => void;
  onFindSimilar: () => void;
}) {
  const theme = useAppTheme();

  return (
    <Card
      style={{
        borderColor: item.hidden ? theme.colors.border : theme.colors.dangerSoft,
        opacity: item.hidden ? 0.55 : 1,
      }}
    >
      <View style={styles.cardTop}>
        <View
          style={[
            styles.verseChip,
            {
              borderColor: theme.colors.borderStrong,
              borderRadius: theme.radii.xs,
            },
          ]}
        >
          <AppText variant="label" color={theme.colors.text}>
            {item.surahId}:{item.ayahNumber}
          </AppText>
        </View>
        <AppText
          variant="bodySmall"
          color={theme.colors.text}
          style={{ marginLeft: theme.spacing.sm, flex: 1 }}
        >
          {getMistakeCategoryLabel(item.category)}
        </AppText>
        <SampleBadge label={item.source === 'demo' ? 'மாதிரி' : 'R&D'} />
      </View>

      <View style={[styles.miniActions, { marginTop: theme.spacing.sm }]}>
        <MiniAction
          icon="return-down-back-outline"
          label="வசனத்திற்குச் செல்"
          onPress={onJump}
        />
        <MiniAction
          icon="refresh-outline"
          label="மீண்டும் முயற்சி"
          onPress={onRetry}
        />
        <MiniAction
          icon={item.hidden ? 'eye-outline' : 'eye-off-outline'}
          label={item.hidden ? 'மீண்டும் காட்டு' : 'மறை'}
          onPress={onToggleHide}
        />
      </View>

      {item.expectedText ? (
        <View
          style={[
            styles.diffBox,
            {
              borderColor: theme.colors.divider,
              borderRadius: theme.radii.md,
              marginTop: theme.spacing.sm,
            },
          ]}
        >
          <View
            style={[
              styles.diffRow,
              {
                borderBottomColor: theme.colors.divider,
                borderBottomWidth: StyleSheet.hairlineWidth,
              },
            ]}
          >
            <AppText
              variant="label"
              color={theme.colors.textMuted}
            >
              எதிர்பார்த்தது
            </AppText>
            <AppText
              variant="arabicSmall"
              color={theme.colors.primary}
              style={{ width: '100%' }}
            >
              {item.expectedText}
            </AppText>
          </View>

          {item.recitedText ? (
            <View style={styles.diffRow}>
              <AppText
                variant="label"
                color={theme.colors.textMuted}
              >
                மாதிரி ஓதியது
              </AppText>
              <AppText
                variant="arabicSmall"
                color={theme.colors.danger}
                style={{ width: '100%' }}
              >
                {item.recitedText}
              </AppText>
            </View>
          ) : item.diagnosticDetail ? (
            <View style={styles.diffRow}>
              <AppText
                variant="label"
                color={theme.colors.textMuted}
              >
                கண்டறிந்தது
              </AppText>
              <AppText
                variant="caption"
                color={theme.colors.danger}
                style={{ width: '100%' }}
              >
                {item.diagnosticDetail}
              </AppText>
            </View>
          ) : null}
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="இணை வசனங்களைத் தேடு"
        onPress={onFindSimilar}
        style={[
          styles.similarBtn,
          {
            backgroundColor: theme.colors.text,
            borderRadius: theme.radii.pill,
            marginTop: theme.spacing.md,
          },
        ]}
      >
        <AppText variant="label" color={theme.colors.surface}>
          இணை வசனங்களைப் பார்
        </AppText>
      </Pressable>
    </Card>
  );
}

function MiniAction({
  icon,
  label,
  onPress,
}: {
  icon:
    | 'return-down-back-outline'
    | 'refresh-outline'
    | 'eye-outline'
    | 'eye-off-outline';
  label: string;
  onPress: () => void;
}) {
  const theme = useAppTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[
        styles.miniActionBtn,
        {
          backgroundColor: theme.colors.surfaceMuted,
          borderRadius: theme.radii.pill,
        },
      ]}
    >
      <Ionicons name={icon} size={17} color={theme.colors.text} />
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
    maxHeight: '88%',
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
  sessionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  verseChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
  },
  miniActions: {
    flexDirection: 'row',
    gap: 8,
  },
  miniActionBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  diffBox: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  diffRow: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  similarBtn: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  analysisActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
