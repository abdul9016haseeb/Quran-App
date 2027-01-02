import {
  ARABIC_FONT_SIZE_KEY,
  ARABIC_FONT_SIZE_MAX,
  ARABIC_FONT_SIZE_MIN,
  BOOKMARKS_KEY,
  BOOKMARK_NOTE_MAX_LENGTH,
  DEFAULT_ARABIC_FONT_SIZE,
  DEFAULT_READING_MODE,
  DEFAULT_STORED_PRAYER_SETTINGS,
  DEFAULT_STORED_RECITATION_SETTINGS,
  DEFAULT_TAMIL_FONT_SIZE,
  READING_MODE_KEY,
  RECITATION_SETTINGS_KEY,
  RECITER_ID_KEY,
  TAMIL_FONT_SIZE_KEY,
  THEME_PREFERENCE_KEY,
  clampFontSize,
  formatBookmarkDateTamil,
  parseBookmarks,
  parseFontSize,
  parseReadingMode,
  parseRecitationSettings,
  parseReciterId,
  parseStoredPreferences,
  parseThemePreference,
  resolveReciterId,
} from '../preferenceSchema';

describe('preferenceSchema', () => {
  test('parses valid theme preferences and falls back to system', () => {
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('dark')).toBe('dark');
    expect(parseThemePreference('system')).toBe('system');
    expect(parseThemePreference('neon')).toBe('system');
    expect(parseThemePreference(undefined)).toBe('system');
  });

  test('parses stored font sizes, rounds them, and clamps to bounds', () => {
    expect(parseFontSize('30', 22, 46, 30)).toBe(30);
    expect(parseFontSize('30.6', 22, 46, 30)).toBe(31);
    expect(parseFontSize('5', 22, 46, 30)).toBe(22);
    expect(parseFontSize('100', 22, 46, 30)).toBe(46);
    expect(parseFontSize('', 22, 46, 30)).toBe(30);
    expect(parseFontSize('   ', 22, 46, 30)).toBe(30);
    expect(parseFontSize('large', 22, 46, 30)).toBe(30);
    expect(parseFontSize(undefined, 22, 46, 30)).toBe(30);
  });

  test('clamps already numeric font sizes to supported bounds', () => {
    expect(clampFontSize(30.4, 22, 46)).toBe(30);
    expect(clampFontSize(30.5, 22, 46)).toBe(31);
    expect(clampFontSize(10, 22, 46)).toBe(22);
    expect(clampFontSize(80, 22, 46)).toBe(46);
  });

  test('parses reading modes and rejects unsupported values', () => {
    expect(parseReadingMode('both')).toBe('both');
    expect(parseReadingMode('arabic')).toBe('arabic');
    expect(parseReadingMode('tamil')).toBe('tamil');
    expect(parseReadingMode('english')).toBe(DEFAULT_READING_MODE);
    expect(parseReadingMode(undefined)).toBe(DEFAULT_READING_MODE);
  });

  test('keeps non-empty reciter ids and rejects blank values', () => {
    expect(parseReciterId('husary')).toBe('husary');
    expect(parseReciterId('')).toBeNull();
    expect(parseReciterId('   ')).toBeNull();
    expect(parseReciterId(undefined)).toBeNull();
  });

  test('resolves a reciter only when it exists and has audio', () => {
    const catalogue = [
      { id: 'alafasy', audioAvailable: true },
      { id: 'ghamdi', audioAvailable: false },
    ] as const;

    expect(resolveReciterId('alafasy', catalogue, 'alafasy')).toBe('alafasy');
    expect(resolveReciterId('ghamdi', catalogue, 'alafasy')).toBe('alafasy');
    expect(resolveReciterId('missing', catalogue, 'alafasy')).toBe('alafasy');
    expect(resolveReciterId(null, catalogue, 'alafasy')).toBe('alafasy');
  });

  test('builds defaults for missing, corrupt, and out-of-range stored values', () => {
    expect(parseStoredPreferences(new Map())).toEqual({
      themePreference: 'system',
      arabicFontSize: DEFAULT_ARABIC_FONT_SIZE,
      tamilFontSize: DEFAULT_TAMIL_FONT_SIZE,
      readingMode: DEFAULT_READING_MODE,
      reciterId: null,
      recitationSettings: DEFAULT_STORED_RECITATION_SETTINGS,
      prayerSettings: DEFAULT_STORED_PRAYER_SETTINGS,
      bookmarks: [],
    });

    const stored = new Map<string, string>([
      [THEME_PREFERENCE_KEY, 'dark'],
      [ARABIC_FONT_SIZE_KEY, '99'],
      [TAMIL_FONT_SIZE_KEY, '1'],
      [READING_MODE_KEY, 'tamil'],
      [RECITER_ID_KEY, 'husary'],
      [
        RECITATION_SETTINGS_KEY,
        JSON.stringify({
          detectMistakes: false,
          detectTashkeel: true,
          hideVersesOnStart: true,
          autoStopOnSilence: false,
        }),
      ],
    ]);

    expect(parseStoredPreferences(stored)).toEqual({
      themePreference: 'dark',
      arabicFontSize: ARABIC_FONT_SIZE_MAX,
      tamilFontSize: 13,
      readingMode: 'tamil',
      reciterId: 'husary',
      recitationSettings: {
        detectMistakes: false,
        detectTashkeel: false, // coerced off when detectMistakes is false
        hideVersesOnStart: true,
        autoStopOnSilence: false,
      },
      prayerSettings: DEFAULT_STORED_PRAYER_SETTINGS,
      bookmarks: [],
    });

    const corrupt = new Map<string, string>([
      [THEME_PREFERENCE_KEY, 'invalid'],
      [ARABIC_FONT_SIZE_KEY, 'nope'],
      [TAMIL_FONT_SIZE_KEY, '42'],
      [READING_MODE_KEY, 'invalid'],
      [RECITER_ID_KEY, '  '],
      [RECITATION_SETTINGS_KEY, '{not-json'],
      [BOOKMARKS_KEY, '{not-array'],
    ]);

    expect(parseStoredPreferences(corrupt)).toEqual({
      themePreference: 'system',
      arabicFontSize: DEFAULT_ARABIC_FONT_SIZE,
      tamilFontSize: 26,
      readingMode: DEFAULT_READING_MODE,
      reciterId: null,
      recitationSettings: DEFAULT_STORED_RECITATION_SETTINGS,
      prayerSettings: DEFAULT_STORED_PRAYER_SETTINGS,
      bookmarks: [],
    });

    expect(parseRecitationSettings(undefined)).toEqual(
      DEFAULT_STORED_RECITATION_SETTINGS,
    );

    expect(ARABIC_FONT_SIZE_MIN).toBe(22);
  });

  test('validates, deduplicates, sorts, and clamps bookmarks', () => {
    const longNote = 'அ'.repeat(BOOKMARK_NOTE_MAX_LENGTH + 40);
    const parsed = parseBookmarks(
      JSON.stringify([
        {
          id: 'bookmark-2-255',
          surahId: 2,
          ayahNumber: 255,
          surahName: 'அல்பகரா',
          note: `  ${longNote}  `,
          addedLabel: 'இன்று',
          createdAt: 1_000,
        },
        {
          // Duplicate surah:ayah should be dropped
          id: 'dup-id',
          surahId: 2,
          ayahNumber: 255,
          surahName: 'அல்பகரா',
          note: 'dup',
          addedLabel: 'இன்று',
          createdAt: 5_000,
        },
        {
          id: 'bookmark-1-1',
          surahId: 1,
          ayahNumber: 1,
          surahName: 'அல்ஃபாத்திஹா',
          note: '',
          addedLabel: 'நேற்று',
          createdAt: 9_000,
        },
        {
          // Invalid surahId
          id: 'bad',
          surahId: 115,
          ayahNumber: 1,
          surahName: 'Bad',
          note: '',
          addedLabel: 'இன்று',
        },
      ]),
    );

    expect(parsed).toHaveLength(2);
    expect(parsed[0]?.id).toBe('bookmark-1-1');
    expect(parsed[1]?.id).toBe('bookmark-2-255');
    expect(parsed[1]?.note.length).toBe(BOOKMARK_NOTE_MAX_LENGTH);
  });

  test('formats Tamil relative bookmark dates accurately', () => {
    const now = new Date('2027-01-10T12:00:00+05:30').getTime();
    expect(formatBookmarkDateTamil({ addedLabel: 'x', createdAt: now }, now)).toBe('இன்று');
    expect(
      formatBookmarkDateTamil({ addedLabel: 'x', createdAt: now - 86_400_000 }, now),
    ).toBe('நேற்று');
    expect(
      formatBookmarkDateTamil({ addedLabel: 'x', createdAt: now - 3 * 86_400_000 }, now),
    ).toBe('3 நாட்களுக்கு முன்');
    expect(
      formatBookmarkDateTamil({ addedLabel: 'x', createdAt: now - 10 * 86_400_000 }, now),
    ).toBe('31/12/2026');
    expect(formatBookmarkDateTamil({ addedLabel: 'நேற்று' }, now)).toBe('நேற்று');
  });
});
