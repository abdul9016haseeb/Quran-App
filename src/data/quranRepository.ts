import { useSQLiteContext } from 'expo-sqlite';
import { useMemo } from 'react';

import type { Ayah } from '../types/content';
import { findCanonicalSurah } from './canonicalSurahs';
import { getPlaceholderAyahs } from './mock/sampleAyahs';

interface AyahRow {
  id: string;
  surah_id: number;
  ayah_number: number;
  arabic_uthmani: string;
  tamil_translation: string;
  footnotes: string | null;
  juz: number;
  page: number;
}

export interface SearchResultAyah {
  id: string;
  surahId: number;
  ayahNumber: number;
  arabic: string;
  tamil: string;
}

/**
 * Bounded in-memory LRU cache to guarantee 0ms O(1) lookup for recently opened
 * Surahs without retaining every Surah's text for the process lifetime.
 */
const SURAH_MEMORY_CACHE_LIMIT = 12;
const surahMemoryCache = new Map<number, Ayah[]>();

function readSurahMemoryCache(surahId: number): Ayah[] | undefined {
  const cached = surahMemoryCache.get(surahId);
  if (cached) {
    // Refresh recency so the least recently opened Surah is evicted first.
    surahMemoryCache.delete(surahId);
    surahMemoryCache.set(surahId, cached);
  }
  return cached;
}

function writeSurahMemoryCache(surahId: number, ayahs: Ayah[]): void {
  surahMemoryCache.delete(surahId);
  surahMemoryCache.set(surahId, ayahs);
  while (surahMemoryCache.size > SURAH_MEMORY_CACHE_LIMIT) {
    const oldestKey = surahMemoryCache.keys().next().value;
    if (oldestKey === undefined) break;
    surahMemoryCache.delete(oldestKey);
  }
}

interface UseSurahAyahsOptions {
  /**
   * When true and the Surah is not yet in the LRU memory cache, defer the
   * synchronous SQLite read until the navigation push animation completes so
   * stack transitions stay smooth on low-end Android devices.
   */
  deferIfUncached?: boolean;
}

function loadSurahAyahsFromDb(
  db: ReturnType<typeof useSQLiteContext>,
  surahId: number,
): Ayah[] {
  const cached = readSurahMemoryCache(surahId);
  if (cached && cached.length > 0) {
    return cached;
  }

  try {
    const rows = db.getAllSync<AyahRow>(
      'SELECT id, surah_id, ayah_number, arabic_uthmani, tamil_translation, footnotes, juz, page FROM ayahs WHERE surah_id = ? ORDER BY ayah_number ASC;',
      [surahId]
    );
    if (rows && rows.length > 0) {
      const mapped = rows.map((row) => ({
        id: row.id,
        surahId: row.surah_id,
        ayahNumber: row.ayah_number,
        arabic: row.arabic_uthmani,
        tamil: row.tamil_translation,
        footnotes: row.footnotes ?? undefined,
        juz: row.juz,
        page: row.page,
        isPlaceholder: false,
      }));
      writeSurahMemoryCache(surahId, mapped);
      return mapped;
    }
  } catch {
    // Fallback below
  }

  const fallbackSurah = findCanonicalSurah(surahId);
  return fallbackSurah ? getPlaceholderAyahs(fallbackSurah) : [];
}

/**
 * Hook to retrieve all Ayahs for a given Surah from the offline SQLite database.
 * Returns authentic Tanzil Uthmani text and Shaykh Omar Sharif's Tamil translation.
 */
export function useSurahAyahs(
  surahId: number,
  options?: UseSurahAyahsOptions,
): {
  ayahs: Ayah[];
  loading: boolean;
  error: Error | null;
} {
  const db = useSQLiteContext();
  const deferIfUncached = options?.deferIfUncached === true;

  const cachedAyahs = useMemo(
    () => readSurahMemoryCache(surahId),
    [surahId],
  );
  const shouldDefer =
    deferIfUncached && !(cachedAyahs && cachedAyahs.length > 0);

  const ayahs = useMemo(() => {
    if (cachedAyahs && cachedAyahs.length > 0) {
      return cachedAyahs;
    }
    if (shouldDefer) {
      return null;
    }
    return loadSurahAyahsFromDb(db, surahId);
  }, [cachedAyahs, db, shouldDefer, surahId]);

  if (ayahs != null) {
    return { ayahs, loading: false, error: null };
  }

  return { ayahs: [], loading: true, error: null };
}

const ARABIC_STRIP_MARKS_RE =
  /[\u0610-\u061A\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g;

const ARABIC_LETTER_MAP: Readonly<Record<string, string>> = {
  '\u0622': '\u0627', // آ -> ا
  '\u0623': '\u0627', // أ -> ا
  '\u0625': '\u0627', // إ -> ا
  '\u0671': '\u0627', // ٱ (Alef Wasla) -> ا
  '\u0672': '\u0627', // ٲ -> ا
  '\u0673': '\u0627', // ٳ -> ا
  '\u0675': '\u0627', // ٵ -> ا
  '\u0649': '\u064A', // ى -> ي (matches Tanzil final Yeh & Alef Maqsura)
  '\u0629': '\u0647', // ة -> ه (Teh Marbuta folded symmetrically with search index)
};

const ARABIC_CHAR_RE = /[\u0622\u0623\u0625\u0629\u0649\u0671-\u0673\u0675]/g;
const SEARCH_TOKEN_RE = /[\p{L}\p{M}\p{N}]+/gu;

/**
 * Normalises Arabic characters for search-only matching using the same logical
 * rules as `scripts/build_quran_db.py`. Non-Arabic text (including Tamil) is
 * NFKC-normalised and otherwise left unchanged.
 */
export function normalizeArabicForSearch(text: string): string {
  return text
    .normalize('NFKC')
    .replace(ARABIC_STRIP_MARKS_RE, '')
    .replace(ARABIC_CHAR_RE, (ch) => ARABIC_LETTER_MAP[ch] ?? ch);
}

/**
 * Builds a parameterised FTS5 MATCH expression from user input.
 * Each alphanumeric/letter token is double-quoted with a trailing `*` prefix
 * wildcard so FTS5 operators (`AND`, `OR`, `NOT`, `NEAR`) and punctuation
 * cannot trigger malformed MATCH syntax errors.
 */
export function buildFtsMatchQuery(query: string): string | null {
  const normalized = normalizeArabicForSearch(query.trim());
  if (!normalized) {
    return null;
  }

  const tokens = normalized.match(SEARCH_TOKEN_RE);
  if (!tokens || tokens.length === 0) {
    return null;
  }

  const totalTokenLength = tokens.reduce((sum, token) => sum + token.length, 0);
  if (totalTokenLength < 2) {
    return null;
  }

  return tokens.map((token) => `"${token}"*`).join(' ');
}

/**
 * Hook to search Quran verses in Tamil and Arabic using the offline FTS5 index.
 */
export function useQuranSearch(query: string): {
  results: SearchResultAyah[];
  searching: boolean;
} {
  const db = useSQLiteContext();
  const trimmed = query.trim();

  const results = useMemo(() => {
    if (trimmed.length < 2) {
      return [];
    }

    const matchQuery = buildFtsMatchQuery(trimmed);
    if (!matchQuery) {
      return [];
    }

    try {
      const rows = db.getAllSync<{
        ayah_id: string;
        surah_id: number;
        ayah_number: number;
        arabic_uthmani: string;
        tamil_translation: string;
      }>(
        'SELECT ayah_id, surah_id, ayah_number, arabic_uthmani, tamil_translation FROM ayahs_search WHERE ayahs_search MATCH ? LIMIT 40;',
        [matchQuery]
      );
      return rows.map((r) => ({
        id: r.ayah_id,
        surahId: r.surah_id,
        ayahNumber: r.ayah_number,
        arabic: r.arabic_uthmani,
        tamil: r.tamil_translation,
      }));
    } catch {
      return [];
    }
  }, [db, trimmed]);

  return { results, searching: false };
}
