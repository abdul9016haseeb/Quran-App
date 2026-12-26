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

export interface ReferenceWordUnits {
  index: number;
  units: readonly number[];
}

export type LiveMatchStatus =
  | 'idle'
  | 'tracking'
  | 'ayah_complete'
  | 'mismatch'
  | 'unaligned_word_count';

export interface LiveTokenMatchResult {
  status: LiveMatchStatus;
  totalRefUnits: number;
  matchedUnits: number;
  decodedAcousticUnits: number;
  matchedWordCount: number;
  activeWordIndex: number | null;
  mismatchWordIndex: number | null;
  extraUnitsAfterAyah: number;
  wordCountAligned: boolean;
}

/**
 * Verified TajweedFormer v4 token IDs (`ai/quranlab/tajweedformer/v4_tokens.txt`):
 * - `0`: `<blk>` (CTC blank)
 * - `1`: `|` (word separator)
 * - `2`: `ء` (hamza / glottal stop)
 * - `31`: `a` (fatha), `32`: `i` (kasra), `33`: `u` (damma)
 */
const HAMZA_TOKEN_ID = 2;
const SHORT_VOWEL_IDS: ReadonlySet<number> = new Set([31, 32, 33]);

export interface LiveMatchOptions {
  /**
   * Allows soft/crisp *hamzat al-wasl* onset at ayah start only:
   * - Reference `[ء, a/i/u]` matches spoken `[a/i/u]` (soft onset after pause).
   * - Reference `[a/i/u]` matches spoken `[ء, a/i/u]` (crisp ibtida' glottal onset).
   * Never relaxes intra-ayah *hamzat al-qat'*.
   */
  allowOptionalOpeningHamza?: boolean;
}

/**
 * Pure, strictly monotonic live matcher between settled CTC decoder token IDs
 * and an ayah's authoritative SDK reference words (`inspectReferenceAyah`).
 *
 * Honesty guarantees:
 * - Filters out blank/word-bar IDs only; preserves repeated acoustic units.
 * - Never advances past a mismatch (zero fake progress).
 * - Never guesses Mushaf word slots when SDK word count differs from displayed
 *   whitespace-split Arabic word count (`wordCountAligned: false`).
 */
export function matchLiveTokensToReference(
  referenceWords: readonly ReferenceWordUnits[],
  decodedTokenIds: readonly number[],
  mushafWordCount: number,
  blankTokenId = 0,
  wordBarTokenId = 1,
  options?: LiveMatchOptions,
): LiveTokenMatchResult & { decodedUnitsConsumed: number } {
  const flatRef: { wordPos: number; unitId: number }[] = [];
  const wordEndOffsets: number[] = [];

  for (let wordPos = 0; wordPos < referenceWords.length; wordPos += 1) {
    const word = referenceWords[wordPos];
    if (!word) continue;
    for (const unitId of word.units) {
      if (unitId === blankTokenId || unitId === wordBarTokenId) continue;
      flatRef.push({ wordPos, unitId });
    }
    wordEndOffsets.push(flatRef.length);
  }

  const acousticDecoded: number[] = [];
  for (const tokenId of decodedTokenIds) {
    if (tokenId === blankTokenId || tokenId === wordBarTokenId) continue;
    acousticDecoded.push(tokenId);
  }

  const totalRefUnits = flatRef.length;
  const wordCountAligned =
    referenceWords.length > 0 && referenceWords.length === mushafWordCount;

  if (totalRefUnits === 0 || acousticDecoded.length === 0) {
    return {
      status: wordCountAligned || referenceWords.length === 0
        ? 'idle'
        : 'unaligned_word_count',
      totalRefUnits,
      matchedUnits: 0,
      decodedAcousticUnits: acousticDecoded.length,
      matchedWordCount: 0,
      activeWordIndex: null,
      mismatchWordIndex: null,
      extraUnitsAfterAyah: 0,
      wordCountAligned,
      decodedUnitsConsumed: 0,
    };
  }

  let refCursor = 0;
  let decCursor = 0;
  let mismatchWordIndex: number | null = null;

  // Ayah-start *hamzat al-wasl* onset tolerance (soft vowel vs crisp glottal stop).
  if (options?.allowOptionalOpeningHamza && totalRefUnits >= 2) {
    const ref0 = flatRef[0]?.unitId;
    const ref1 = flatRef[1]?.unitId;
    const dec0 = acousticDecoded[0];
    const dec1 = acousticDecoded[1];
    if (
      ref0 === HAMZA_TOKEN_ID &&
      ref1 != null &&
      SHORT_VOWEL_IDS.has(ref1) &&
      dec0 === ref1
    ) {
      // Soft onset: speaker started directly on the vowel without a glottal stop.
      refCursor = 1;
    } else if (
      dec0 === HAMZA_TOKEN_ID &&
      ref0 != null &&
      SHORT_VOWEL_IDS.has(ref0) &&
      dec1 === ref0
    ) {
      // Crisp ibtida' onset: speaker pronounced a glottal stop before the opening vowel.
      decCursor = 1;
    }
  }

  while (refCursor < totalRefUnits && decCursor < acousticDecoded.length) {
    const refEntry = flatRef[refCursor];
    const decUnit = acousticDecoded[decCursor];
    if (!refEntry || decUnit == null || refEntry.unitId !== decUnit) {
      mismatchWordIndex = refEntry ? refEntry.wordPos : null;
      break;
    }
    refCursor += 1;
    decCursor += 1;
  }

  const matchedUnits = refCursor;

  let matchedWordCount = 0;
  for (let w = 0; w < wordEndOffsets.length; w += 1) {
    const endOffset = wordEndOffsets[w] ?? 0;
    if (endOffset > 0 && matchedUnits >= endOffset) {
      matchedWordCount = w + 1;
    } else {
      break;
    }
  }

  const isComplete = matchedUnits >= totalRefUnits;
  const extraUnitsAfterAyah = isComplete
    ? Math.max(0, acousticDecoded.length - decCursor)
    : 0;
  const activeWordIndex =
    !isComplete && matchedUnits < totalRefUnits
      ? (flatRef[matchedUnits]?.wordPos ?? null)
      : null;

  let status: LiveMatchStatus = 'tracking';
  if (isComplete) {
    status = 'ayah_complete';
  } else if (mismatchWordIndex != null) {
    status = 'mismatch';
  } else if (!wordCountAligned) {
    status = 'unaligned_word_count';
  }

  return {
    status,
    totalRefUnits,
    matchedUnits,
    decodedAcousticUnits: acousticDecoded.length,
    matchedWordCount: wordCountAligned ? matchedWordCount : 0,
    activeWordIndex: wordCountAligned ? activeWordIndex : null,
    mismatchWordIndex: wordCountAligned ? mismatchWordIndex : null,
    extraUnitsAfterAyah,
    wordCountAligned,
    decodedUnitsConsumed: decCursor,
  };
}

export interface ContinuousAyahRef {
  ayahNumber: number;
  mushafWordCount: number;
  referenceWords: readonly ReferenceWordUnits[];
}

export interface ContinuousStreamMatchResult {
  /** Offset (0-based) into `ayahRefs` for the ayah currently being recited. */
  activeOffset: number;
  /** Ayah numbers whose full acoustic unit sequences matched consecutively. */
  completedAyahNumbers: number[];
  /** Match details for the currently active ayah. */
  activeMatch: LiveTokenMatchResult;
  /** True when every loaded ayah in `ayahRefs` matched completely. */
  allLoadedComplete: boolean;
}

function getBoundaryUnit(
  referenceWords: readonly ReferenceWordUnits[],
  edge: 'first' | 'last',
  blankTokenId: number,
  wordBarTokenId: number,
): number | null {
  const words = edge === 'first' ? referenceWords : [...referenceWords].reverse();
  for (const word of words) {
    const units = edge === 'first' ? word.units : [...word.units].reverse();
    for (const unitId of units) {
      if (unitId === blankTokenId || unitId === wordBarTokenId) continue;
      return unitId;
    }
  }
  return null;
}

function getOpeningUnits(
  referenceWords: readonly ReferenceWordUnits[],
  blankTokenId: number,
  wordBarTokenId: number,
): number[] {
  const out: number[] = [];
  for (const word of referenceWords) {
    for (const unitId of word.units) {
      if (unitId === blankTokenId || unitId === wordBarTokenId) continue;
      out.push(unitId);
      if (out.length >= 2) return out;
    }
  }
  return out;
}

function matchesAyahStartToken(
  opening: readonly number[],
  decodedAt: number | undefined,
  decodedNext: number | undefined,
): boolean {
  if (decodedAt == null || opening.length === 0) return false;
  const ref0 = opening[0];
  const ref1 = opening[1];
  if (decodedAt === ref0) return true;
  // Soft *hamzat al-wasl* onset: ref `[ء, a/i/u]` matched by spoken `[a/i/u]`.
  if (
    ref0 === HAMZA_TOKEN_ID &&
    ref1 != null &&
    SHORT_VOWEL_IDS.has(ref1) &&
    decodedAt === ref1
  ) {
    return true;
  }
  // Crisp *ibtida'* glottal onset: ref `[a/i/u]` matched by spoken `[ء, a/i/u]`.
  if (
    decodedAt === HAMZA_TOKEN_ID &&
    ref0 != null &&
    SHORT_VOWEL_IDS.has(ref0) &&
    decodedNext === ref0
  ) {
    return true;
  }
  return false;
}

/**
 * Matches a continuous stream of settled CTC token IDs across consecutive
 * ayahs starting from `ayahRefs[0]`.
 *
 * Honors two verified real-recitation acoustic boundary behaviors (grounded in
 * `v4_tokens.txt` and live Oppo A15s takes):
 * - At an ayah start, optional *hamzat al-wasl* glottal stop (`ء=2` before
 *   short vowels `a=31`, `i=32`, `u=33`) is accepted in either soft or crisp
 *   form without relaxing intra-ayah *hamzat al-qat'*.
 * - At an ayah boundary, a single duplicate CTC *waqf* echo of the completed
 *   ayah's final held unit OR a single *wasl* liaison short vowel (`a/i/u`) is
 *   skipped ONLY when the very next token starts the next consecutive ayah.
 */
export function matchContinuousAyahStream(
  ayahRefs: readonly ContinuousAyahRef[],
  decodedTokenIds: readonly number[],
  blankTokenId = 0,
  wordBarTokenId = 1,
): ContinuousStreamMatchResult {
  const acousticDecoded: number[] = [];
  for (const tokenId of decodedTokenIds) {
    if (tokenId === blankTokenId || tokenId === wordBarTokenId) continue;
    acousticDecoded.push(tokenId);
  }

  if (ayahRefs.length === 0) {
    return {
      activeOffset: 0,
      completedAyahNumbers: [],
      activeMatch: matchLiveTokensToReference(
        [],
        acousticDecoded,
        0,
        blankTokenId,
        wordBarTokenId,
      ),
      allLoadedComplete: false,
    };
  }

  let cursor = 0;
  const completedAyahNumbers: number[] = [];
  const hamzaOptions: LiveMatchOptions = { allowOptionalOpeningHamza: true };

  for (let offset = 0; offset < ayahRefs.length; offset += 1) {
    const entry = ayahRefs[offset];
    if (!entry) break;

    const remaining = acousticDecoded.slice(cursor);
    const match = matchLiveTokensToReference(
      entry.referenceWords,
      remaining,
      entry.mushafWordCount,
      blankTokenId,
      wordBarTokenId,
      hamzaOptions,
    );

    const hasNext = offset < ayahRefs.length - 1;
    if (match.status === 'ayah_complete' && match.totalRefUnits > 0) {
      completedAyahNumbers.push(entry.ayahNumber);
      cursor += match.decodedUnitsConsumed;
      if (hasNext) {
        const nextEntry = ayahRefs[offset + 1];
        const prevLastUnit = getBoundaryUnit(
          entry.referenceWords,
          'last',
          blankTokenId,
          wordBarTokenId,
        );
        const nextOpening = nextEntry
          ? getOpeningUnits(
              nextEntry.referenceWords,
              blankTokenId,
              wordBarTokenId,
            )
          : [];
        const curTok = acousticDecoded[cursor];
        const nextTok = acousticDecoded[cursor + 1];
        const afterNextTok = acousticDecoded[cursor + 2];
        const curStartsNext = matchesAyahStartToken(
          nextOpening,
          curTok,
          nextTok,
        );
        const isWaqfEcho = prevLastUnit != null && curTok === prevLastUnit;
        const isWaslVowel = curTok != null && SHORT_VOWEL_IDS.has(curTok);
        if (
          !curStartsNext &&
          (isWaqfEcho || isWaslVowel) &&
          (nextTok == null ||
            matchesAyahStartToken(nextOpening, nextTok, afterNextTok))
        ) {
          cursor += 1;
        }
        // Advance automatically to the next consecutive ayah.
        continue;
      }
      return {
        activeOffset: offset,
        completedAyahNumbers,
        activeMatch: match,
        allLoadedComplete: true,
      };
    }

    return {
      activeOffset: offset,
      completedAyahNumbers,
      activeMatch: match,
      allLoadedComplete: false,
    };
  }

  const lastOffset = ayahRefs.length - 1;
  const lastEntry = ayahRefs[lastOffset];
  return {
    activeOffset: lastOffset,
    completedAyahNumbers,
    activeMatch: matchLiveTokensToReference(
      lastEntry?.referenceWords ?? [],
      acousticDecoded.slice(cursor),
      lastEntry?.mushafWordCount ?? 0,
      blankTokenId,
      wordBarTokenId,
    ),
    allLoadedComplete: completedAyahNumbers.length === ayahRefs.length,
  };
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
