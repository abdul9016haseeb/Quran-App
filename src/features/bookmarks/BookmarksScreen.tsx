import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { useAppTheme, usePreferences } from '../../app/providers/PreferencesProvider';
import { AppText } from '../../components/ui/AppText';
import { EmptyState } from '../../components/ui/EmptyState';
import { IconButton } from '../../components/ui/IconButton';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { Screen } from '../../components/ui/Screen';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import {
  BOOKMARK_NOTE_MAX_LENGTH,
  formatBookmarkDateTamil,
} from '../../services/storage/preferenceSchema';
import type { Bookmark } from '../../types/content';
import type { RootStackParamList } from '../../navigation/types';

export function BookmarksScreen() {
  const theme = useAppTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { bookmarks, removeBookmark, updateBookmarkNote, clearBookmarks } =
    usePreferences();
  const [editingBookmark, setEditingBookmark] = useState<Bookmark | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const openNoteEditor = useCallback((bookmark: Bookmark) => {
    setEditingBookmark(bookmark);
    setNoteDraft(bookmark.note);
  }, []);

  const closeNoteEditor = useCallback(() => {
    setEditingBookmark(null);
    setNoteDraft('');
  }, []);

  const handleSaveNote = useCallback(() => {
    if (!editingBookmark) return;
    updateBookmarkNote(editingBookmark.id, noteDraft);
    closeNoteEditor();
  }, [closeNoteEditor, editingBookmark, noteDraft, updateBookmarkNote]);

  const handleClearNote = useCallback(() => {
    if (!editingBookmark) return;
    updateBookmarkNote(editingBookmark.id, '');
    closeNoteEditor();
  }, [closeNoteEditor, editingBookmark, updateBookmarkNote]);

  const confirmDelete = useCallback(
    (bookmark: Bookmark) => {
      Alert.alert(
        'குறிப்பை நீக்கவா?',
        `${bookmark.surahName} : வசனம் ${bookmark.ayahNumber} குறிப்பு நீக்கப்படும்.`,
        [
          { text: 'ரத்து', style: 'cancel' },
          {
            text: 'நீக்கு',
            style: 'destructive',
            onPress: () => removeBookmark(bookmark.id),
          },
        ],
      );
    },
    [removeBookmark],
  );

  const confirmClearAll = useCallback(() => {
    Alert.alert(
      'அனைத்து குறிப்புகளையும் நீக்கவா?',
      `${bookmarks.length} சேமிக்கப்பட்ட குறிப்புகளும் நிரந்தரமாக நீக்கப்படும்.`,
      [
        { text: 'ரத்து', style: 'cancel' },
        {
          text: 'அனைத்தையும் நீக்கு',
          style: 'destructive',
          onPress: clearBookmarks,
        },
      ],
    );
  }, [bookmarks.length, clearBookmarks]);

  const handleOpenBookmark = useCallback(
    (bookmark: Bookmark) => {
      navigation.navigate('SurahReader', {
        surahId: bookmark.surahId,
        ayahNumber: bookmark.ayahNumber,
      });
    },
    [navigation],
  );

  const handleOpenQuran = useCallback(() => {
    navigation.navigate('MainTabs', { screen: 'Quran' });
  }, [navigation]);

  const keyExtractor = useCallback((item: Bookmark) => item.id, []);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<Bookmark>) => (
      <BookmarkRow
        bookmark={item}
        onOpen={handleOpenBookmark}
        onEditNote={openNoteEditor}
        onDelete={confirmDelete}
      />
    ),
    [confirmDelete, handleOpenBookmark, openNoteEditor],
  );

  const contentContainerStyle = useMemo(
    () => ({
      padding: theme.spacing.lg,
      paddingBottom: theme.spacing.xxxl,
      flexGrow: 1,
    }),
    [theme.spacing.lg, theme.spacing.xxxl],
  );

  const emptyComponent = useMemo(
    () => (
      <EmptyState
        icon="bookmark-outline"
        title="குறிப்புகள் எதுவும் இல்லை"
        description="வசனங்களைச் சேமிக்க வாசிப்புத் திரையில் உள்ள குறிப்பு குறியீட்டை அழுத்தவும்."
        actionLabel="குர்ஆனைத் திற"
        onAction={handleOpenQuran}
      />
    ),
    [handleOpenQuran],
  );

  return (
    <Screen>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />

      <ScreenHeader
        title="குறிப்புகள்"
        subtitle={`${bookmarks.length} சேமிக்கப்பட்ட இடங்கள்`}
        right={
          bookmarks.length > 0 ? (
            <IconButton
              name="trash-outline"
              label="அனைத்து குறிப்புகளையும் நீக்கு"
              onPress={confirmClearAll}
            />
          ) : undefined
        }
      />

      <FlatList<Bookmark>
        data={bookmarks}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        ListEmptyComponent={emptyComponent}
        contentContainerStyle={contentContainerStyle}
        showsVerticalScrollIndicator={false}
      />

      <Modal
        visible={editingBookmark != null}
        transparent
        animationType="fade"
        onRequestClose={closeNoteEditor}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.modalBackdrop, { backgroundColor: theme.colors.overlay }]}
        >
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.xl,
                padding: theme.spacing.lg,
              },
            ]}
          >
            <View style={styles.rowBetween}>
              <AppText variant="subheading" style={{ fontSize: 16 }}>
                குறிப்பு உரை
              </AppText>
              <IconButton
                name="close"
                label="மூடு"
                onPress={closeNoteEditor}
                size={20}
              />
            </View>
            {editingBookmark ? (
              <AppText
                variant="caption"
                color={theme.colors.primary}
                style={{ marginTop: 2, marginBottom: theme.spacing.md }}
              >
                {editingBookmark.surahName} · வசனம் {editingBookmark.ayahNumber}
              </AppText>
            ) : null}

            <TextInput
              value={noteDraft}
              onChangeText={setNoteDraft}
              placeholder="உங்கள் சிறு குறிப்பை எழுதவும்…"
              placeholderTextColor={theme.colors.textMuted}
              multiline
              maxLength={BOOKMARK_NOTE_MAX_LENGTH}
              accessibilityLabel="குறிப்பு உரை உள்ளீடு"
              style={[
                styles.noteInput,
                {
                  color: theme.colors.text,
                  backgroundColor: theme.colors.surfaceMuted,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                  fontFamily: theme.fonts.tamilRegular,
                },
              ]}
            />
            <AppText
              variant="caption"
              color={theme.colors.textMuted}
              align="right"
              style={{ marginTop: 4, fontSize: 10 }}
            >
              {noteDraft.length}/{BOOKMARK_NOTE_MAX_LENGTH}
            </AppText>

            <View
              style={[
                styles.modalActions,
                { marginTop: theme.spacing.md, gap: theme.spacing.sm },
              ]}
            >
              {editingBookmark?.note ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="குறிப்பு உரையை நீக்கு"
                  onPress={handleClearNote}
                  style={({ pressed }) => [
                    styles.clearNoteBtn,
                    {
                      borderColor: theme.colors.dangerSoft,
                      borderRadius: theme.radii.md,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}
                >
                  <AppText
                    variant="label"
                    color={theme.colors.danger}
                    style={{ fontSize: 12 }}
                  >
                    நீக்கு
                  </AppText>
                </Pressable>
              ) : null}
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  label="சேமி"
                  icon="checkmark-outline"
                  onPress={handleSaveNote}
                />
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const BookmarkRow = React.memo(function BookmarkRow({
  bookmark,
  onOpen,
  onEditNote,
  onDelete,
}: {
  bookmark: Bookmark;
  onOpen: (bookmark: Bookmark) => void;
  onEditNote: (bookmark: Bookmark) => void;
  onDelete: (bookmark: Bookmark) => void;
}) {
  const theme = useAppTheme();
  const dateLabel = formatBookmarkDateTamil(bookmark);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${bookmark.surahName}, வசனம் ${bookmark.ayahNumber}`}
      onPress={() => onOpen(bookmark)}
      style={({ pressed }) => [
        {
          backgroundColor: theme.colors.surface,
          borderWidth: 1,
          borderColor: theme.colors.border,
          borderRadius: theme.radii.lg,
          padding: theme.spacing.lg,
          marginBottom: theme.spacing.md,
          opacity: pressed ? 0.82 : 1,
        },
        theme.mode === 'light' ? theme.shadows.card : null,
      ]}
    >
      <View style={styles.row}>
        <View
          style={{
            minWidth: 46,
            height: 42,
            paddingHorizontal: 8,
            borderRadius: theme.radii.sm,
            backgroundColor: theme.colors.goldSoft,
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: theme.spacing.md,
          }}
        >
          <AppText
            variant="label"
            color={theme.colors.goldText}
            style={{ fontSize: 11, fontVariant: ['tabular-nums'] }}
          >
            {bookmark.surahId}:{bookmark.ayahNumber}
          </AppText>
        </View>

        <View style={{ flex: 1 }}>
          <AppText variant="subheading" style={{ fontSize: 15 }}>
            {bookmark.surahName}
          </AppText>
          <AppText variant="caption" style={{ fontSize: 11, marginTop: 1 }}>
            வசனம் {bookmark.ayahNumber} · {dateLabel}
          </AppText>
          {bookmark.note ? (
            <AppText
              variant="bodySmall"
              color={theme.colors.textSecondary}
              numberOfLines={2}
              style={{ fontSize: 12, marginTop: 4, lineHeight: 18 }}
            >
              {bookmark.note}
            </AppText>
          ) : null}
        </View>

        <View style={styles.actions}>
          <IconButton
            name="create-outline"
            label="குறிப்பு உரையைத் திருத்து"
            onPress={() => onEditNote(bookmark)}
            size={17}
          />
          <IconButton
            name="trash-outline"
            label="குறிப்பை நீக்கு"
            onPress={() => onDelete(bookmark)}
            size={17}
          />
        </View>
      </View>

      <View
        style={{
          marginTop: theme.spacing.md,
          paddingTop: theme.spacing.sm,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.colors.divider,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <Ionicons
          name="book-outline"
          size={14}
          color={theme.colors.primary}
        />
        <AppText
          variant="caption"
          color={theme.colors.primary}
          style={{ fontSize: 10, marginLeft: 5 }}
        >
          வாசிப்பைத் தொடர
        </AppText>
        <View style={{ flex: 1 }} />
        <Ionicons
          name="arrow-forward"
          size={14}
          color={theme.colors.textMuted}
        />
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderWidth: 1,
  },
  noteInput: {
    minHeight: 92,
    borderWidth: 1,
    padding: 12,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  modalActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  clearNoteBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
