import { DEFAULT_CITY_PRESET } from '../../data/tamilNaduCities';
import type { Bookmark, ReadingMode } from '../../types/content';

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
export const PRAYER_SETTINGS_KEY = 'prayer_settings';
export const BOOKMARKS_KEY = 'bookmarks';

export const MAX_BOOKMARKS = 200;
export const BOOKMARK_NOTE_MAX_LENGTH = 200;

export type PrayerCalculationMethodId =
  | 'karachi'
  | 'mwl'
  | 'umm_al_qura'
  | 'egyptian'
  | 'singapore'
  | 'isna';

export type AsrMadhabId = 'shafi' | 'hanafi';

export const PRAYER_OFFSET_MIN = -180;
export const PRAYER_OFFSET_MAX = 180;

export interface PrayerOffsets {
  fajr: number;
  dhuhr: number;
  asr: number;
  maghrib: number;
  isha: number;
}

export interface StoredPrayerLocation {
  id: string;
  nameTamil: string;
  nameLatin: string;
  districtTamil: string;
  latitude: number;
  longitude: number;
  source: 'preset' | 'gps';
}

export interface StoredPrayerSettings {
  location: StoredPrayerLocation;
  method: PrayerCalculationMethodId;
  madhab: AsrMadhabId;
  offsets: PrayerOffsets;
}

export const DEFAULT_PRAYER_OFFSETS: PrayerOffsets = {
  fajr: 0,
  dhuhr: 0,
  asr: 0,
  maghrib: 0,
  isha: 0,
};

export const DEFAULT_STORED_PRAYER_SETTINGS: StoredPrayerSettings = {
  location: {
    id: DEFAULT_CITY_PRESET.id,
    nameTamil: DEFAULT_CITY_PRESET.nameTamil,
    nameLatin: DEFAULT_CITY_PRESET.nameLatin,
    districtTamil: DEFAULT_CITY_PRESET.districtTamil,
    latitude: DEFAULT_CITY_PRESET.latitude,
    longitude: DEFAULT_CITY_PRESET.longitude,
    source: 'preset',
  },
  method: 'karachi',
  madhab: 'shafi',
  offsets: { ...DEFAULT_PRAYER_OFFSETS },
};

const PRAYER_METHODS: readonly PrayerCalculationMethodId[] = [
  'karachi',
  'mwl',
  'umm_al_qura',
  'egyptian',
  'singapore',
  'isna',
];

const ASR_MADHABS: readonly AsrMadhabId[] = ['shafi', 'hanafi'];

export interface StoredRecitationSettings {
  detectMistakes: boolean;
  detectTashkeel: boolean;
  hideVersesOnStart: boolean;
  autoStopOnSilence: boolean;
  lastSurahId?: number;
  lastAyahNumber?: number;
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
  prayerSettings: StoredPrayerSettings;
  bookmarks: Bookmark[];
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
    const lastSurahId =
      typeof obj.lastSurahId === 'number' &&
      Number.isInteger(obj.lastSurahId) &&
      obj.lastSurahId >= 1 &&
      obj.lastSurahId <= 114
        ? obj.lastSurahId
        : undefined;
    const lastAyahNumber =
      typeof obj.lastAyahNumber === 'number' &&
      Number.isInteger(obj.lastAyahNumber) &&
      obj.lastAyahNumber >= 1
        ? obj.lastAyahNumber
        : undefined;
    return {
      detectMistakes,
      detectTashkeel,
      hideVersesOnStart,
      autoStopOnSilence,
      ...(lastSurahId != null ? { lastSurahId } : {}),
      ...(lastAyahNumber != null ? { lastAyahNumber } : {}),
    };
  } catch {
    return { ...DEFAULT_STORED_RECITATION_SETTINGS };
  }
}

export function clampPrayerOffset(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(
    PRAYER_OFFSET_MAX,
    Math.max(PRAYER_OFFSET_MIN, Math.round(value)),
  );
}

function parseOffsetField(value: unknown): number {
  return typeof value === 'number' ? clampPrayerOffset(value) : 0;
}

export function parsePrayerSettings(
  raw: string | undefined,
): StoredPrayerSettings {
  if (raw == null || raw.trim() === '') {
    return {
      ...DEFAULT_STORED_PRAYER_SETTINGS,
      location: { ...DEFAULT_STORED_PRAYER_SETTINGS.location },
      offsets: { ...DEFAULT_PRAYER_OFFSETS },
    };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return {
        ...DEFAULT_STORED_PRAYER_SETTINGS,
        location: { ...DEFAULT_STORED_PRAYER_SETTINGS.location },
        offsets: { ...DEFAULT_PRAYER_OFFSETS },
      };
    }
    const obj = parsed as Record<string, unknown>;
    const method = PRAYER_METHODS.includes(
      obj.method as PrayerCalculationMethodId,
    )
      ? (obj.method as PrayerCalculationMethodId)
      : DEFAULT_STORED_PRAYER_SETTINGS.method;
    const madhab = ASR_MADHABS.includes(obj.madhab as AsrMadhabId)
      ? (obj.madhab as AsrMadhabId)
      : DEFAULT_STORED_PRAYER_SETTINGS.madhab;

    const rawLoc =
      typeof obj.location === 'object' && obj.location !== null
        ? (obj.location as Record<string, unknown>)
        : null;
    const lat =
      rawLoc &&
      typeof rawLoc.latitude === 'number' &&
      Number.isFinite(rawLoc.latitude) &&
      rawLoc.latitude >= -90 &&
      rawLoc.latitude <= 90
        ? rawLoc.latitude
        : DEFAULT_STORED_PRAYER_SETTINGS.location.latitude;
    const lon =
      rawLoc &&
      typeof rawLoc.longitude === 'number' &&
      Number.isFinite(rawLoc.longitude) &&
      rawLoc.longitude >= -180 &&
      rawLoc.longitude <= 180
        ? rawLoc.longitude
        : DEFAULT_STORED_PRAYER_SETTINGS.location.longitude;
    const location: StoredPrayerLocation = {
      id:
        rawLoc && typeof rawLoc.id === 'string' && rawLoc.id.trim() !== ''
          ? rawLoc.id
          : DEFAULT_STORED_PRAYER_SETTINGS.location.id,
      nameTamil:
        rawLoc &&
        typeof rawLoc.nameTamil === 'string' &&
        rawLoc.nameTamil.trim() !== ''
          ? rawLoc.nameTamil
          : DEFAULT_STORED_PRAYER_SETTINGS.location.nameTamil,
      nameLatin:
        rawLoc &&
        typeof rawLoc.nameLatin === 'string' &&
        rawLoc.nameLatin.trim() !== ''
          ? rawLoc.nameLatin
          : DEFAULT_STORED_PRAYER_SETTINGS.location.nameLatin,
      districtTamil:
        rawLoc && typeof rawLoc.districtTamil === 'string'
          ? rawLoc.districtTamil
          : DEFAULT_STORED_PRAYER_SETTINGS.location.districtTamil,
      latitude: lat,
      longitude: lon,
      source: rawLoc && rawLoc.source === 'gps' ? 'gps' : 'preset',
    };

    const rawOffsets =
      typeof obj.offsets === 'object' && obj.offsets !== null
        ? (obj.offsets as Record<string, unknown>)
        : null;
    const offsets: PrayerOffsets = {
      fajr: rawOffsets ? parseOffsetField(rawOffsets.fajr) : 0,
      dhuhr: rawOffsets ? parseOffsetField(rawOffsets.dhuhr) : 0,
      asr: rawOffsets ? parseOffsetField(rawOffsets.asr) : 0,
      maghrib: rawOffsets ? parseOffsetField(rawOffsets.maghrib) : 0,
      isha: rawOffsets ? parseOffsetField(rawOffsets.isha) : 0,
    };

    return { location, method, madhab, offsets };
  } catch {
    return {
      ...DEFAULT_STORED_PRAYER_SETTINGS,
      location: { ...DEFAULT_STORED_PRAYER_SETTINGS.location },
      offsets: { ...DEFAULT_PRAYER_OFFSETS },
    };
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

export function clampBookmarkNote(note: string): string {
  return note.trim().slice(0, BOOKMARK_NOTE_MAX_LENGTH);
}

export function parseBookmarks(raw: string | undefined): Bookmark[] {
  if (raw == null || raw.trim() === '') {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const seen = new Set<string>();
    const result: Bookmark[] = [];

    for (const item of parsed) {
      if (typeof item !== 'object' || item === null) {
        continue;
      }
      const obj = item as Record<string, unknown>;
      const surahId =
        typeof obj.surahId === 'number' &&
        Number.isInteger(obj.surahId) &&
        obj.surahId >= 1 &&
        obj.surahId <= 114
          ? obj.surahId
          : null;
      const ayahNumber =
        typeof obj.ayahNumber === 'number' &&
        Number.isInteger(obj.ayahNumber) &&
        obj.ayahNumber >= 1
          ? obj.ayahNumber
          : null;
      if (surahId == null || ayahNumber == null) {
        continue;
      }
      const id =
        typeof obj.id === 'string' && obj.id.trim() !== ''
          ? obj.id.trim()
          : `bookmark-${surahId}-${ayahNumber}`;
      const dedupeKey = `${surahId}:${ayahNumber}`;
      if (seen.has(id) || seen.has(dedupeKey)) {
        continue;
      }
      seen.add(id);
      seen.add(dedupeKey);

      const surahName =
        typeof obj.surahName === 'string' && obj.surahName.trim() !== ''
          ? obj.surahName.trim().slice(0, 80)
          : `அத்தியாயம் ${surahId}`;
      const note = typeof obj.note === 'string' ? clampBookmarkNote(obj.note) : '';
      const addedLabel =
        typeof obj.addedLabel === 'string' && obj.addedLabel.trim() !== ''
          ? obj.addedLabel.trim().slice(0, 40)
          : 'இன்று';
      const createdAt =
        typeof obj.createdAt === 'number' &&
        Number.isFinite(obj.createdAt) &&
        obj.createdAt > 0
          ? obj.createdAt
          : undefined;

      result.push({
        id,
        surahId,
        ayahNumber,
        surahName,
        note,
        addedLabel,
        ...(createdAt != null ? { createdAt } : {}),
      });
    }

    result.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    return result.slice(0, MAX_BOOKMARKS);
  } catch {
    return [];
  }
}

export function formatBookmarkDateTamil(
  bookmark: Pick<Bookmark, 'createdAt' | 'addedLabel'>,
  now = Date.now(),
): string {
  const ts = bookmark.createdAt;
  if (ts == null || !Number.isFinite(ts) || ts <= 0) {
    return bookmark.addedLabel;
  }
  const nowDate = new Date(now);
  const thenDate = new Date(ts);
  const nowStart = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate(),
  ).getTime();
  const thenStart = new Date(
    thenDate.getFullYear(),
    thenDate.getMonth(),
    thenDate.getDate(),
  ).getTime();
  const diffDays = Math.floor((nowStart - thenStart) / 86_400_000);
  if (diffDays <= 0) return 'இன்று';
  if (diffDays === 1) return 'நேற்று';
  if (diffDays < 7) return `${diffDays} நாட்களுக்கு முன்`;
  const day = String(thenDate.getDate()).padStart(2, '0');
  const month = String(thenDate.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${thenDate.getFullYear()}`;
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
    prayerSettings: parsePrayerSettings(values.get(PRAYER_SETTINGS_KEY)),
    bookmarks: parseBookmarks(values.get(BOOKMARKS_KEY)),
  };
}
