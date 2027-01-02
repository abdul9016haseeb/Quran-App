import {
  CalculationMethod,
  Coordinates,
  Madhab,
  PrayerTimes,
  Qibla,
  type CalculationParameters,
} from 'adhan';

import type {
  AsrMadhabId,
  PrayerCalculationMethodId,
  PrayerOffsets,
  StoredPrayerSettings,
} from '../../services/storage/preferenceSchema';
import type { MonthlyPrayerRow, PrayerTime } from '../../types/content';

export type PrayerId = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export interface CalculationMethodMeta {
  id: PrayerCalculationMethodId;
  labelTamil: string;
  shortLabel: string;
}

export const CALCULATION_METHOD_OPTIONS: readonly CalculationMethodMeta[] = [
  { id: 'karachi', labelTamil: 'கராச்சி (18° / 18°)', shortLabel: 'Karachi' },
  { id: 'mwl', labelTamil: 'முஸ்லிம் உலக லீக் (18° / 17°)', shortLabel: 'MWL' },
  { id: 'umm_al_qura', labelTamil: 'உம்முல் குரா (மக்கா)', shortLabel: 'Makkah' },
  { id: 'egyptian', labelTamil: 'எகிப்து (19.5° / 17.5°)', shortLabel: 'Egypt' },
  { id: 'singapore', labelTamil: 'சிங்கப்பூர் (20° / 18°)', shortLabel: 'Singapore' },
  { id: 'isna', labelTamil: 'ISNA (15° / 15°)', shortLabel: 'ISNA' },
];

export const ASR_MADHAB_OPTIONS: readonly {
  id: AsrMadhabId;
  labelTamil: string;
}[] = [
  { id: 'shafi', labelTamil: 'ஷாஃபிஈ' },
  { id: 'hanafi', labelTamil: 'ஹனஃபி' },
];

export const PRAYER_META: readonly {
  id: PrayerId;
  nameTamil: string;
  nameArabic: string;
  icon: PrayerTime['icon'];
}[] = [
  { id: 'fajr', nameTamil: 'ஃபஜ்ர்', nameArabic: 'الفجر', icon: 'moon-outline' },
  { id: 'dhuhr', nameTamil: 'லுஹர்', nameArabic: 'الظهر', icon: 'sunny' },
  { id: 'asr', nameTamil: 'அஸ்ர்', nameArabic: 'العصر', icon: 'partly-sunny' },
  { id: 'maghrib', nameTamil: 'மக்ரிப்', nameArabic: 'المغرب', icon: 'cloudy-night' },
  { id: 'isha', nameTamil: 'இஷா', nameArabic: 'العشاء', icon: 'moon' },
];

const WEEKDAYS_SHORT = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;

export const TAMIL_MONTHS: readonly string[] = [
  'ஜனவரி',
  'பிப்ரவரி',
  'மார்ச்',
  'ஏப்ரல்',
  'மே',
  'ஜூன்',
  'ஜூலை',
  'ஆகஸ்ட்',
  'செப்டம்பர்',
  'அக்டோபர்',
  'நவம்பர்',
  'டிசம்பர்',
];

export function getCalculationParameters(
  method: PrayerCalculationMethodId,
  madhab: AsrMadhabId,
): CalculationParameters {
  let params: CalculationParameters;
  switch (method) {
    case 'mwl':
      params = CalculationMethod.MuslimWorldLeague();
      break;
    case 'umm_al_qura':
      params = CalculationMethod.UmmAlQura();
      break;
    case 'egyptian':
      params = CalculationMethod.Egyptian();
      break;
    case 'singapore':
      params = CalculationMethod.Singapore();
      break;
    case 'isna':
      params = CalculationMethod.NorthAmerica();
      break;
    case 'karachi':
    default:
      params = CalculationMethod.Karachi();
      break;
  }
  params.madhab = madhab === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  return params;
}

export function getMethodLabel(method: PrayerCalculationMethodId): string {
  const match = CALCULATION_METHOD_OPTIONS.find((item) => item.id === method);
  return match ? match.shortLabel : 'Karachi';
}

export function getMadhabLabelTamil(madhab: AsrMadhabId): string {
  return madhab === 'hanafi' ? 'ஹனஃபி' : 'ஷாஃபிஈ';
}

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

/** Formats a Date as 12-hour clock with AM/PM (e.g. "05:00 AM", "12:07 PM"). */
export function formatPrayerTime12h(date: Date): string {
  const hours = date.getHours();
  const displayHour = String(hours % 12 === 0 ? 12 : hours % 12).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const meridiem = hours < 12 ? 'AM' : 'PM';
  return `${displayHour}:${minutes} ${meridiem}`;
}

/** Formats a Date as compact 12-hour clock without AM/PM (for monthly grid). */
export function formatCompactTime(date: Date): string {
  const hours = date.getHours();
  const displayHour = String(hours % 12 === 0 ? 12 : hours % 12).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${displayHour}:${minutes}`;
}

/** Formats remaining minutes into concise Tamil countdown copy. */
export function formatCountdownTamil(minutesRemaining: number): string {
  const total = Math.max(1, Math.round(minutesRemaining));
  const hrs = Math.floor(total / 60);
  const mins = total % 60;
  if (hrs === 0) {
    return `இன்னும் ${mins} நிமிடம்`;
  }
  if (mins === 0) {
    return `இன்னும் ${hrs} மணி`;
  }
  return `இன்னும் ${hrs} மணி ${mins} நிமிடம்`;
}

export interface ComputedDaySchedule {
  rows: PrayerTime[];
  times: Record<PrayerId, Date>;
}

const DAILY_SCHEDULE_CACHE_LIMIT = 8;
const dailyScheduleCache = new Map<string, ComputedDaySchedule>();

/** Computes all five prayers for one local calendar date with user offsets applied. */
export function computeDailyPrayerSchedule(
  latitude: number,
  longitude: number,
  date: Date,
  method: PrayerCalculationMethodId,
  madhab: AsrMadhabId,
  offsets: PrayerOffsets,
): ComputedDaySchedule {
  const dayKey = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  const cacheKey = `${dayKey}|${latitude}|${longitude}|${method}|${madhab}|${offsets.fajr},${offsets.dhuhr},${offsets.asr},${offsets.maghrib},${offsets.isha}`;
  const cached = dailyScheduleCache.get(cacheKey);
  if (cached) return cached;

  const coordinates = new Coordinates(latitude, longitude);
  const params = getCalculationParameters(method, madhab);
  const raw = new PrayerTimes(
    coordinates,
    new Date(date.getFullYear(), date.getMonth(), date.getDate()),
    params,
  );

  const times: Record<PrayerId, Date> = {
    fajr: addMinutes(raw.fajr, offsets.fajr),
    dhuhr: addMinutes(raw.dhuhr, offsets.dhuhr),
    asr: addMinutes(raw.asr, offsets.asr),
    maghrib: addMinutes(raw.maghrib, offsets.maghrib),
    isha: addMinutes(raw.isha, offsets.isha),
  };

  const rows: PrayerTime[] = PRAYER_META.map((meta) => ({
    id: meta.id,
    nameTamil: meta.nameTamil,
    nameArabic: meta.nameArabic,
    time: formatPrayerTime12h(times[meta.id]),
    icon: meta.icon,
  }));

  const schedule: ComputedDaySchedule = { rows, times };
  if (dailyScheduleCache.size >= DAILY_SCHEDULE_CACHE_LIMIT) {
    const oldestKey = dailyScheduleCache.keys().next().value;
    if (oldestKey !== undefined) {
      dailyScheduleCache.delete(oldestKey);
    }
  }
  dailyScheduleCache.set(cacheKey, schedule);
  return schedule;
}

export interface NextPrayerSummary {
  index: number;
  prayer: PrayerTime;
  time: Date;
  minutesRemaining: number;
  isTomorrow: boolean;
}

/**
 * Determines the upcoming prayer relative to `now`, rolling over cleanly to
 * tomorrow's Fajr after today's Isha has passed.
 */
export function computeNextPrayer(
  settings: StoredPrayerSettings,
  now: Date,
): NextPrayerSummary {
  const today = computeDailyPrayerSchedule(
    settings.location.latitude,
    settings.location.longitude,
    now,
    settings.method,
    settings.madhab,
    settings.offsets,
  );

  const nowMs = now.getTime();
  for (let i = 0; i < PRAYER_META.length; i += 1) {
    const meta = PRAYER_META[i];
    const row = today.rows[i];
    if (!meta || !row) continue;
    const prayerDate = today.times[meta.id];
    if (prayerDate.getTime() > nowMs) {
      return {
        index: i,
        prayer: row,
        time: prayerDate,
        minutesRemaining: Math.ceil((prayerDate.getTime() - nowMs) / 60_000),
        isTomorrow: false,
      };
    }
  }

  const tomorrowDate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
  );
  const tomorrow = computeDailyPrayerSchedule(
    settings.location.latitude,
    settings.location.longitude,
    tomorrowDate,
    settings.method,
    settings.madhab,
    settings.offsets,
  );
  const fajrDate = tomorrow.times.fajr;
  const fajrRow = tomorrow.rows[0] ?? {
    id: 'fajr',
    nameTamil: 'ஃபஜ்ர்',
    nameArabic: 'الفجر',
    time: formatPrayerTime12h(fajrDate),
    icon: 'moon-outline' as const,
  };

  return {
    index: 0,
    prayer: fajrRow,
    time: fajrDate,
    minutesRemaining: Math.ceil((fajrDate.getTime() - nowMs) / 60_000),
    isTomorrow: true,
  };
}

/** Computes a complete monthly timetable (28–31 days) locally in a few milliseconds. */
export function computeMonthlyPrayerSchedule(
  settings: StoredPrayerSettings,
  year: number,
  monthIndex: number,
): MonthlyPrayerRow[] {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const rows: MonthlyPrayerRow[] = [];

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, monthIndex, day);
    const schedule = computeDailyPrayerSchedule(
      settings.location.latitude,
      settings.location.longitude,
      date,
      settings.method,
      settings.madhab,
      settings.offsets,
    );
    const weekday = WEEKDAYS_SHORT[date.getDay()] ?? 'SUN';
    rows.push({
      day,
      weekday,
      fajr: formatCompactTime(schedule.times.fajr),
      dhuhr: formatCompactTime(schedule.times.dhuhr),
      asr: formatCompactTime(schedule.times.asr),
      maghrib: formatCompactTime(schedule.times.maghrib),
      isha: formatCompactTime(schedule.times.isha),
    });
  }

  return rows;
}

/** Computes the exact Qibla bearing in degrees clockwise from true north. */
export function computeQiblaBearing(latitude: number, longitude: number): number {
  const coords = new Coordinates(latitude, longitude);
  const bearing = Qibla(coords);
  return Math.round(bearing * 10) / 10;
}

export function getCompassDirectionLabel(bearing: number): {
  code: string;
  tamil: string;
} {
  const normalized = ((bearing % 360) + 360) % 360;
  const dirs = [
    { code: 'N', tamil: 'வடக்கு' },
    { code: 'NNE', tamil: 'வட வடகிழக்கு' },
    { code: 'NE', tamil: 'வடகிழக்கு' },
    { code: 'ENE', tamil: 'கிழ வடகிழக்கு' },
    { code: 'E', tamil: 'கிழக்கு' },
    { code: 'ESE', tamil: 'கிழ தென்கிழக்கு' },
    { code: 'SE', tamil: 'தென்கிழக்கு' },
    { code: 'SSE', tamil: 'தென் தென்கிழக்கு' },
    { code: 'S', tamil: 'தெற்கு' },
    { code: 'SSW', tamil: 'தென் தென்மேற்கு' },
    { code: 'SW', tamil: 'தென்மேற்கு' },
    { code: 'WSW', tamil: 'மேற் தென்மேற்கு' },
    { code: 'W', tamil: 'மேற்கு' },
    { code: 'WNW', tamil: 'வடமேற்கு' },
    { code: 'NW', tamil: 'வடமேற்கு' },
    { code: 'NNW', tamil: 'வட வடமேற்கு' },
  ] as const;
  const index = Math.round(normalized / 22.5) % 16;
  return dirs[index] ?? { code: 'WNW', tamil: 'வடமேற்கு' };
}

export function formatOffsetBadge(minutes: number): string {
  if (minutes === 0) return '0';
  const sign = minutes > 0 ? '+' : '-';
  const abs = Math.abs(minutes);
  if (abs < 60) {
    return `${sign}${abs}`;
  }
  const hrs = Math.floor(abs / 60);
  const mins = abs % 60;
  return mins === 0
    ? `${sign}${hrs}h`
    : `${sign}${hrs}:${String(mins).padStart(2, '0')}`;
}

export function formatOffsetDurationTamil(minutes: number): string {
  if (minutes === 0) return '0 நிமி';
  const sign = minutes > 0 ? '+' : '-';
  const abs = Math.abs(minutes);
  if (abs < 60) {
    return `${sign}${abs} நிமி`;
  }
  const hrs = Math.floor(abs / 60);
  const mins = abs % 60;
  if (mins === 0) {
    return `${sign}${hrs} மணி`;
  }
  return `${sign}${hrs} மணி ${mins} நிமி`;
}

export function hasAnyPrayerOffset(offsets: PrayerOffsets): boolean {
  return (
    offsets.fajr !== 0 ||
    offsets.dhuhr !== 0 ||
    offsets.asr !== 0 ||
    offsets.maghrib !== 0 ||
    offsets.isha !== 0
  );
}
