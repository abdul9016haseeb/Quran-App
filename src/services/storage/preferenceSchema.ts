import type { ReadingMode } from '../../types/content';

/**
 * Persisted preference schema for `user_preferences.db`.
 *
 * This module is deliberately free of native imports so the validation rules
 * that guard restored values can be exercised without a device. Storage I/O
 * lives in `preferencesStorage.ts`.
 */

export type ThemePreference = 'system' | 'light' | 'dark';

/** Arabic reader text size, in pixels. */
export const ARABIC_FONT_SIZE_MIN = 22;
export const ARABIC_FONT_SIZE_MAX = 46;
export const DEFAULT_ARABIC_FONT_SIZE = 30;

/** Tamil translation text size, in pixels. */
export const TAMIL_FONT_SIZE_MIN = 13;
export const TAMIL_FONT_SIZE_MAX = 26;
export const DEFAULT_TAMIL_FONT_SIZE = 17;

export const DEFAULT_READING_MODE: ReadingMode = 'both';

export const THEME_PREFERENCE_KEY = 'theme_preference';
export const ARABIC_FONT_SIZE_KEY = 'arabic_font_size';
export const TAMIL_FONT_SIZE_KEY = 'tamil_font_size';
export const READING_MODE_KEY = 'reading_mode';
export const RECITER_ID_KEY = 'reciter_id';
export const RECITATION_SETTINGS_KEY = 'recitation_settings';

export interface StoredRecitationSettings {
  detectMistakes: boolean;
  detectTashkeel: boolean;
  hideVersesOnStart: boolean;
  autoStopOnSilence: boolean;
}

export const DEFAULT_STORED_RECITATION_SETTINGS: StoredRecitationSettings = {
  detectMistakes: true,
  detectTashkeel: false,
  hideVersesOnStart: false,
  autoStopOnSilence: true,
};

const THEME_PREFERENCES: readonly ThemePreference[] = [
  'system',
  'light',
  'dark',
];

const READING_MODES: readonly ReadingMode[] = ['both', 'arabic', 'tamil'];

export interface StoredPreferences {
  themePreference: ThemePreference;
  arabicFontSize: number;
  tamilFontSize: number;
  readingMode: ReadingMode;
  /**
   * Raw stored reciter id, or `null` when nothing usable is saved. Callers
   * validate it against the reciter catalogue with `resolveReciterId`.
   */
  reciterId: string | null;
  recitationSettings: StoredRecitationSettings;
}

export interface ReciterCatalogueEntry {
  id: string;
  audioAvailable: boolean;
}

export function parseThemePreference(
  raw: string | undefined,
): ThemePreference {
  return THEME_PREFERENCES.includes(raw as ThemePreference)
    ? (raw as ThemePreference)
    : 'system';
}

/**
 * Parses a stored pixel size, rejecting non-numeric values and clamping
 * out-of-range or outdated values into the current supported range.
 */
export function parseFontSize(
  raw: string | undefined,
  min: number,
  max: number,
  fallback: number,
): number {
  if (raw == null || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

export function parseReadingMode(raw: string | undefined): ReadingMode {
  return READING_MODES.includes(raw as ReadingMode)
    ? (raw as ReadingMode)
    : DEFAULT_READING_MODE;
}

export function parseReciterId(raw: string | undefined): string | null {
  return typeof raw === 'string' && raw.trim() !== '' ? raw : null;
}

export function parseRecitationSettings(
  raw: string | undefined,
): StoredRecitationSettings {
  if (raw == null || raw.trim() === '') {
    return { ...DEFAULT_STORED_RECITATION_SETTINGS };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return { ...DEFAULT_STORED_RECITATION_SETTINGS };
    }
    const obj = parsed as Record<string, unknown>;
    const detectMistakes =
      typeof obj.detectMistakes === 'boolean'
        ? obj.detectMistakes
        : DEFAULT_STORED_RECITATION_SETTINGS.detectMistakes;
    const detectTashkeel =
      detectMistakes && typeof obj.detectTashkeel === 'boolean'
        ? obj.detectTashkeel
        : false;
    const hideVersesOnStart =
      typeof obj.hideVersesOnStart === 'boolean'
        ? obj.hideVersesOnStart
        : DEFAULT_STORED_RECITATION_SETTINGS.hideVersesOnStart;
    const autoStopOnSilence =
      typeof obj.autoStopOnSilence === 'boolean'
        ? obj.autoStopOnSilence
        : DEFAULT_STORED_RECITATION_SETTINGS.autoStopOnSilence;
    return {
      detectMistakes,
      detectTashkeel,
      hideVersesOnStart,
      autoStopOnSilence,
    };
  } catch {
    return { ...DEFAULT_STORED_RECITATION_SETTINGS };
  }
}

export function clampFontSize(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * A stored reciter id is only honoured while it still exists in the catalogue
 * and has a verified ayah-level audio source. Anything else falls back to the
 * default instead of leaving the reader pointing at a dead edition.
 */
export function resolveReciterId(
  storedReciterId: string | null,
  catalogue: readonly ReciterCatalogueEntry[],
  defaultReciterId: string,
): string {
  if (
    storedReciterId != null &&
    catalogue.some(
      (reciter) =>
        reciter.id === storedReciterId && reciter.audioAvailable,
    )
  ) {
    return storedReciterId;
  }
  return defaultReciterId;
}

/**
 * Converts the raw key/value rows read from storage into validated
 * preferences. Missing, corrupt, or out-of-range values fall back to the
 * documented defaults.
 */
export function parseStoredPreferences(
  values: ReadonlyMap<string, string>,
): StoredPreferences {
  return {
    themePreference: parseThemePreference(values.get(THEME_PREFERENCE_KEY)),
    arabicFontSize: parseFontSize(
      values.get(ARABIC_FONT_SIZE_KEY),
      ARABIC_FONT_SIZE_MIN,
      ARABIC_FONT_SIZE_MAX,
      DEFAULT_ARABIC_FONT_SIZE,
    ),
    tamilFontSize: parseFontSize(
      values.get(TAMIL_FONT_SIZE_KEY),
      TAMIL_FONT_SIZE_MIN,
      TAMIL_FONT_SIZE_MAX,
      DEFAULT_TAMIL_FONT_SIZE,
    ),
    readingMode: parseReadingMode(values.get(READING_MODE_KEY)),
    reciterId: parseReciterId(values.get(RECITER_ID_KEY)),
    recitationSettings: parseRecitationSettings(
      values.get(RECITATION_SETTINGS_KEY),
    ),
  };
}
