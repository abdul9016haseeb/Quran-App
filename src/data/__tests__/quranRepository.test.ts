import { renderHook } from '@testing-library/react-native';

import { getPlaceholderAyahs } from '../../data/mock/sampleAyahs';
import { findCanonicalSurah } from '../../data/canonicalSurahs';
import {
  buildFtsMatchQuery,
  normalizeArabicForSearch,
  useQuranSearch,
  useSurahAyahs,
} from '../quranRepository';
import {
  getMockSqliteCalls,
  resetExpoSqliteMock,
  setMockAyahRows,
  setMockGetAllError,
  setMockSearchRows,
} from '../../../test/mocks/expoSqliteMock';

beforeEach(() => {
  resetExpoSqliteMock();
});

describe('search normalization and FTS query building', () => {
  test('folds Arabic marks and letter variants while leaving Tamil intact', () => {
    expect(normalizeArabicForSearch('ٱلرَّحِيمِ')).toBe('الرحيم');
    expect(normalizeArabicForSearch('الرَّحِيمِ')).toBe('الرحيم');
    expect(normalizeArabicForSearch('آمنوا')).toBe('امنوا');
    expect(normalizeArabicForSearch('إلى')).toBe('الي');
    expect(normalizeArabicForSearch('அல்லாஹ்')).toBe('அல்லாஹ்');
  });

  test('quotes tokens and applies prefix wildcards without exposing FTS operators', () => {
    expect(buildFtsMatchQuery('  الرحيم  ')).toBe('"الرحيم"*');
    expect(buildFtsMatchQuery('ٱلرَّحِيمِ')).toBe('"الرحيم"*');
    expect(buildFtsMatchQuery('அல்லாஹ்')).toBe('"அல்லாஹ்"*');
    expect(buildFtsMatchQuery('AND OR NOT (test)')).toBe(
      '"AND"* "OR"* "NOT"* "test"*',
    );
    expect(buildFtsMatchQuery('12')).toBe('"12"*');
    expect(buildFtsMatchQuery('ال')).toBe('"ال"*');
  });

  test('returns null for empty, single-character, and punctuation-only queries', () => {
    expect(buildFtsMatchQuery('')).toBeNull();
    expect(buildFtsMatchQuery('   ')).toBeNull();
    expect(buildFtsMatchQuery('a')).toBeNull();
    expect(buildFtsMatchQuery('2')).toBeNull();
    expect(buildFtsMatchQuery('... !!!')).toBeNull();
  });
});

describe('useQuranSearch', () => {
  test('maps FTS rows to search result ayahs and passes a parameterized match query', async () => {
    setMockSearchRows([
      {
        ayah_id: '36:1',
        surah_id: 36,
        ayah_number: 1,
        arabic_uthmani: 'arabic-test-row',
        tamil_translation: 'tamil-test-row',
      },
    ]);

    const { result } = await renderHook(() => useQuranSearch('الرحيم'));

    expect(result.current.results).toEqual([
      {
        id: '36:1',
        surahId: 36,
        ayahNumber: 1,
        arabic: 'arabic-test-row',
        tamil: 'tamil-test-row',
      },
    ]);
    expect(result.current.searching).toBe(false);

    const searchCall = getMockSqliteCalls().find(
      (call) =>
        call.method === 'getAllSync' && call.sql.includes('ayahs_search MATCH'),
    );
    expect(searchCall?.params).toEqual(['"الرحيم"*']);
  });

  test('skips SQLite for short queries and returns no results', async () => {
    const { result } = await renderHook(() => useQuranSearch(' a '));

    expect(result.current.results).toEqual([]);
    expect(getMockSqliteCalls()).toEqual([]);
  });

  test('returns no results when SQLite search throws', async () => {
    setMockGetAllError(new Error('fts unavailable'));
    const { result } = await renderHook(() => useQuranSearch('الرحيم'));

    expect(result.current.results).toEqual([]);
  });
});

describe('useSurahAyahs', () => {
  test('maps explicit database columns to the Ayah shape', async () => {
    setMockAyahRows([
      {
        id: '36:1',
        surah_id: 36,
        ayah_number: 1,
        arabic_uthmani: 'arabic-test-row',
        tamil_translation: 'tamil-test-row',
        footnotes: 'sample-note',
        juz: 22,
        page: 440,
      },
      {
        id: '36:2',
        surah_id: 36,
        ayah_number: 2,
        arabic_uthmani: 'arabic-test-row-2',
        tamil_translation: 'tamil-test-row-2',
        footnotes: null,
        juz: 22,
        page: 440,
      },
    ]);

    const { result } = await renderHook(() => useSurahAyahs(36));

    expect(result.current.ayahs).toEqual([
      {
        id: '36:1',
        surahId: 36,
        ayahNumber: 1,
        arabic: 'arabic-test-row',
        tamil: 'tamil-test-row',
        footnotes: 'sample-note',
        juz: 22,
        page: 440,
        isPlaceholder: false,
      },
      {
        id: '36:2',
        surahId: 36,
        ayahNumber: 2,
        arabic: 'arabic-test-row-2',
        tamil: 'tamil-test-row-2',
        footnotes: undefined,
        juz: 22,
        page: 440,
        isPlaceholder: false,
      },
    ]);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  test('falls back to clearly-labelled placeholder ayahs when no rows exist', async () => {
    const { result } = await renderHook(() => useSurahAyahs(114));
    const canonical = findCanonicalSurah(114);

    if (!canonical) {
      throw new Error('canonical surah 114 missing');
    }
    expect(result.current.ayahs).toEqual(getPlaceholderAyahs(canonical));
    expect(result.current.ayahs.every((ayah) => ayah.isPlaceholder)).toBe(true);
  });

  test('falls back to placeholders when the database query throws', async () => {
    setMockGetAllError(new Error('database unavailable'));
    const { result } = await renderHook(() => useSurahAyahs(113));
    const canonical = findCanonicalSurah(113);

    if (!canonical) {
      throw new Error('canonical surah 113 missing');
    }
    expect(result.current.ayahs).toEqual(getPlaceholderAyahs(canonical));
  });

  test('returns an empty list for a surah id outside the canon', async () => {
    const { result } = await renderHook(() => useSurahAyahs(999));

    expect(result.current.ayahs).toEqual([]);
  });
});
