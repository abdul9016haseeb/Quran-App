import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useColorScheme } from 'react-native';

import { DEFAULT_RECITER_ID, MOCK_RECITERS } from '../../data/mock/reciters';
import {
  ARABIC_FONT_SIZE_MAX,
  ARABIC_FONT_SIZE_MIN,
  DEFAULT_ARABIC_FONT_SIZE,
  DEFAULT_READING_MODE,
  DEFAULT_STORED_PRAYER_SETTINGS,
  DEFAULT_STORED_RECITATION_SETTINGS,
  DEFAULT_TAMIL_FONT_SIZE,
  MAX_BOOKMARKS,
  TAMIL_FONT_SIZE_MAX,
  TAMIL_FONT_SIZE_MIN,
  clampBookmarkNote,
  clampFontSize,
  clampPrayerOffset,
  resolveReciterId,
  type StoredPrayerSettings,
  type StoredRecitationSettings,
  type ThemePreference,
} from '../../services/storage/preferenceSchema';
import {
  clearStoredPreferences,
  loadStoredPreferences,
  saveStoredArabicFontSize,
  saveStoredBookmarks,
  saveStoredPrayerSettings,
  saveStoredReadingMode,
  saveStoredRecitationSettings,
  saveStoredReciterId,
  saveStoredTamilFontSize,
  saveStoredThemePreference,
} from '../../services/storage/preferencesStorage';
import type { Bookmark, ReadingMode } from '../../types/content';
import {
  createTheme,
  type AppTheme,
  type ResolvedThemeMode,
} from '../../theme/tokens';

export type { ThemePreference };

interface Preferences {
  themePreference: ThemePreference;
  resolvedMode: ResolvedThemeMode;
  theme: AppTheme;
  arabicFontSize: number;
  tamilFontSize: number;
  readingMode: ReadingMode;
  reciterId: string;
  recitationSettings: StoredRecitationSettings;
  prayerSettings: StoredPrayerSettings;
  bookmarks: Bookmark[];
  setThemePreference: (value: ThemePreference) => void;
  setArabicFontSize: (value: number) => void;
  setTamilFontSize: (value: number) => void;
  setReadingMode: (value: ReadingMode) => void;
  setReciterId: (value: string) => void;
  setRecitationSettings: (value: StoredRecitationSettings) => void;
  setPrayerSettings: (value: StoredPrayerSettings) => void;
  isBookmarked: (surahId: number, ayahNumber: number) => boolean;
  toggleBookmark: (bookmark: Bookmark) => void;
  updateBookmarkNote: (id: string, note: string) => void;
  removeBookmark: (id: string) => void;
  clearBookmarks: () => void;
  resetPreferences: () => void;
}

const PreferencesContext = createContext<Preferences | null>(null);

export function PreferencesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const systemScheme = useColorScheme();
  // Hydrate every persisted preference in one synchronous read before the
  // first render, so saved values are used immediately and defaults are never
  // rendered and then replaced.
  const [storedPreferences] = useState(() => loadStoredPreferences());

  const [themePreference, setThemePreferenceState] = useState<ThemePreference>(
    storedPreferences.themePreference,
  );
  const [arabicFontSize, setArabicFontSizeState] = useState(
    storedPreferences.arabicFontSize,
  );
  const [tamilFontSize, setTamilFontSizeState] = useState(
    storedPreferences.tamilFontSize,
  );
  const [readingMode, setReadingModeState] = useState<ReadingMode>(
    storedPreferences.readingMode,
  );
  const [reciterId, setReciterIdState] = useState(() =>
    resolveReciterId(
      storedPreferences.reciterId,
      MOCK_RECITERS,
      DEFAULT_RECITER_ID,
    ),
  );
  const [recitationSettings, setRecitationSettingsState] =
    useState<StoredRecitationSettings>(storedPreferences.recitationSettings);
  const [prayerSettings, setPrayerSettingsState] =
    useState<StoredPrayerSettings>(storedPreferences.prayerSettings);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(
    storedPreferences.bookmarks,
  );
  const bookmarksRef = useRef<Bookmark[]>(bookmarks);

  const resolvedMode: ResolvedThemeMode =
    themePreference === 'system'
      ? systemScheme === 'dark'
        ? 'dark'
        : 'light'
      : themePreference;

  const theme = useMemo(() => createTheme(resolvedMode), [resolvedMode]);

  const setThemePreference = useCallback((value: ThemePreference) => {
    setThemePreferenceState(value);
    saveStoredThemePreference(value);
  }, []);

  const setArabicFontSize = useCallback((value: number) => {
    const next = clampFontSize(value, ARABIC_FONT_SIZE_MIN, ARABIC_FONT_SIZE_MAX);
    setArabicFontSizeState(next);
    saveStoredArabicFontSize(next);
  }, []);

  const setTamilFontSize = useCallback((value: number) => {
    const next = clampFontSize(value, TAMIL_FONT_SIZE_MIN, TAMIL_FONT_SIZE_MAX);
    setTamilFontSizeState(next);
    saveStoredTamilFontSize(next);
  }, []);

  const setReadingMode = useCallback((value: ReadingMode) => {
    setReadingModeState(value);
    saveStoredReadingMode(value);
  }, []);

  const setReciterId = useCallback((value: string) => {
    const next = resolveReciterId(value, MOCK_RECITERS, DEFAULT_RECITER_ID);
    setReciterIdState(next);
    saveStoredReciterId(next);
  }, []);

  const setRecitationSettings = useCallback(
    (value: StoredRecitationSettings) => {
      const lastSurahId =
        typeof value.lastSurahId === 'number' &&
        Number.isInteger(value.lastSurahId) &&
        value.lastSurahId >= 1 &&
        value.lastSurahId <= 114
          ? value.lastSurahId
          : undefined;
      const lastAyahNumber =
        typeof value.lastAyahNumber === 'number' &&
        Number.isInteger(value.lastAyahNumber) &&
        value.lastAyahNumber >= 1
          ? value.lastAyahNumber
          : undefined;
      const normalized: StoredRecitationSettings = {
        detectMistakes: value.detectMistakes,
        detectTashkeel: value.detectMistakes && value.detectTashkeel,
        hideVersesOnStart: value.hideVersesOnStart,
        autoStopOnSilence: value.autoStopOnSilence,
        ...(lastSurahId != null ? { lastSurahId } : {}),
        ...(lastAyahNumber != null ? { lastAyahNumber } : {}),
      };
      setRecitationSettingsState(normalized);
      saveStoredRecitationSettings(normalized);
    },
    [],
  );

  const setPrayerSettings = useCallback((value: StoredPrayerSettings) => {
    const normalized: StoredPrayerSettings = {
      location: { ...value.location },
      method: value.method,
      madhab: value.madhab,
      offsets: {
        fajr: clampPrayerOffset(value.offsets.fajr),
        dhuhr: clampPrayerOffset(value.offsets.dhuhr),
        asr: clampPrayerOffset(value.offsets.asr),
        maghrib: clampPrayerOffset(value.offsets.maghrib),
        isha: clampPrayerOffset(value.offsets.isha),
      },
    };
    setPrayerSettingsState(normalized);
    saveStoredPrayerSettings(normalized);
  }, []);

  const commitBookmarks = useCallback((next: Bookmark[]) => {
    bookmarksRef.current = next;
    setBookmarks(next);
    saveStoredBookmarks(next);
  }, []);

  const isBookmarked = useCallback(
    (surahId: number, ayahNumber: number) =>
      bookmarks.some(
        (bookmark) =>
          bookmark.surahId === surahId && bookmark.ayahNumber === ayahNumber,
      ),
    [bookmarks],
  );

  const toggleBookmark = useCallback(
    (bookmark: Bookmark) => {
      const current = bookmarksRef.current;
      const exists = current.some(
        (item) =>
          item.id === bookmark.id ||
          (item.surahId === bookmark.surahId &&
            item.ayahNumber === bookmark.ayahNumber),
      );
      if (exists) {
        commitBookmarks(
          current.filter(
            (item) =>
              item.id !== bookmark.id &&
              !(
                item.surahId === bookmark.surahId &&
                item.ayahNumber === bookmark.ayahNumber
              ),
          ),
        );
        return;
      }
      const nextEntry: Bookmark = {
        ...bookmark,
        note: clampBookmarkNote(bookmark.note),
        createdAt: bookmark.createdAt ?? Date.now(),
      };
      commitBookmarks([nextEntry, ...current].slice(0, MAX_BOOKMARKS));
    },
    [commitBookmarks],
  );

  const updateBookmarkNote = useCallback(
    (id: string, note: string) => {
      const cleaned = clampBookmarkNote(note);
      const next = bookmarksRef.current.map((item) =>
        item.id === id ? { ...item, note: cleaned } : item,
      );
      commitBookmarks(next);
    },
    [commitBookmarks],
  );

  const removeBookmark = useCallback(
    (id: string) => {
      commitBookmarks(bookmarksRef.current.filter((item) => item.id !== id));
    },
    [commitBookmarks],
  );

  const clearBookmarks = useCallback(() => {
    commitBookmarks([]);
  }, [commitBookmarks]);

  const resetPreferences = useCallback(() => {
    setThemePreferenceState('system');
    setArabicFontSizeState(DEFAULT_ARABIC_FONT_SIZE);
    setTamilFontSizeState(DEFAULT_TAMIL_FONT_SIZE);
    setReadingModeState(DEFAULT_READING_MODE);
    setReciterIdState(DEFAULT_RECITER_ID);
    setRecitationSettingsState({ ...DEFAULT_STORED_RECITATION_SETTINGS });
    setPrayerSettingsState({
      ...DEFAULT_STORED_PRAYER_SETTINGS,
      location: { ...DEFAULT_STORED_PRAYER_SETTINGS.location },
      offsets: { ...DEFAULT_STORED_PRAYER_SETTINGS.offsets },
    });
    bookmarksRef.current = [];
    setBookmarks([]);
    clearStoredPreferences();
  }, []);

  const value = useMemo<Preferences>(
    () => ({
      themePreference,
      resolvedMode,
      theme,
      arabicFontSize,
      tamilFontSize,
      readingMode,
      reciterId,
      recitationSettings,
      prayerSettings,
      bookmarks,
      setThemePreference,
      setArabicFontSize,
      setTamilFontSize,
      setReadingMode,
      setReciterId,
      setRecitationSettings,
      setPrayerSettings,
      isBookmarked,
      toggleBookmark,
      updateBookmarkNote,
      removeBookmark,
      clearBookmarks,
      resetPreferences,
    }),
    [
      themePreference,
      resolvedMode,
      theme,
      arabicFontSize,
      tamilFontSize,
      readingMode,
      reciterId,
      recitationSettings,
      prayerSettings,
      bookmarks,
      setThemePreference,
      setArabicFontSize,
      setTamilFontSize,
      setReadingMode,
      setReciterId,
      setRecitationSettings,
      setPrayerSettings,
      isBookmarked,
      toggleBookmark,
      updateBookmarkNote,
      removeBookmark,
      clearBookmarks,
      resetPreferences,
    ],
  );

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): Preferences {
  const context = useContext(PreferencesContext);
  if (!context) {
    throw new Error('usePreferences must be used inside PreferencesProvider');
  }
  return context;
}

export function useAppTheme(): AppTheme {
  return usePreferences().theme;
}
