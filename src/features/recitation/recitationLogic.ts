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
}

export const DEFAULT_RECITATION_SETTINGS: RecitationSettings = {
  detectMistakes: true,
  detectTashkeel: false,
  hideVersesOnStart: false,
  autoStopOnSilence: true,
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

const ARABIC_WORD_SPLIT_RE = /\s+/u;
const SPLIT_WORDS_CACHE_LIMIT = 128;
const splitWordsCache = new Map<string, string[]>();

/**
 * Splits an Arabic ayah into display words without dropping any marks.
 * Bounded LRU memoization keeps repeated recitation renders allocation-free.
 * Callers must treat the returned array as read-only.
 */
export function splitArabicWords(text: string): string[] {
  const cached = splitWordsCache.get(text);
  if (cached) {
    splitWordsCache.delete(text);
    splitWordsCache.set(text, cached);
    return cached;
  }
  const words = text
    .trim()
    .split(ARABIC_WORD_SPLIT_RE)
    .filter((word) => word.length > 0);
  splitWordsCache.set(text, words);
  while (splitWordsCache.size > SPLIT_WORDS_CACHE_LIMIT) {
    const oldestKey = splitWordsCache.keys().next().value;
    if (oldestKey === undefined) break;
    splitWordsCache.delete(oldestKey);
  }
  return words;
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
  | 'ayah_complete_with_mismatch'
  | 'mismatch'
  | 'unaligned_word_count';

export type MismatchSeverity = 'major' | 'minor';

export interface LiveTokenMatchResult {
  status: LiveMatchStatus;
  totalRefUnits: number;
  matchedUnits: number;
  decodedAcousticUnits: number;
  /** Contiguous leading matched word count (backward-compatible). */
  matchedWordCount: number;
  /** Exact word indices that completed cleanly with zero mismatches (resync-aware). */
  matchedWordIndices: number[];
  /** Word indices with a real substitution, omission, or skipped cluster. */
  mismatchedWordIndices: number[];
  /**
   * Honest per-word severity classification:
   * - `minor`: single short-vowel flip (`a/i/u`) or single dropped short vowel
   *   with a verified resync anchor right after. Never treated as green/correct.
   * - `major`: any consonant, long-vowel (`aa/ii/uu`), hamza, multi-unit, or
   *   unanchored mismatch.
   */
  wordMismatchSeverities: Record<number, MismatchSeverity>;
  /** True when the matcher re-anchored and matched at least one unit after a mismatch. */
  resyncedPastMismatch: boolean;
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
const LONG_ALIF_ID = 34;
/** Nasal consonants produced when a `-ًا` (*madd al-'iwad*) ayah connects in *wasl* (`م` iqlab, `ن` izhar, `ں` ikhfa'). */
const TANWEEN_NASAL_IDS: ReadonlySet<number> = new Set([25, 26, 30]);

/**
 * Bounded resynchronization parameters:
 * - Recovers from single-word glitches (e.g., `85:1` `و→ء`, `62:5` `ر→ن`) and
 *   short dense-cluster glitches (e.g., `62:5` `w7–w10`) WITHOUT ever hiding
 *   mismatches or auto-advancing wrong-ayah takes.
 */
const MIN_RESYNC_ANCHOR_UNITS = 4;
const MAX_INTRA_WORD_SKIP_UNITS = 3;
const MAX_RESYNC_WORD_SKIP = 4;
const MAX_RESYNC_DECODE_SKIP = 24;
const MIN_ADAPTIVE_DECODE_SKIP = 6;
export const MIN_AUTO_ADVANCE_MATCH_RATIO = 0.75;

function findResyncAnchor(
  flatRef: readonly { wordPos: number; unitId: number }[],
  wordStartOffsets: readonly number[],
  acousticDecoded: readonly number[],
  decodedStart: number,
  refCursor: number,
  decCursor: number,
): { refPos: number; decPos: number } | null {
  const totalRef = flatRef.length;
  const totalDec = acousticDecoded.length - decodedStart;
  if (refCursor >= totalRef || decCursor >= totalDec) return null;

  const currentWordPos = flatRef[refCursor]?.wordPos ?? 0;
  const candidateRefPositions: number[] = [];

  // 1) Local intra-word recovery (1–3 units) for substitutions/omissions.
  const localLimit = Math.min(totalRef - 1, refCursor + MAX_INTRA_WORD_SKIP_UNITS);
  for (let r = refCursor; r <= localLimit; r += 1) {
    candidateRefPositions.push(r);
  }

  // 2) Word-boundary recovery up to MAX_RESYNC_WORD_SKIP words ahead.
  const maxWordPos = Math.min(
    wordStartOffsets.length - 1,
    currentWordPos + MAX_RESYNC_WORD_SKIP,
  );
  for (let w = currentWordPos + 1; w <= maxWordPos; w += 1) {
    const startOffset = wordStartOffsets[w];
    if (startOffset != null && startOffset > localLimit && startOffset < totalRef) {
      candidateRefPositions.push(startOffset);
    }
  }

  // Bound decoded lookahead proportionally to remaining units in THIS ayah so a
  // short ayah sharing a closing word with the next ayah (e.g. 77:13 -> 77:14
  // both ending in `ٱلْفَصْلِ`) can never jump forward and swallow the next ayah.
  const remainingRef = totalRef - refCursor;
  const adaptiveMaxDecSkip = Math.min(
    MAX_RESYNC_DECODE_SKIP,
    Math.max(MIN_ADAPTIVE_DECODE_SKIP, remainingRef + 4),
  );
  const maxDec = Math.min(totalDec - 1, decCursor + adaptiveMaxDecSkip);
  let best: { refPos: number; decPos: number; cost: number } | null = null;

  for (const r of candidateRefPositions) {
    const refRemaining = totalRef - r;
    // Require 4 exact consecutive units, or exact match to ayah end if 2–3 units remain.
    const requiredRun =
      refRemaining >= MIN_RESYNC_ANCHOR_UNITS
        ? MIN_RESYNC_ANCHOR_UNITS
        : refRemaining >= 2
          ? refRemaining
          : 0;
    if (requiredRun === 0) continue;

    const rUnit = flatRef[r]?.unitId;
    if (rUnit == null) continue;

    const decLimit = Math.min(maxDec, totalDec - requiredRun);
    for (let d = decCursor; d <= decLimit; d += 1) {
      if (r === refCursor && d === decCursor) continue;
      if (acousticDecoded[decodedStart + d] !== rUnit) continue;

      let matched = true;
      for (let k = 1; k < requiredRun; k += 1) {
        if (flatRef[r + k]?.unitId !== acousticDecoded[decodedStart + d + k]) {
          matched = false;
          break;
        }
      }
      if (!matched) continue;

      const refSkip = r - refCursor;
      const decSkip = d - decCursor;
      const cost = refSkip + decSkip;
      if (
        best == null ||
        cost < best.cost ||
        (cost === best.cost && refSkip < best.refPos - refCursor)
      ) {
        best = { refPos: r, decPos: d, cost };
      }
    }
  }

  return best ? { refPos: best.refPos, decPos: best.decPos } : null;
}

export interface LiveMatchOptions {
  /**
   * Allows soft/crisp *hamzat al-wasl* onset at ayah start only:
   * - Reference `[ء, a/i/u]` matches spoken `[a/i/u]` (soft onset after pause).
   * - Reference `[a/i/u]` matches spoken `[ء, a/i/u]` (crisp ibtida' glottal onset).
   * Never relaxes intra-ayah *hamzat al-qat'*.
   */
  allowOptionalOpeningHamza?: boolean;
  /**
   * When the immediately preceding completed ayah ended in `-ًا` (*madd al-'iwad*, `aa=34`)
   * in a rotated session, skips a single connecting *wasl tanwīn* nasal (`ن=26`, `ں=30`,
   * `م=25`) if the following token starts this ayah.
   */
  allowLeadingWaslTanween?: boolean;
}

/**
 * Pure, monotonic live matcher between settled CTC decoder token IDs and an
 * ayah's authoritative SDK reference words (`inspectReferenceAyah`), with
 * bounded word-level resynchronization after isolated acoustic glitches.
 *
 * Honesty guarantees:
 * - Filters out blank/word-bar IDs only; preserves repeated acoustic units.
 * - Never masks mismatches: flagged words stay in `mismatchedWordIndices` and
 *   skipped units never inflate `matchedUnits`.
 * - Never guesses Mushaf word slots when SDK word count differs from displayed
 *   whitespace-split Arabic word count (`wordCountAligned: false`).
 * - Returns `'ayah_complete_with_mismatch'` (never `'ayah_complete'`) if any
 *   word had a diff.
 */
interface PreparedReference {
  readonly flatRef: readonly { wordPos: number; unitId: number }[];
  readonly wordStartOffsets: readonly number[];
  readonly wordEndOffsets: readonly number[];
  readonly units: readonly number[];
}

const preparedReferenceCache = new WeakMap<
  readonly ReferenceWordUnits[],
  Map<string, PreparedReference>
>();
const EMPTY_REFERENCE_WORDS: readonly ReferenceWordUnits[] = [];

function getPreparedReference(
  referenceWords: readonly ReferenceWordUnits[],
  blankTokenId: number,
  wordBarTokenId: number,
): PreparedReference {
  const cacheKey = `${blankTokenId}:${wordBarTokenId}`;
  let byTokens = preparedReferenceCache.get(referenceWords);
  const cached = byTokens?.get(cacheKey);
  if (cached) return cached;
  const flatRef: { wordPos: number; unitId: number }[] = [];
  const wordStartOffsets: number[] = [];
  const wordEndOffsets: number[] = [];
  const units: number[] = [];
  for (let wordPos = 0; wordPos < referenceWords.length; wordPos += 1) {
    const word = referenceWords[wordPos];
    wordStartOffsets.push(flatRef.length);
    if (word) {
      for (const unitId of word.units) {
        if (unitId === blankTokenId || unitId === wordBarTokenId) continue;
        flatRef.push({ wordPos, unitId });
        units.push(unitId);
      }
    }
    wordEndOffsets.push(flatRef.length);
  }
  const prepared: PreparedReference = {
    flatRef,
    wordStartOffsets,
    wordEndOffsets,
    units,
  };
  if (!byTokens) {
    byTokens = new Map();
    preparedReferenceCache.set(referenceWords, byTokens);
  }
  byTokens.set(cacheKey, prepared);
  return prepared;
}

function filterAcousticTokens(
  decodedTokenIds: readonly number[],
  blankTokenId: number,
  wordBarTokenId: number,
): number[] {
  const acousticDecoded: number[] = [];
  for (const tokenId of decodedTokenIds) {
    if (tokenId === blankTokenId || tokenId === wordBarTokenId) continue;
    acousticDecoded.push(tokenId);
  }
  return acousticDecoded;
}

export function matchLiveTokensToReference(
  referenceWords: readonly ReferenceWordUnits[],
  decodedTokenIds: readonly number[],
  mushafWordCount: number,
  blankTokenId = 0,
  wordBarTokenId = 1,
  options?: LiveMatchOptions,
): LiveTokenMatchResult & { decodedUnitsConsumed: number } {
  return matchPreparedReference(
    getPreparedReference(referenceWords, blankTokenId, wordBarTokenId),
    referenceWords.length,
    filterAcousticTokens(decodedTokenIds, blankTokenId, wordBarTokenId),
    0,
    mushafWordCount,
    options,
  );
}

function matchPreparedReference(
  prepared: PreparedReference,
  referenceWordCount: number,
  acousticDecoded: readonly number[],
  decodedStart: number,
  mushafWordCount: number,
  options?: LiveMatchOptions,
): LiveTokenMatchResult & { decodedUnitsConsumed: number } {
  const { flatRef, wordStartOffsets, wordEndOffsets } = prepared;
  const acousticLength = acousticDecoded.length - decodedStart;
  const totalRefUnits = flatRef.length;
  const wordCountAligned =
    referenceWordCount > 0 && referenceWordCount === mushafWordCount;

  if (totalRefUnits === 0 || acousticLength === 0) {
    return {
      status: wordCountAligned || referenceWordCount === 0
        ? 'idle'
        : 'unaligned_word_count',
      totalRefUnits,
      matchedUnits: 0,
      decodedAcousticUnits: acousticLength,
      matchedWordCount: 0,
      matchedWordIndices: [],
      mismatchedWordIndices: [],
      wordMismatchSeverities: {},
      resyncedPastMismatch: false,
      activeWordIndex: null,
      mismatchWordIndex: null,
      extraUnitsAfterAyah: 0,
      wordCountAligned,
      decodedUnitsConsumed: 0,
    };
  }

  let refCursor = 0;
  let decCursor = 0;
  let openingHamzaSkipped = 0;
  let matchedUnits = 0;
  let firstMismatchWordIndex: number | null = null;
  let resyncedPastMismatch = false;
  const mismatchedWordSet = new Set<number>();
  const wordMismatchSeverityMap = new Map<number, MismatchSeverity>();

  const recordWordSeverity = (wordIdx: number, severity: MismatchSeverity) => {
    mismatchedWordSet.add(wordIdx);
    const existing = wordMismatchSeverityMap.get(wordIdx);
    // Any major diff or second diff in the same word escalates to `major`.
    if (existing == null) {
      wordMismatchSeverityMap.set(wordIdx, severity);
    } else {
      wordMismatchSeverityMap.set(wordIdx, 'major');
    }
  };

  // Leading *wasl tanwīn* nasal carried over from a previous `-ًا` (*madd al-'iwad*) ayah
  // right across a silent session rotation (e.g., 76:3 `كَفُورًا` + 76:4 `إِنَّآ` -> `ن ء i ن aa`).
  let leadingWaslSkipped = 0;
  if (
    options?.allowLeadingWaslTanween &&
    acousticLength >= 2 &&
    totalRefUnits >= 1
  ) {
    const dec0 = acousticDecoded[decodedStart];
    const dec1 = acousticDecoded[decodedStart + 1];
    const dec2 = acousticDecoded[decodedStart + 2];
    const refOpening = [flatRef[0]?.unitId ?? -1, flatRef[1]?.unitId ?? -1];
    if (
      dec0 != null &&
      TANWEEN_NASAL_IDS.has(dec0) &&
      !matchesAyahStartToken(refOpening, dec0, dec1) &&
      matchesAyahStartToken(refOpening, dec1, dec2)
    ) {
      decCursor = 1;
      leadingWaslSkipped = 1;
    }
  }

  // Ayah-start *hamzat al-wasl* onset tolerance (soft vowel vs crisp glottal stop).
  if (options?.allowOptionalOpeningHamza && totalRefUnits >= 2) {
    const ref0 = flatRef[0]?.unitId;
    const ref1 = flatRef[1]?.unitId;
    const dec0 = acousticDecoded[decodedStart + decCursor];
    const dec1 = acousticDecoded[decodedStart + decCursor + 1];
    if (
      ref0 === HAMZA_TOKEN_ID &&
      ref1 != null &&
      SHORT_VOWEL_IDS.has(ref1) &&
      dec0 === ref1
    ) {
      // Soft onset: speaker started directly on the vowel without a glottal stop.
      refCursor = 1;
      openingHamzaSkipped = 1;
    } else if (
      dec0 === HAMZA_TOKEN_ID &&
      ref0 != null &&
      SHORT_VOWEL_IDS.has(ref0) &&
      dec1 === ref0
    ) {
      // Crisp ibtida' onset: speaker pronounced a glottal stop before the opening vowel.
      decCursor += 1;
    }
  }
  void leadingWaslSkipped;

  while (refCursor < totalRefUnits && decCursor < acousticLength) {
    const refEntry = flatRef[refCursor];
    const decUnit = acousticDecoded[decodedStart + decCursor];
    if (refEntry && decUnit != null && refEntry.unitId === decUnit) {
      matchedUnits += 1;
      if (mismatchedWordSet.size > 0) {
        resyncedPastMismatch = true;
      }
      refCursor += 1;
      decCursor += 1;
      continue;
    }

    const mismatchWord = refEntry ? refEntry.wordPos : null;
    if (mismatchWord != null && firstMismatchWordIndex == null) {
      firstMismatchWordIndex = mismatchWord;
    }

    const anchor = findResyncAnchor(
      flatRef,
      wordStartOffsets,
      acousticDecoded,
      decodedStart,
      refCursor,
      decCursor,
    );
    if (!anchor) {
      if (mismatchWord != null) {
        recordWordSeverity(mismatchWord, 'major');
      }
      break;
    }

    const refSkip = anchor.refPos - refCursor;
    const decSkip = anchor.decPos - decCursor;
    const skippedRefUnit = flatRef[refCursor]?.unitId;
    const skippedDecUnit = acousticDecoded[decodedStart + decCursor];
    const isSingleShortVowelDiff =
      refSkip === 1 &&
      skippedRefUnit != null &&
      SHORT_VOWEL_IDS.has(skippedRefUnit) &&
      (decSkip === 0 ||
        (decSkip === 1 &&
          skippedDecUnit != null &&
          SHORT_VOWEL_IDS.has(skippedDecUnit)));
    const stepSeverity: MismatchSeverity = isSingleShortVowelDiff
      ? 'minor'
      : 'major';

    // Record every affected word (never fake green).
    const affectedWords = new Set<number>();
    if (mismatchWord != null) {
      affectedWords.add(mismatchWord);
    }
    for (let k = refCursor; k < anchor.refPos; k += 1) {
      const skippedWord = flatRef[k]?.wordPos;
      if (skippedWord != null) {
        affectedWords.add(skippedWord);
      }
    }
    const anchorWord = flatRef[anchor.refPos]?.wordPos;
    if (
      anchorWord != null &&
      anchor.refPos > (wordStartOffsets[anchorWord] ?? 0)
    ) {
      affectedWords.add(anchorWord);
    }
    for (const wIdx of affectedWords) {
      recordWordSeverity(wIdx, stepSeverity);
    }

    refCursor = anchor.refPos;
    decCursor = anchor.decPos;
  }

  // Opening soft hamzat al-wasl counts as matching the reference prefix cleanly.
  const effectiveMatchedUnits = matchedUnits + openingHamzaSkipped;

  const matchedWordIndices: number[] = [];
  let matchedWordCount = 0;
  let prefixIntact = true;
  for (let w = 0; w < wordEndOffsets.length; w += 1) {
    const startOffset = wordStartOffsets[w] ?? 0;
    const endOffset = wordEndOffsets[w] ?? 0;
    const completed = endOffset > startOffset && refCursor >= endOffset;
    const clean = completed && !mismatchedWordSet.has(w);
    if (clean) {
      matchedWordIndices.push(w);
      if (prefixIntact) {
        matchedWordCount = w + 1;
      }
    } else {
      prefixIntact = false;
    }
  }

  const mismatchedWordIndices = Array.from(mismatchedWordSet).sort(
    (a, b) => a - b,
  );
  const wordMismatchSeverities: Record<number, MismatchSeverity> = {};
  if (wordCountAligned) {
    for (const wIdx of mismatchedWordIndices) {
      wordMismatchSeverities[wIdx] = wordMismatchSeverityMap.get(wIdx) ?? 'major';
    }
  }
  const reachedEnd = refCursor >= totalRefUnits;
  const extraUnitsAfterAyah = reachedEnd
    ? Math.max(0, acousticLength - decCursor)
    : 0;
  const activeWordIndex =
    !reachedEnd && refCursor < totalRefUnits
      ? (flatRef[refCursor]?.wordPos ?? null)
      : null;

  let status: LiveMatchStatus = 'tracking';
  if (reachedEnd) {
    status =
      mismatchedWordIndices.length === 0
        ? 'ayah_complete'
        : 'ayah_complete_with_mismatch';
  } else if (mismatchedWordIndices.length > 0) {
    status = 'mismatch';
  } else if (!wordCountAligned) {
    status = 'unaligned_word_count';
  }

  return {
    status,
    totalRefUnits,
    matchedUnits: effectiveMatchedUnits,
    decodedAcousticUnits: acousticLength,
    matchedWordCount: wordCountAligned ? matchedWordCount : 0,
    matchedWordIndices: wordCountAligned ? matchedWordIndices : [],
    mismatchedWordIndices: wordCountAligned ? mismatchedWordIndices : [],
    wordMismatchSeverities,
    resyncedPastMismatch,
    activeWordIndex: wordCountAligned ? activeWordIndex : null,
    mismatchWordIndex: wordCountAligned ? firstMismatchWordIndex : null,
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
  /** Ayah numbers that finished with ≥75% matched units and flagged word(s). */
  completedWithMismatchAyahNumbers: number[];
  /** Ayah numbers skipped over via inter-ayah resync after a stall (never counted as completed). */
  skippedAyahNumbers: number[];
  /** Flagged word indices per ayahNumber (persists after auto-advance). */
  mismatchedWordsByAyah: Record<number, number[]>;
  /** Severity (`major` vs `minor`) for each flagged word per ayahNumber. */
  mismatchSeveritiesByAyah: Record<number, Record<number, MismatchSeverity>>;
  /** Match details for the currently active ayah. */
  activeMatch: LiveTokenMatchResult;
  /** True when every loaded ayah in `ayahRefs` matched completely. */
  allLoadedComplete: boolean;
  /** Acoustic decoded-unit index right after the most recently completed ayah (used for seamless session rotation). */
  lastCompletedEndAcousticIndex: number | null;
  /** True when the most recently completed ayah ended in `aa` (34, *madd al-'iwad* `-ًا`). */
  lastCompletedEndedWithTanweenIwad: boolean;
}

const MAX_AYAH_LOOKAHEAD = 3;
const MIN_NEXT_AYAH_ANCHOR_UNITS = 6;
const MIN_INTERIOR_NEXT_AYAH_ANCHOR_UNITS = 8;
const MIN_REPLAY_ANCHOR_UNITS = 8;
const MAX_AYAH_SKIP_DECODE_UNITS = 28;
const MAX_INTERIOR_ANCHOR_SCAN_UNITS = 56;

function flattenRefUnits(
  referenceWords: readonly ReferenceWordUnits[],
  blankTokenId: number,
  wordBarTokenId: number,
): readonly number[] {
  return getPreparedReference(referenceWords, blankTokenId, wordBarTokenId).units;
}

function hasUnitSubsequence(
  haystack: readonly number[],
  needle: readonly number[],
  start: number,
  length: number,
): boolean {
  const limit = haystack.length - length;
  for (let i = 0; i <= limit; i += 1) {
    let ok = true;
    for (let k = 0; k < length; k += 1) {
      if (haystack[i + k] !== needle[start + k]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

/**
 * Checks whether a stalled ayah was cleanly retried later in the stream
 * (e.g., reader paused and replayed 77:19 cleanly while the mic stayed on).
 */
function findCurrentAyahReplayStart(
  currentEntry: ContinuousAyahRef,
  acousticDecoded: readonly number[],
  searchFrom: number,
  blankTokenId: number,
  wordBarTokenId: number,
): number | null {
  const curUnits = flattenRefUnits(
    currentEntry.referenceWords,
    blankTokenId,
    wordBarTokenId,
  );
  const requiredRun =
    curUnits.length >= MIN_REPLAY_ANCHOR_UNITS
      ? MIN_REPLAY_ANCHOR_UNITS
      : curUnits.length >= 4
        ? curUnits.length
        : 0;
  if (requiredRun === 0) return null;

  const starts: number[] = [0];
  if (
    curUnits.length >= requiredRun + 1 &&
    curUnits[0] === HAMZA_TOKEN_ID &&
    curUnits[1] != null &&
    SHORT_VOWEL_IDS.has(curUnits[1])
  ) {
    starts.push(1);
  }

  const limit = acousticDecoded.length - requiredRun;
  for (let d = searchFrom; d <= limit; d += 1) {
    for (const refStart of starts) {
      let matched = true;
      for (let k = 0; k < requiredRun; k += 1) {
        if (curUnits[refStart + k] !== acousticDecoded[d + k]) {
          matched = false;
          break;
        }
      }
      if (matched) return d;
    }
  }
  return null;
}

/**
 * Bounded inter-ayah lookahead: only runs when the current ayah stalls on a
 * mismatch (e.g., a short ayah drops >25% of its units or the reader skips it)
 * so later ayahs never stay permanently frozen behind one bad ayah.
 *
 * Pass A: opening-region anchor (`>= 6` exact units within first 4 units) across
 * up to 3 upcoming ayahs.
 * Pass B: if Pass A fails, allows a **distinctive interior anchor** (`>= 8` exact
 * units) inside `offset + 1` ONLY — rejecting any n-gram that also appears in the
 * current ayah so repeated refrains (e.g., `لِّلْمُكَذِّبِينَ`) cannot falsely jump.
 */
function findNextAyahResyncAnchor(
  ayahRefs: readonly ContinuousAyahRef[],
  currentOffset: number,
  acousticDecoded: readonly number[],
  cursor: number,
  currentDecodedConsumed: number,
  blankTokenId: number,
  wordBarTokenId: number,
): { offset: number; decPos: number } | null {
  const currentEntry = ayahRefs[currentOffset];
  const currentUnits = currentEntry
    ? flattenRefUnits(currentEntry.referenceWords, blankTokenId, wordBarTokenId)
    : [];
  const sharedOpeningMinDecPos =
    cursor +
    Math.max(
      currentDecodedConsumed,
      Math.floor(currentUnits.length * MIN_AUTO_ADVANCE_MATCH_RATIO),
    );

  const maxOffset = Math.min(
    ayahRefs.length - 1,
    currentOffset + MAX_AYAH_LOOKAHEAD,
  );
  let best: { offset: number; decPos: number; score: number } | null = null;

  // Pass A: opening-region anchor across up to MAX_AYAH_LOOKAHEAD upcoming ayahs.
  // Never self-match an opening n-gram shared with the current ayah (e.g., 77:29 -> 77:30
  // `ٱنطَلِقُوٓا۟ إِلَىٰ` or 77:47 -> 77:49 `وَيْلٌ يَوْمَئِذٍ`) until past the current ayah.
  for (let candOffset = currentOffset + 1; candOffset <= maxOffset; candOffset += 1) {
    const entry = ayahRefs[candOffset];
    if (!entry) continue;
    const candUnits = flattenRefUnits(
      entry.referenceWords,
      blankTokenId,
      wordBarTokenId,
    );
    const requiredRun =
      candUnits.length >= MIN_NEXT_AYAH_ANCHOR_UNITS
        ? MIN_NEXT_AYAH_ANCHOR_UNITS
        : candUnits.length >= 4
          ? candUnits.length
          : 0;
    if (requiredRun === 0) continue;

    // Candidate opening sequences: exact start, soft hamzat al-wasl start, or
    // (for longer ayahs >=10 units) up to 4 units in so a single dropped vowel
    // in the opening word (e.g., 77:14 `وَمَآ` -> `و a م`) still anchors cleanly.
    const starts: number[] = [0];
    if (
      candUnits.length >= requiredRun + 1 &&
      candUnits[0] === HAMZA_TOKEN_ID &&
      candUnits[1] != null &&
      SHORT_VOWEL_IDS.has(candUnits[1])
    ) {
      starts.push(1);
    }
    if (candUnits.length >= 10) {
      const maxOffsetStart = Math.min(4, candUnits.length - requiredRun);
      for (let s = 1; s <= maxOffsetStart; s += 1) {
        if (!starts.includes(s)) {
          starts.push(s);
        }
      }
    }

    const decLimit = Math.min(
      cursor + Math.max(MAX_AYAH_SKIP_DECODE_UNITS, currentDecodedConsumed + 16),
      acousticDecoded.length - requiredRun,
    );
    for (let decPos = cursor; decPos <= decLimit; decPos += 1) {
      for (const refStart of starts) {
        let matched = true;
        for (let k = 0; k < requiredRun; k += 1) {
          if (candUnits[refStart + k] !== acousticDecoded[decPos + k]) {
            matched = false;
            break;
          }
        }
        if (!matched) continue;
        // Pull back to the ayah's actual opening token if it matches right before
        // the anchor (e.g., `و a م` before `ء a د ر aa ك` in 77:14).
        let alignedDecPos = decPos;
        if (refStart > 0) {
          for (let back = refStart; back >= 1; back -= 1) {
            const candidatePos = decPos - back;
            if (
              candidatePos >= cursor &&
              acousticDecoded[candidatePos] === candUnits[0]
            ) {
              alignedDecPos = candidatePos;
              break;
            }
          }
        }
        if (
          hasUnitSubsequence(currentUnits, candUnits, refStart, requiredRun) &&
          alignedDecPos < sharedOpeningMinDecPos
        ) {
          continue;
        }
        // Strongly prefer the nearest upcoming ayah, then earliest decoded offset.
        const score =
          (candOffset - currentOffset) * 100 +
          (alignedDecPos - cursor) +
          refStart;
        if (best == null || score < best.score) {
          best = { offset: candOffset, decPos: alignedDecPos, score };
        }
        break;
      }
    }
  }

  if (best != null) {
    return { offset: best.offset, decPos: best.decPos };
  }

  // Pass B: unique interior anchor inside the immediate next ayah (offset + 1)
  // when its opening word collapsed (e.g., 77:20 `أَلَمْ نَخْلُقكُّم` collapsed
  // while `مَّآءٍ مَّهِينٍ` matched cleanly).
  const nextEntry = ayahRefs[currentOffset + 1];
  if (!currentEntry || !nextEntry) return null;

  const nextUnits = flattenRefUnits(
    nextEntry.referenceWords,
    blankTokenId,
    wordBarTokenId,
  );
  if (nextUnits.length < MIN_INTERIOR_NEXT_AYAH_ANCHOR_UNITS + 2) {
    return null;
  }

  const maxNextStart = nextUnits.length - MIN_INTERIOR_NEXT_AYAH_ANCHOR_UNITS;
  const interiorDecLimit = Math.min(
    cursor + MAX_INTERIOR_ANCHOR_SCAN_UNITS,
    acousticDecoded.length - MIN_INTERIOR_NEXT_AYAH_ANCHOR_UNITS,
  );

  for (let decPos = cursor; decPos <= interiorDecLimit; decPos += 1) {
    for (let nextStart = 1; nextStart <= maxNextStart; nextStart += 1) {
      let matched = true;
      for (let k = 0; k < MIN_INTERIOR_NEXT_AYAH_ANCHOR_UNITS; k += 1) {
        if (nextUnits[nextStart + k] !== acousticDecoded[decPos + k]) {
          matched = false;
          break;
        }
      }
      if (!matched) continue;
      // Reject any n-gram shared with the current ayah (prevents jumping on refrains).
      if (
        hasUnitSubsequence(
          currentUnits,
          nextUnits,
          nextStart,
          MIN_INTERIOR_NEXT_AYAH_ANCHOR_UNITS,
        )
      ) {
        continue;
      }
      // Pull back safely toward nextUnits[0] when the opening consonant aligns.
      let alignedDecPos = decPos;
      const backLimit = Math.min(nextStart, decPos - cursor);
      for (let back = backLimit; back >= 1; back -= 1) {
        if (acousticDecoded[decPos - back] === nextUnits[0]) {
          alignedDecPos = decPos - back;
          break;
        }
      }
      return { offset: currentOffset + 1, decPos: alignedDecPos };
    }
  }

  return null;
}

function getBoundaryUnit(
  referenceWords: readonly ReferenceWordUnits[],
  edge: 'first' | 'last',
  blankTokenId: number,
  wordBarTokenId: number,
): number | null {
  if (edge === 'first') {
    for (let w = 0; w < referenceWords.length; w += 1) {
      const units = referenceWords[w]?.units;
      if (!units) continue;
      for (let u = 0; u < units.length; u += 1) {
        const unitId = units[u];
        if (unitId == null || unitId === blankTokenId || unitId === wordBarTokenId) {
          continue;
        }
        return unitId;
      }
    }
    return null;
  }
  for (let w = referenceWords.length - 1; w >= 0; w -= 1) {
    const units = referenceWords[w]?.units;
    if (!units) continue;
    for (let u = units.length - 1; u >= 0; u -= 1) {
      const unitId = units[u];
      if (unitId == null || unitId === blankTokenId || unitId === wordBarTokenId) {
        continue;
      }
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
  options?: { prevAyahEndsWithTanweenIwad?: boolean },
): ContinuousStreamMatchResult {
  const acousticDecoded = filterAcousticTokens(
    decodedTokenIds,
    blankTokenId,
    wordBarTokenId,
  );

  if (ayahRefs.length === 0) {
    return {
      activeOffset: 0,
      completedAyahNumbers: [],
      completedWithMismatchAyahNumbers: [],
      skippedAyahNumbers: [],
      mismatchedWordsByAyah: {},
      mismatchSeveritiesByAyah: {},
      activeMatch: matchPreparedReference(
        getPreparedReference(EMPTY_REFERENCE_WORDS, blankTokenId, wordBarTokenId),
        0,
        acousticDecoded,
        0,
        0,
      ),
      allLoadedComplete: false,
      lastCompletedEndAcousticIndex: null,
      lastCompletedEndedWithTanweenIwad: false,
    };
  }

  let cursor = 0;
  let lastCompletedEndAcousticIndex: number | null = null;
  let lastCompletedEndedWithTanweenIwad = false;
  const completedAyahNumbers: number[] = [];
  const completedWithMismatchAyahNumbers: number[] = [];
  const skippedAyahNumbers: number[] = [];
  const mismatchedWordsByAyah: Record<number, number[]> = {};
  const mismatchSeveritiesByAyah: Record<number, Record<number, MismatchSeverity>> = {};
  const hamzaOptions: LiveMatchOptions = { allowOptionalOpeningHamza: true };

  let offset = 0;
  while (offset < ayahRefs.length) {
    const entry = ayahRefs[offset];
    if (!entry) break;

    const matchOptions: LiveMatchOptions =
      offset === 0 && options?.prevAyahEndsWithTanweenIwad
        ? { allowOptionalOpeningHamza: true, allowLeadingWaslTanween: true }
        : hamzaOptions;
    const match = matchPreparedReference(
      getPreparedReference(entry.referenceWords, blankTokenId, wordBarTokenId),
      entry.referenceWords.length,
      acousticDecoded,
      cursor,
      entry.mushafWordCount,
      matchOptions,
    );

    if (match.mismatchedWordIndices.length > 0) {
      mismatchedWordsByAyah[entry.ayahNumber] = match.mismatchedWordIndices;
      mismatchSeveritiesByAyah[entry.ayahNumber] = match.wordMismatchSeverities;
    }

    const hasNext = offset < ayahRefs.length - 1;
    const matchRatio =
      match.totalRefUnits > 0 ? match.matchedUnits / match.totalRefUnits : 0;
    const canAdvanceClean =
      match.status === 'ayah_complete' && match.totalRefUnits > 0;
    const canAdvanceWithMismatch =
      match.status === 'ayah_complete_with_mismatch' &&
      match.totalRefUnits > 0 &&
      matchRatio >= MIN_AUTO_ADVANCE_MATCH_RATIO;

    if (canAdvanceClean || canAdvanceWithMismatch) {
      completedAyahNumbers.push(entry.ayahNumber);
      if (canAdvanceWithMismatch) {
        completedWithMismatchAyahNumbers.push(entry.ayahNumber);
      }
      cursor += match.decodedUnitsConsumed;
      const prevLastUnit = getBoundaryUnit(
        entry.referenceWords,
        'last',
        blankTokenId,
        wordBarTokenId,
      );
      lastCompletedEndAcousticIndex = cursor;
      lastCompletedEndedWithTanweenIwad = prevLastUnit === LONG_ALIF_ID;
      if (hasNext) {
        const nextEntry = ayahRefs[offset + 1];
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
        // *Wasl* *tanwīn fathah* (`-ًا`): in *waqf* the reference ends in `aa` (34),
        // but when connecting without pause, Tajweed emits `ن` (26, izhar), `ں` (30,
        // ikhfa'), or `م` (25, iqlab) right before the next ayah's opening token
        // (e.g., 76:1 `مَّذْكُورًا` + 76:2 `إِنَّا` -> `ر aa ن ء i ن aa`).
        const isWaslTanween =
          prevLastUnit === LONG_ALIF_ID &&
          curTok != null &&
          TANWEEN_NASAL_IDS.has(curTok);
        if (
          !curStartsNext &&
          (isWaqfEcho || isWaslVowel || isWaslTanween) &&
          (nextTok == null ||
            matchesAyahStartToken(nextOpening, nextTok, afterNextTok))
        ) {
          cursor += 1;
        }
        // Advance automatically to the next consecutive ayah.
        offset += 1;
        continue;
      }
      return {
        activeOffset: offset,
        completedAyahNumbers,
        completedWithMismatchAyahNumbers,
        skippedAyahNumbers,
        mismatchedWordsByAyah,
        mismatchSeveritiesByAyah,
        activeMatch: match,
        allLoadedComplete: true,
        lastCompletedEndAcousticIndex,
        lastCompletedEndedWithTanweenIwad,
      };
    }

    // Recovery when the current ayah stalled on a mismatch (or fell below 75%
    // match):
    // 1) If the reader retried this ayah cleanly later in the stream, re-track
    //    the clean retry from its opening token (strictly increasing `cursor`).
    // 2) Otherwise, jump forward to a strongly anchored upcoming ayah while
    //    keeping every skipped ayah honestly flagged red (never completed).
    if (
      match.status === 'mismatch' ||
      match.status === 'ayah_complete_with_mismatch'
    ) {
      const replaySearchStart =
        match.decodedUnitsConsumed > 0
          ? cursor + match.decodedUnitsConsumed
          : cursor + 4;
      const canCheckReplay =
        match.extraUnitsAfterAyah >= MIN_REPLAY_ANCHOR_UNITS ||
        acousticDecoded.length - replaySearchStart >= MIN_REPLAY_ANCHOR_UNITS;
      const replayPos = canCheckReplay
        ? findCurrentAyahReplayStart(
            entry,
            acousticDecoded,
            replaySearchStart,
            blankTokenId,
            wordBarTokenId,
          )
        : null;

      const nextAnchor = hasNext
        ? findNextAyahResyncAnchor(
            ayahRefs,
            offset,
            acousticDecoded,
            cursor,
            match.decodedUnitsConsumed,
            blankTokenId,
            wordBarTokenId,
          )
        : null;

      let useReplay =
        replayPos != null &&
        replayPos > cursor &&
        (nextAnchor == null || replayPos < nextAnchor.decPos);

      // Guard shared openings (e.g., 77:29 -> 77:30 both starting with `ٱنطَلِقُوٓا۟ إِلَىٰ`):
      // only treat `replayPos` as a replay of `entry` if it doesn't actually match
      // `offset + 1` better once past the shared prefix.
      if (useReplay && replayPos != null && hasNext) {
        const nextEntry = ayahRefs[offset + 1];
        if (nextEntry) {
          const replayCurMatch = matchPreparedReference(
            getPreparedReference(entry.referenceWords, blankTokenId, wordBarTokenId),
            entry.referenceWords.length,
            acousticDecoded,
            replayPos,
            entry.mushafWordCount,
            hamzaOptions,
          );
          const replayNextMatch = matchPreparedReference(
            getPreparedReference(nextEntry.referenceWords, blankTokenId, wordBarTokenId),
            nextEntry.referenceWords.length,
            acousticDecoded,
            replayPos,
            nextEntry.mushafWordCount,
            hamzaOptions,
          );
          if (replayNextMatch.matchedUnits > replayCurMatch.matchedUnits) {
            useReplay = false;
          }
        }
      }

      if (useReplay && replayPos != null) {
        cursor = replayPos;
        continue;
      }

      if (nextAnchor != null) {
        for (let skippedIdx = offset; skippedIdx < nextAnchor.offset; skippedIdx += 1) {
          const skippedEntry = ayahRefs[skippedIdx];
          if (!skippedEntry) continue;
          if (
            skippedIdx === offset &&
            matchRatio >= MIN_AUTO_ADVANCE_MATCH_RATIO
          ) {
            // Current ayah was genuinely mostly recited; preserve exact mismatched
            // words instead of wiping already-matched green words solid red.
            completedAyahNumbers.push(skippedEntry.ayahNumber);
            completedWithMismatchAyahNumbers.push(skippedEntry.ayahNumber);
            continue;
          }
          skippedAyahNumbers.push(skippedEntry.ayahNumber);
          if (skippedEntry.referenceWords.length === skippedEntry.mushafWordCount) {
            const matchedSet =
              skippedIdx === offset
                ? new Set(match.matchedWordIndices)
                : new Set<number>();
            const preservedSeverities =
              skippedIdx === offset ? match.wordMismatchSeverities : {};
            const flaggedIndices: number[] = [];
            const severities: Record<number, MismatchSeverity> = {};
            for (let wIdx = 0; wIdx < skippedEntry.referenceWords.length; wIdx += 1) {
              if (matchedSet.has(wIdx)) continue;
              flaggedIndices.push(wIdx);
              severities[wIdx] = preservedSeverities[wIdx] ?? 'major';
            }
            mismatchedWordsByAyah[skippedEntry.ayahNumber] = flaggedIndices;
            mismatchSeveritiesByAyah[skippedEntry.ayahNumber] = severities;
          }
        }
        cursor = nextAnchor.decPos;
        offset = nextAnchor.offset;
        continue;
      }
    }

    return {
      activeOffset: offset,
      completedAyahNumbers,
      completedWithMismatchAyahNumbers,
      skippedAyahNumbers,
      mismatchedWordsByAyah,
      mismatchSeveritiesByAyah,
      activeMatch: match,
      allLoadedComplete: false,
      lastCompletedEndAcousticIndex,
      lastCompletedEndedWithTanweenIwad,
    };
  }

  const lastOffset = ayahRefs.length - 1;
  const lastEntry = ayahRefs[lastOffset];
  return {
    activeOffset: lastOffset,
    completedAyahNumbers,
    completedWithMismatchAyahNumbers,
    skippedAyahNumbers,
    mismatchedWordsByAyah,
    mismatchSeveritiesByAyah,
    activeMatch: matchPreparedReference(
      getPreparedReference(
        lastEntry?.referenceWords ?? EMPTY_REFERENCE_WORDS,
        blankTokenId,
        wordBarTokenId,
      ),
      lastEntry?.referenceWords.length ?? 0,
      acousticDecoded,
      cursor,
      lastEntry?.mushafWordCount ?? 0,
    ),
    allLoadedComplete: completedAyahNumbers.length === ayahRefs.length,
    lastCompletedEndAcousticIndex,
    lastCompletedEndedWithTanweenIwad,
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
