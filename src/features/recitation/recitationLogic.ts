/**
 * Pure helpers and shared display models for the Tarteel-inspired recitation,
 * Hifz memorisation, mistake-review, and voice-search UI.
 *
 * Strict honesty boundary:
 * - Demo helpers produce clearly labelled visual preview data only.
 * - Real-engine mapping (`decoderHypothesisToMistakeCards`) only exposes what
 *   the on-device TajweedFormer CTC decoder actually reports (`sdkWordIndex`,
 *   edit operation counts, and acoustic timestamps). It never invents recited
 *   Arabic words, Tajweed verdicts, or calibrated accuracy scores.
 */

import type { WholeTakeAnalysisResult } from '../../../modules/tajweed-engine/src';

export type RecitationMode = 'mic' | 'demo';
export type RecitationPhase = 'idle' | 'listening' | 'paused' | 'completed';
export type MistakeCategory = 'incorrect' | 'missed' | 'extra';
export type MistakeSource = 'demo' | 'decoder';

export interface RecitationMistakeItem {
  id: string;
  surahId: number;
  ayahNumber: number;
  category: MistakeCategory;
  source: MistakeSource;
  /** Word index inside the displayed Arabic ayah when known (0-based). */
  wordIndex?: number;
  /** SDK reference word index (for decoder diagnostics only). */
  sdkWordIndex?: number;
  /** Expected ayah Arabic text (from offline DB) when shown in a card. */
  expectedText?: string;
  /** Only populated for labelled UI demos; never fabricated for real audio. */
  recitedText?: string;
  /** Honest diagnostic summary for real CTC decoder diffs. */
  diagnosticDetail?: string;
  firstMs?: number | null;
  lastMs?: number | null;
  hidden?: boolean;
}

export interface RecitationSessionRecord {
  id: string;
  surahId: number;
  surahNameTamil: string;
  startAyah: number;
  endAyah: number;
  startedAtLabel: string;
  durationSec: number;
  source: MistakeSource;
  recordId?: string;
  takeKey?: string;
  sessionId?: string | null;
  exactMatch?: boolean;
  ambiguousAlignment?: boolean;
  editDistance?: number;
  mistakes: RecitationMistakeItem[];
}

export interface RecitationSettings {
  detectMistakes: boolean;
  /** Exposed per Tarteel's UI; clearly disclosed as unsupported on-device. */
  detectTashkeel: boolean;
  hideVersesOnStart: boolean;
  autoStopOnSilence: boolean;
  showTamilTranslation: boolean;
}

export const DEFAULT_RECITATION_SETTINGS: RecitationSettings = {
  detectMistakes: true,
  detectTashkeel: false,
  hideVersesOnStart: false,
  autoStopOnSilence: true,
  showTamilTranslation: true,
};

export const DEMO_WORD_MIN_DURATION_MS = 600;
export const DEMO_WORD_MAX_DURATION_MS = 1500;

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/** Converts ASCII digits into Arabic-Indic digits for Mushaf ayah medallions. */
export function toArabicIndicDigits(value: number): string {
  return String(Math.max(0, Math.floor(value)))
    .split('')
    .map((ch) => {
      const idx = ch.charCodeAt(0) - 48;
      return idx >= 0 && idx <= 9 ? (ARABIC_INDIC_DIGITS[idx] ?? ch) : ch;
    })
    .join('');
}

/** Formats elapsed seconds as `MM:SS` for the Tarteel-style timer pill. */
export function formatRecitationTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/** Splits an Arabic ayah into display words without dropping any marks. */
export function splitArabicWords(text: string): string[] {
  return text
    .trim()
    .split(/\s+/u)
    .filter((word) => word.length > 0);
}

/**
 * Gives longer words a proportionally longer demo slot while keeping the
 * prototype pace readable on screen.
 */
export function demoWordDurationMs(word: string): number {
  const codePointLength = Array.from(word).length;
  const duration = 480 + codePointLength * 36;
  return Math.min(
    DEMO_WORD_MAX_DURATION_MS,
    Math.max(DEMO_WORD_MIN_DURATION_MS, duration),
  );
}

/** Maps a mistake category to its Tamil display label. */
export function getMistakeCategoryLabel(category: MistakeCategory): string {
  switch (category) {
    case 'incorrect':
      return 'தவறான சொல்';
    case 'missed':
      return 'விடுபட்ட சொல்';
    case 'extra':
      return 'கூடுதல் சொல்';
  }
}

/**
 * Returns one deterministic UI-demo mistake card built strictly from the
 * actual ayah text so Tarteel's "Expected vs Recited" layout can be previewed
 * without inventing Quranic verses or claiming AI detection.
 */
export function buildDemoMistakePreview(
  surahId: number,
  ayahNumber: number,
  ayahArabic: string,
): RecitationMistakeItem[] {
  const words = splitArabicWords(ayahArabic);
  if (words.length < 2) {
    return [];
  }
  const targetIndex = Math.min(1, words.length - 1);
  return [
    {
      id: `demo-${surahId}-${ayahNumber}-${targetIndex}`,
      surahId,
      ayahNumber,
      category: 'incorrect',
      source: 'demo',
      wordIndex: targetIndex,
      expectedText: ayahArabic,
      recitedText: words
        .filter((_, idx) => idx !== targetIndex)
        .join(' '),
    },
  ];
}

/**
 * Converts a real TajweedFormer `decoderHypothesis` result into honest
 * diagnostic cards without fabricating Arabic recited text.
 */
export function decoderHypothesisToMistakeCards(
  result: WholeTakeAnalysisResult,
  ayahArabic: string,
): RecitationMistakeItem[] {
  const hyp = result.decoderHypothesis;
  if (!hyp || hyp.exactMatch) {
    return [];
  }
  const items: RecitationMistakeItem[] = [];
  for (const wd of hyp.changedWords) {
    let category: MistakeCategory = 'incorrect';
    if (wd.omissions > 0 && wd.substitutions === 0 && wd.insertions === 0) {
      category = 'missed';
    } else if (
      wd.insertions > 0 &&
      wd.substitutions === 0 &&
      wd.omissions === 0
    ) {
      category = 'extra';
    }
    const timeRange =
      wd.firstMs != null && wd.lastMs != null
        ? `${wd.firstMs}–${wd.lastMs}ms`
        : 'நேரம் இல்லை';
    items.push({
      id: `dec-${result.recordId}-w${wd.sdkWordIndex}`,
      surahId: result.surah,
      ayahNumber: result.ayah,
      category,
      source: 'decoder',
      sdkWordIndex: wd.sdkWordIndex,
      expectedText: ayahArabic,
      diagnosticDetail: `SDK சொல் #${wd.sdkWordIndex} · S=${wd.substitutions} O=${wd.omissions} I=${wd.insertions} · ${timeRange}`,
      firstMs: wd.firstMs,
      lastMs: wd.lastMs,
    });
  }
  if (items.length === 0 && hyp.leadingInsertions > 0) {
    items.push({
      id: `dec-${result.recordId}-leading`,
      surahId: result.surah,
      ayahNumber: result.ayah,
      category: 'extra',
      source: 'decoder',
      expectedText: ayahArabic,
      diagnosticDetail: `தொடக்க கூடுதல் ஒலி அலகுகள்: ${hyp.leadingInsertions}`,
    });
  }
  return items;
}

/**
 * Formats the local wall-clock time for in-memory session history headers
 * (e.g., `12:18 PM`).
 */
export function formatSessionTimestamp(date: Date = new Date()): string {
  const hours = date.getHours();
  const mins = String(date.getMinutes()).padStart(2, '0');
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHour}:${mins} ${period}`;
}

/**
 * Builds the `Surah` range header label used in Tarteel's Mistake History sheet.
 */
export function formatSessionRangeLabel(
  surahNameTamil: string,
  startAyah: number,
  endAyah: number,
): string {
  return `${surahNameTamil} — ${startAyah} → ${surahNameTamil} — ${endAyah}`;
}
