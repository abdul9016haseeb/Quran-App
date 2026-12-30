import {
  ARABIC_FONT_SIZE_KEY,
  ARABIC_FONT_SIZE_MAX,
  ARABIC_FONT_SIZE_MIN,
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
    });

    const corrupt = new Map<string, string>([
      [THEME_PREFERENCE_KEY, 'invalid'],
      [ARABIC_FONT_SIZE_KEY, 'nope'],
      [TAMIL_FONT_SIZE_KEY, '42'],
      [READING_MODE_KEY, 'invalid'],
      [RECITER_ID_KEY, '  '],
      [RECITATION_SETTINGS_KEY, '{not-json'],
    ]);

    expect(parseStoredPreferences(corrupt)).toEqual({
      themePreference: 'system',
      arabicFontSize: DEFAULT_ARABIC_FONT_SIZE,
      tamilFontSize: 26,
      readingMode: DEFAULT_READING_MODE,
      reciterId: null,
      recitationSettings: DEFAULT_STORED_RECITATION_SETTINGS,
      prayerSettings: DEFAULT_STORED_PRAYER_SETTINGS,
    });

    expect(parseRecitationSettings(undefined)).toEqual(
      DEFAULT_STORED_RECITATION_SETTINGS,
    );

    expect(ARABIC_FONT_SIZE_MIN).toBe(22);
  });
});
