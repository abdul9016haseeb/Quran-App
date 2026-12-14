import {
  normalizeArabicForSearch,
  normalizeArabicImlaei,
} from '../../data/arabicNormalization';
import type {
  AyahCandidateRecord,
  AyahMatchCandidate,
  QuranMatchOutcome,
  WordComparisonEntry,
} from './types';
import { extractTextualTajweedCues } from './textualTajweed';

const ARABIC_WORDS_RE = /[\u0621-\u064A\u0671-\u06D3]+/g;

export type SqlitePrimitiveParam = string | number;

export interface QuranCandidateDatabase {
  getAllSync<T>(source: string, params: SqlitePrimitiveParam[]): T[];
}

/**
 * Splits normalized Arabic text into plain consonant/alef-folded words for
 * transcript-to-ayah text comparison.
 */
export function tokenizeNormalizedArabicWords(text: string): string[] {
  const normalized = normalizeArabicForSearch(text);
  return normalized.match(ARABIC_WORDS_RE) ?? [];
}

/** Standard Levenshtein distance between two short strings. */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) {
    prev[j] = j;
  }

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const chA = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = chA === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (curr[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost,
      );
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[b.length] ?? 0;
}

export function stringSimilarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return Math.max(0, 1 - levenshteinDistance(a, b) / maxLen);
}

/**
 * Monotonic greedy alignment between reference ayah words and recognized transcript
 * words. Clearly scoped as text-level comparison, never a Tajweed verdict.
 */
export function scoreAyahAgainstTranscript(
  rawTranscript: string,
  candidate: AyahCandidateRecord,
): AyahMatchCandidate {
  const transcriptWords = tokenizeNormalizedArabicWords(rawTranscript);
  const rawUthmaniWords = candidate.arabicUthmani
    .trim()
    .split(/\s+/)
    .filter((w) => tokenizeNormalizedArabicWords(w).length > 0);

  const normalizedRefWords = rawUthmaniWords.map((w) =>
    tokenizeNormalizedArabicWords(w).join(''),
  );
  const imlaeiRefWords = rawUthmaniWords.map((w) =>
    (normalizeArabicImlaei(w).match(ARABIC_WORDS_RE) ?? []).join(''),
  );

  const wordComparisons: WordComparisonEntry[] = [];
  let cursor = 0;
  let matchedWordCount = 0;

  for (let i = 0; i < rawUthmaniWords.length; i++) {
    const refNorm = normalizedRefWords[i] ?? '';
    const refImlaei = imlaeiRefWords[i] ?? refNorm;
    let bestSim = 0;
    let bestIdx = -1;

    const searchLimit = Math.min(transcriptWords.length, cursor + 4);
    for (let j = cursor; j < searchLimit; j++) {
      const candidateWord = transcriptWords[j] ?? '';
      const sim = Math.max(
        stringSimilarity(refNorm, candidateWord),
        stringSimilarity(refImlaei, candidateWord),
      );
      if (sim > bestSim) {
        bestSim = sim;
        bestIdx = j;
      }
    }

    if (bestIdx >= 0 && bestSim >= 0.65) {
      const status = bestSim >= 0.9 ? 'matched' : 'near_match';
      if (status === 'matched') matchedWordCount++;
      wordComparisons.push({
        wordIndex: i + 1,
        uthmaniWord: rawUthmaniWords[i]!,
        normalizedRefWord: refNorm,
        matchedTranscriptWord: transcriptWords[bestIdx] ?? null,
        similarity: bestSim,
        status,
      });
      cursor = bestIdx + 1;
    } else {
      wordComparisons.push({
        wordIndex: i + 1,
        uthmaniWord: rawUthmaniWords[i]!,
        normalizedRefWord: refNorm,
        matchedTranscriptWord: null,
        similarity: bestSim,
        status: 'missing_in_transcript',
      });
    }
  }

  const normalizedTranscriptJoined = transcriptWords.join(' ');
  const normalizedRefJoined = normalizedRefWords.join(' ');
  const imlaeiRefJoined = imlaeiRefWords.join(' ');
  const charSimilarity = Math.max(
    stringSimilarity(normalizedTranscriptJoined, normalizedRefJoined),
    stringSimilarity(normalizedTranscriptJoined, imlaeiRefJoined),
  );
  const refCount = rawUthmaniWords.length;
  const wordOverlapRatio =
    refCount > 0
      ? wordComparisons.filter((w) => w.status !== 'missing_in_transcript')
          .length / refCount
      : 0;

  // Blend whole-ayah character similarity with monotonic word coverage
  const similarityScore = Number(
    (charSimilarity * 0.55 + wordOverlapRatio * 0.45).toFixed(4),
  );

  return {
    surahId: candidate.surahId,
    ayahNumber: candidate.ayahNumber,
    arabicUthmani: candidate.arabicUthmani,
    similarityScore,
    wordOverlapRatio: Number(wordOverlapRatio.toFixed(4)),
    matchedWordCount,
    referenceWordCount: refCount,
    wordComparisons,
  };
}

/**
 * Builds an FTS5 `OR` query from the longest normalized transcript words so SQLite
 * can retrieve candidate ayahs across all 6,236 verses without cloud access.
 */
export function buildCandidateFtsOrQuery(rawTranscript: string): string | null {
  const words = tokenizeNormalizedArabicWords(rawTranscript);
  if (words.length === 0) return null;

  const uniqueLongest = Array.from(
    new Set(words.filter((w) => w.length >= 2)),
  )
    .sort((a, b) => b.length - a.length)
    .slice(0, 8);

  if (uniqueLongest.length === 0) return null;
  return uniqueLongest.map((w) => `"${w}"`).join(' OR ');
}

interface SqliteAyahRow {
  surah_id: number;
  ayah_number: number;
  arabic_uthmani: string;
}

/**
 * Matches a locally transcribed Arabic string against the bundled `assets/quran.db`
 * either within a chosen Surah/Ayah (Mode A) or across all 6,236 ayahs via FTS5 (Mode B).
 */
export function matchTranscriptAgainstQuranDb(
  db: QuranCandidateDatabase,
  rawTranscript: string,
  expected?: { surahId: number; ayahNumber?: number },
): QuranMatchOutcome {
  const normalizedTranscript = tokenizeNormalizedArabicWords(rawTranscript).join(' ');
  const mode = expected ? 'selected_ayah' : 'full_quran';

  let rows: SqliteAyahRow[] = [];
  if (expected?.surahId != null && expected.ayahNumber != null) {
    rows = db.getAllSync<SqliteAyahRow>(
      'SELECT surah_id, ayah_number, arabic_uthmani FROM ayahs WHERE surah_id = ? AND ayah_number = ?;',
      [expected.surahId, expected.ayahNumber],
    );
  } else if (expected?.surahId != null) {
    rows = db.getAllSync<SqliteAyahRow>(
      'SELECT surah_id, ayah_number, arabic_uthmani FROM ayahs WHERE surah_id = ? ORDER BY ayah_number ASC;',
      [expected.surahId],
    );
  } else {
    const ftsExpr = buildCandidateFtsOrQuery(rawTranscript);
    if (ftsExpr) {
      rows = db.getAllSync<SqliteAyahRow>(
        'SELECT surah_id, ayah_number, arabic_uthmani FROM ayahs_search WHERE ayahs_search MATCH ? ORDER BY bm25(ayahs_search) LIMIT 40;',
        [ftsExpr],
      );
    }
  }

  const scored = rows
    .map((r) =>
      scoreAyahAgainstTranscript(rawTranscript, {
        surahId: r.surah_id,
        ayahNumber: r.ayah_number,
        arabicUthmani: r.arabic_uthmani,
      }),
    )
    .sort((a, b) => b.similarityScore - a.similarityScore)
    .slice(0, 5);

  const bestMatch = scored[0] ?? null;
  const textualTajweedCues = bestMatch
    ? extractTextualTajweedCues(bestMatch.arabicUthmani)
    : [];

  return {
    mode,
    normalizedTranscript,
    candidates: scored,
    bestMatch,
    textualTajweedCues,
  };
}
