import {
  DEFAULT_PRAYER_OFFSETS,
  DEFAULT_STORED_PRAYER_SETTINGS,
  clampPrayerOffset,
  parsePrayerSettings,
} from '../../../services/storage/preferenceSchema';
import {
  computeDailyPrayerSchedule,
  computeMonthlyPrayerSchedule,
  computeNextPrayer,
  computeQiblaBearing,
  formatCountdownTamil,
  formatOffsetBadge,
  formatOffsetDurationTamil,
  getCompassDirectionLabel,
} from '../prayerCalculator';

describe('prayerCalculator', () => {
  test('matches Colachel Nov 1, 2026 Karachi/Shafi mockup timings within ±1 min', () => {
    // Use midday IST so the calendar date stays 2026-11-01 on UTC CI runners too.
    const date = new Date('2026-11-01T12:00:00+05:30');
    const schedule = computeDailyPrayerSchedule(
      8.1744,
      77.2564,
      date,
      'karachi',
      'shafi',
      DEFAULT_PRAYER_OFFSETS,
    );

    const diffMinutes = (actual: Date, expectedHour: number, expectedMin: number) => {
      const hh = String(expectedHour).padStart(2, '0');
      const mm = String(expectedMin).padStart(2, '0');
      const target = new Date(`2026-11-01T${hh}:${mm}:00+05:30`).getTime();
      return Math.abs(Math.round((actual.getTime() - target) / 60_000));
    };

    expect(diffMinutes(schedule.times.fajr, 4, 58)).toBeLessThanOrEqual(1);
    expect(diffMinutes(schedule.times.dhuhr, 12, 6)).toBeLessThanOrEqual(1);
    expect(diffMinutes(schedule.times.asr, 15, 26)).toBeLessThanOrEqual(1);
    expect(diffMinutes(schedule.times.maghrib, 17, 59)).toBeLessThanOrEqual(1);
    expect(diffMinutes(schedule.times.isha, 19, 11)).toBeLessThanOrEqual(1);
  });

  test('applies positive and negative per-prayer minute adjustments', () => {
    const date = new Date(2026, 10, 1);
    const base = computeDailyPrayerSchedule(
      8.1744,
      77.2564,
      date,
      'karachi',
      'shafi',
      DEFAULT_PRAYER_OFFSETS,
    );
    const adjusted = computeDailyPrayerSchedule(
      8.1744,
      77.2564,
      date,
      'karachi',
      'shafi',
      { fajr: 3, dhuhr: 0, asr: -2, maghrib: -1, isha: 5 },
    );

    expect(
      Math.round((adjusted.times.fajr.getTime() - base.times.fajr.getTime()) / 60_000),
    ).toBe(3);
    expect(
      Math.round((adjusted.times.asr.getTime() - base.times.asr.getTime()) / 60_000),
    ).toBe(-2);
    expect(
      Math.round(
        (adjusted.times.maghrib.getTime() - base.times.maghrib.getTime()) / 60_000,
      ),
    ).toBe(-1);
    expect(
      Math.round((adjusted.times.isha.getTime() - base.times.isha.getTime()) / 60_000),
    ).toBe(5);
  });

  test('rolls over to tomorrow Fajr after today Isha', () => {
    const lateNight = new Date('2026-11-01T22:30:00+05:30');
    const next = computeNextPrayer(DEFAULT_STORED_PRAYER_SETTINGS, lateNight);
    expect(next.isTomorrow).toBe(true);
    expect(next.prayer.id).toBe('fajr');
    expect(next.minutesRemaining).toBeGreaterThan(300);
  });

  test('computes complete monthly schedule for November (30 days) and February leap year (29 days)', () => {
    expect(
      computeMonthlyPrayerSchedule(DEFAULT_STORED_PRAYER_SETTINGS, 2026, 10),
    ).toHaveLength(30);
    expect(
      computeMonthlyPrayerSchedule(DEFAULT_STORED_PRAYER_SETTINGS, 2024, 1),
    ).toHaveLength(29);
  });

  test('computes exact Colachel Qibla bearing 294.4 WNW', () => {
    const bearing = computeQiblaBearing(8.1744, 77.2564);
    expect(bearing).toBeCloseTo(294.4, 1);
    expect(getCompassDirectionLabel(bearing).code).toBe('WNW');
  });

  test('formats Tamil countdown strings cleanly', () => {
    expect(formatCountdownTamil(48)).toBe('இன்னும் 48 நிமிடம்');
    expect(formatCountdownTamil(60)).toBe('இன்னும் 1 மணி');
    expect(formatCountdownTamil(95)).toBe('இன்னும் 1 மணி 35 நிமிடம்');
  });

  test('formats compact and long prayer offset labels', () => {
    expect(formatOffsetBadge(0)).toBe('0');
    expect(formatOffsetBadge(2)).toBe('+2');
    expect(formatOffsetBadge(-60)).toBe('-1h');
    expect(formatOffsetBadge(75)).toBe('+1:15');
    expect(formatOffsetDurationTamil(0)).toBe('0 நிமி');
    expect(formatOffsetDurationTamil(2)).toBe('+2 நிமி');
    expect(formatOffsetDurationTamil(60)).toBe('+1 மணி');
    expect(formatOffsetDurationTamil(-75)).toBe('-1 மணி 15 நிமி');
  });
});

describe('prayer preference schema validation', () => {
  test('clamps prayer offsets into [-180, +180]', () => {
    expect(clampPrayerOffset(99)).toBe(99);
    expect(clampPrayerOffset(240)).toBe(180);
    expect(clampPrayerOffset(-250)).toBe(-180);
    expect(clampPrayerOffset(Number.NaN)).toBe(0);
    expect(clampPrayerOffset(2.6)).toBe(3);
  });

  test('falls back safely on corrupt or missing JSON', () => {
    expect(parsePrayerSettings(undefined)).toEqual(DEFAULT_STORED_PRAYER_SETTINGS);
    expect(parsePrayerSettings('{bad json')).toEqual(DEFAULT_STORED_PRAYER_SETTINGS);
  });

  test('preserves valid custom location, method, madhab, and offsets', () => {
    const raw = JSON.stringify({
      location: {
        id: 'chennai',
        nameTamil: 'சென்னை',
        nameLatin: 'Chennai',
        districtTamil: 'சென்னை, தமிழ்நாடு',
        latitude: 13.0827,
        longitude: 80.2707,
        source: 'preset',
      },
      method: 'mwl',
      madhab: 'hanafi',
      offsets: { fajr: 2, dhuhr: 0, asr: -1, maghrib: -1, isha: 4 },
    });

    expect(parsePrayerSettings(raw)).toEqual({
      location: {
        id: 'chennai',
        nameTamil: 'சென்னை',
        nameLatin: 'Chennai',
        districtTamil: 'சென்னை, தமிழ்நாடு',
        latitude: 13.0827,
        longitude: 80.2707,
        source: 'preset',
      },
      method: 'mwl',
      madhab: 'hanafi',
      offsets: { fajr: 2, dhuhr: 0, asr: -1, maghrib: -1, isha: 4 },
    });
  });
});
