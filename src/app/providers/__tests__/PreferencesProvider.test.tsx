import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';

import {
  getMockPreferenceValues,
  resetExpoSqliteMock,
  setMockPreferenceValues,
} from '../../../../test/mocks/expoSqliteMock';
import type { Bookmark } from '../../../types/content';
import {
  ARABIC_FONT_SIZE_KEY,
  ARABIC_FONT_SIZE_MAX,
  ARABIC_FONT_SIZE_MIN,
  BOOKMARKS_KEY,
  DEFAULT_ARABIC_FONT_SIZE,
  DEFAULT_READING_MODE,
  DEFAULT_TAMIL_FONT_SIZE,
  READING_MODE_KEY,
  RECITER_ID_KEY,
  TAMIL_FONT_SIZE_KEY,
  TAMIL_FONT_SIZE_MAX,
  TAMIL_FONT_SIZE_MIN,
  THEME_PREFERENCE_KEY,
} from '../../../services/storage/preferenceSchema';
import { PreferencesProvider, usePreferences } from '../PreferencesProvider';

const FIRST_BOOKMARK: Bookmark = {
  id: 'bookmark-1-1',
  surahId: 1,
  ayahNumber: 1,
  surahName: 'அல்ஃபாத்திஹா',
  note: '',
  addedLabel: 'இன்று',
  createdAt: 1000,
};

const SECOND_BOOKMARK: Bookmark = {
  id: 'bookmark-2-255',
  surahId: 2,
  ayahNumber: 255,
  surahName: 'அல்பகரா',
  note: 'ஆயத்துல் குர்ஸி',
  addedLabel: 'இன்று',
  createdAt: 2000,
};

function PreferencesProbe() {
  const preferences = usePreferences();

  return (
    <View>
      <Text testID="theme">{preferences.themePreference}</Text>
      <Text testID="resolved-mode">{preferences.resolvedMode}</Text>
      <Text testID="arabic-size">{preferences.arabicFontSize}</Text>
      <Text testID="tamil-size">{preferences.tamilFontSize}</Text>
      <Text testID="reading-mode">{preferences.readingMode}</Text>
      <Text testID="reciter-id">{preferences.reciterId}</Text>
      <Text testID="bookmark-ids">
        {preferences.bookmarks.map((bookmark) => bookmark.id).join(',')}
      </Text>
      <Text testID="bookmark-first-note">
        {preferences.bookmarks[0]?.note ?? ''}
      </Text>
      <Text testID="bookmark-1-1">
        {String(preferences.isBookmarked(1, 1))}
      </Text>
      <Pressable
        testID="set-dark"
        onPress={() => preferences.setThemePreference('dark')}
      />
      <Pressable
        testID="set-light"
        onPress={() => preferences.setThemePreference('light')}
      />
      <Pressable
        testID="set-arabic-high"
        onPress={() => preferences.setArabicFontSize(100)}
      />
      <Pressable
        testID="set-tamil-low"
        onPress={() => preferences.setTamilFontSize(1)}
      />
      <Pressable
        testID="set-reading-tamil"
        onPress={() => preferences.setReadingMode('tamil')}
      />
      <Pressable
        testID="set-reciter-husary"
        onPress={() => preferences.setReciterId('husary')}
      />
      <Pressable
        testID="set-reciter-ghamdi"
        onPress={() => preferences.setReciterId('ghamdi')}
      />
      <Pressable
        testID="toggle-first"
        onPress={() => preferences.toggleBookmark(FIRST_BOOKMARK)}
      />
      <Pressable
        testID="toggle-second"
        onPress={() => preferences.toggleBookmark(SECOND_BOOKMARK)}
      />
      <Pressable
        testID="update-first-note"
        onPress={() =>
          preferences.updateBookmarkNote('bookmark-1-1', 'காலை ஓதல்')
        }
      />
      <Pressable
        testID="remove-second"
        onPress={() => preferences.removeBookmark('bookmark-2-255')}
      />
      <Pressable
        testID="clear-bookmarks"
        onPress={() => preferences.clearBookmarks()}
      />
      <Pressable
        testID="reset"
        onPress={() => preferences.resetPreferences()}
      />
    </View>
  );
}

function renderProvider() {
  return render(
    <PreferencesProvider>
      <PreferencesProbe />
    </PreferencesProvider>,
  );
}

async function press(testID: string): Promise<void> {
  await fireEvent.press(screen.getByTestId(testID));
}

beforeEach(() => {
  resetExpoSqliteMock();
});

describe('PreferencesProvider', () => {
  test('hydrates saved preferences and bookmarks synchronously on first render', async () => {
    setMockPreferenceValues({
      [THEME_PREFERENCE_KEY]: 'dark',
      [ARABIC_FONT_SIZE_KEY]: '38',
      [TAMIL_FONT_SIZE_KEY]: '21',
      [READING_MODE_KEY]: 'arabic',
      [RECITER_ID_KEY]: 'husary',
      [BOOKMARKS_KEY]: JSON.stringify([SECOND_BOOKMARK, FIRST_BOOKMARK]),
    });

    await renderProvider();

    expect(screen.getByTestId('theme')).toHaveTextContent('dark');
    expect(screen.getByTestId('resolved-mode')).toHaveTextContent('dark');
    expect(screen.getByTestId('arabic-size')).toHaveTextContent('38');
    expect(screen.getByTestId('tamil-size')).toHaveTextContent('21');
    expect(screen.getByTestId('reading-mode')).toHaveTextContent('arabic');
    expect(screen.getByTestId('reciter-id')).toHaveTextContent('husary');
    expect(screen.getByTestId('bookmark-ids')).toHaveTextContent(
      'bookmark-2-255,bookmark-1-1',
    );
  });

  test('repairs corrupt or unavailable saved values with safe defaults', async () => {
    setMockPreferenceValues({
      [THEME_PREFERENCE_KEY]: 'invalid',
      [ARABIC_FONT_SIZE_KEY]: 'nope',
      [TAMIL_FONT_SIZE_KEY]: '42',
      [READING_MODE_KEY]: 'invalid',
      [RECITER_ID_KEY]: 'ghamdi',
      [BOOKMARKS_KEY]: '{corrupt',
    });

    await renderProvider();

    expect(screen.getByTestId('theme')).toHaveTextContent('system');
    expect(screen.getByTestId('arabic-size')).toHaveTextContent(
      String(DEFAULT_ARABIC_FONT_SIZE),
    );
    expect(screen.getByTestId('tamil-size')).toHaveTextContent(
      String(TAMIL_FONT_SIZE_MAX),
    );
    expect(screen.getByTestId('reading-mode')).toHaveTextContent(
      DEFAULT_READING_MODE,
    );
    expect(screen.getByTestId('reciter-id')).toHaveTextContent('alafasy');
    expect(screen.getByTestId('bookmark-ids')).toHaveTextContent('');
  });

  test('clamps font sizes and persists theme, reading mode, and reciter changes', async () => {
    await renderProvider();

    await press('set-arabic-high');
    await press('set-tamil-low');
    await press('set-light');
    await press('set-reading-tamil');
    await press('set-reciter-husary');

    expect(screen.getByTestId('arabic-size')).toHaveTextContent(
      String(ARABIC_FONT_SIZE_MAX),
    );
    expect(screen.getByTestId('tamil-size')).toHaveTextContent(
      String(TAMIL_FONT_SIZE_MIN),
    );
    expect(screen.getByTestId('theme')).toHaveTextContent('light');
    expect(screen.getByTestId('resolved-mode')).toHaveTextContent('light');
    expect(screen.getByTestId('reading-mode')).toHaveTextContent('tamil');
    expect(screen.getByTestId('reciter-id')).toHaveTextContent('husary');

    const stored = getMockPreferenceValues();
    expect(stored.get(ARABIC_FONT_SIZE_KEY)).toBe(
      String(ARABIC_FONT_SIZE_MAX),
    );
    expect(stored.get(TAMIL_FONT_SIZE_KEY)).toBe(String(TAMIL_FONT_SIZE_MIN));
    expect(stored.get(THEME_PREFERENCE_KEY)).toBe('light');
    expect(stored.get(READING_MODE_KEY)).toBe('tamil');
    expect(stored.get(RECITER_ID_KEY)).toBe('husary');

    await press('set-reciter-ghamdi');
    expect(screen.getByTestId('reciter-id')).toHaveTextContent('alafasy');
    expect(getMockPreferenceValues().get(RECITER_ID_KEY)).toBe('alafasy');
  });

  test('persists toggling, note edits, removal, clear-all, and resets cleanly', async () => {
    await renderProvider();

    expect(screen.getByTestId('bookmark-1-1')).toHaveTextContent('false');
    await press('toggle-first');
    expect(screen.getByTestId('bookmark-1-1')).toHaveTextContent('true');
    expect(screen.getByTestId('bookmark-ids')).toHaveTextContent('bookmark-1-1');

    await press('update-first-note');
    expect(screen.getByTestId('bookmark-first-note')).toHaveTextContent(
      'காலை ஓதல்',
    );
    expect(getMockPreferenceValues().get(BOOKMARKS_KEY)).toContain(
      'காலை ஓதல்',
    );

    await press('toggle-second');
    expect(screen.getByTestId('bookmark-ids')).toHaveTextContent(
      'bookmark-2-255,bookmark-1-1',
    );

    await press('remove-second');
    expect(screen.getByTestId('bookmark-ids')).toHaveTextContent('bookmark-1-1');

    await press('toggle-first');
    expect(screen.getByTestId('bookmark-1-1')).toHaveTextContent('false');
    expect(screen.getByTestId('bookmark-ids')).toHaveTextContent('');

    await press('toggle-first');
    await press('clear-bookmarks');
    expect(screen.getByTestId('bookmark-ids')).toHaveTextContent('');
    expect(getMockPreferenceValues().get(BOOKMARKS_KEY)).toBe('[]');

    await press('toggle-first');
    await press('set-dark');
    await press('set-arabic-high');
    await press('set-reading-tamil');
    await press('set-reciter-husary');
    await press('reset');

    expect(screen.getByTestId('theme')).toHaveTextContent('system');
    expect(screen.getByTestId('arabic-size')).toHaveTextContent(
      String(DEFAULT_ARABIC_FONT_SIZE),
    );
    expect(screen.getByTestId('tamil-size')).toHaveTextContent(
      String(DEFAULT_TAMIL_FONT_SIZE),
    );
    expect(screen.getByTestId('reading-mode')).toHaveTextContent(
      DEFAULT_READING_MODE,
    );
    expect(screen.getByTestId('reciter-id')).toHaveTextContent('alafasy');
    expect(screen.getByTestId('bookmark-ids')).toHaveTextContent('');
    expect(getMockPreferenceValues().size).toBe(0);
    expect(ARABIC_FONT_SIZE_MIN).toBe(22);
  });
});
