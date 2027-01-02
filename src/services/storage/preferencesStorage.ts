import { openDatabaseSync } from 'expo-sqlite';

import {
  ARABIC_FONT_SIZE_KEY,
  BOOKMARKS_KEY,
  PRAYER_SETTINGS_KEY,
  READING_MODE_KEY,
  RECITATION_SETTINGS_KEY,
  RECITER_ID_KEY,
  TAMIL_FONT_SIZE_KEY,
  THEME_PREFERENCE_KEY,
  parseStoredPreferences,
  type StoredPrayerSettings,
  type StoredPreferences,
  type StoredRecitationSettings,
  type ThemePreference,
} from './preferenceSchema';
import type { Bookmark, ReadingMode } from '../../types/content';

const DB_NAME = 'user_preferences.db';

type PreferenceKey =
  | typeof THEME_PREFERENCE_KEY
  | typeof ARABIC_FONT_SIZE_KEY
  | typeof TAMIL_FONT_SIZE_KEY
  | typeof READING_MODE_KEY
  | typeof RECITER_ID_KEY
  | typeof RECITATION_SETTINGS_KEY
  | typeof PRAYER_SETTINGS_KEY
  | typeof BOOKMARKS_KEY;

let cachedDb: ReturnType<typeof openDatabaseSync> | null = null;

function getPreferencesDb() {
  if (cachedDb) {
    return cachedDb;
  }
  try {
    const db = openDatabaseSync(DB_NAME);
    db.execSync(
      'CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY, value TEXT);'
    );
    cachedDb = db;
    return db;
  } catch {
    return null;
  }
}

function readStoredValues(): Map<string, string> {
  const values = new Map<string, string>();
  try {
    const db = getPreferencesDb();
    if (!db) {
      return values;
    }
    const rows = db.getAllSync<{ key: string; value: string }>(
      'SELECT key, value FROM preferences;'
    );
    for (const row of rows) {
      if (typeof row.key === 'string' && typeof row.value === 'string') {
        values.set(row.key, row.value);
      }
    }
  } catch {
    // Unreadable or corrupted storage: behave as a fresh install.
  }
  return values;
}

function writeStoredValue(key: PreferenceKey, value: string): void {
  try {
    const db = getPreferencesDb();
    if (!db) {
      return;
    }
    db.runSync(
      'INSERT OR REPLACE INTO preferences (key, value) VALUES (?, ?);',
      [key, value]
    );
  } catch {
    // Non-blocking: the in-memory state stays correct for this session.
  }
}

/**
 * Loads every persisted user preference in a single synchronous read so the
 * provider can render with saved values on its very first frame (no default →
 * saved flicker). Validation and defaults live in `preferenceSchema.ts`.
 */
export function loadStoredPreferences(): StoredPreferences {
  return parseStoredPreferences(readStoredValues());
}

/** Persists the user's chosen theme preference ('system' | 'light' | 'dark'). */
export function saveStoredThemePreference(
  preference: ThemePreference
): void {
  writeStoredValue(THEME_PREFERENCE_KEY, preference);
}

/** Persists the Arabic reader text size, in pixels. */
export function saveStoredArabicFontSize(size: number): void {
  writeStoredValue(ARABIC_FONT_SIZE_KEY, String(size));
}

/** Persists the Tamil translation text size, in pixels. */
export function saveStoredTamilFontSize(size: number): void {
  writeStoredValue(TAMIL_FONT_SIZE_KEY, String(size));
}

/** Persists the reader display mode ('both' | 'arabic' | 'tamil'). */
export function saveStoredReadingMode(mode: ReadingMode): void {
  writeStoredValue(READING_MODE_KEY, mode);
}

/** Persists the selected reciter id. */
export function saveStoredReciterId(reciterId: string): void {
  writeStoredValue(RECITER_ID_KEY, reciterId);
}

/** Persists recitation & Hifz settings as a validated JSON payload. */
export function saveStoredRecitationSettings(
  settings: StoredRecitationSettings
): void {
  writeStoredValue(RECITATION_SETTINGS_KEY, JSON.stringify(settings));
}

/** Persists offline prayer location, method, madhab and minute offsets. */
export function saveStoredPrayerSettings(
  settings: StoredPrayerSettings
): void {
  writeStoredValue(PRAYER_SETTINGS_KEY, JSON.stringify(settings));
}

/** Persists user bookmarks as a validated JSON array. */
export function saveStoredBookmarks(bookmarks: readonly Bookmark[]): void {
  writeStoredValue(BOOKMARKS_KEY, JSON.stringify(bookmarks));
}

/**
 * Clears every persisted user preference so the next launch starts from the
 * documented defaults. Used only by the explicit "reset preferences" action.
 */
export function clearStoredPreferences(): void {
  try {
    const db = getPreferencesDb();
    if (!db) {
      return;
    }
    db.runSync('DELETE FROM preferences;');
  } catch {
    // Non-blocking: the in-memory state is reset regardless.
  }
}
