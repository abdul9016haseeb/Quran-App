import { normalizeArabicForSearch } from '../src/data/arabicNormalization';
import {
  buildCandidateFtsOrQuery,
  matchTranscriptAgainstQuranDb,
  scoreAyahAgainstTranscript,
  tokenizeNormalizedArabicWords,
} from '../src/features/recitation/quranMatcher';
import { extractTextualTajweedCues } from '../src/features/recitation/textualTajweed';

const FATIHAH_1_UTHMANI = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
const FATIHAH_2_UTHMANI = 'ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَٰلَمِينَ';

function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new Error(
      `Assertion failed [${label}]: expected ${String(expected)}, got ${String(actual)}`,
    );
  }
}

function assertCondition(condition: boolean, label: string): void {
  if (!condition) {
    throw new Error(`Assertion failed [${label}]`);
  }
}

function runCase(name: string, fn: () => void): void {
  fn();
  console.log(`PASS ${name}`);
}

runCase('normalises Uthmani Alef Wasla and strips diacritics cleanly', () => {
  const words = tokenizeNormalizedArabicWords(FATIHAH_1_UTHMANI);
  assertEqual(
    words.join('|'),
    'بسم|الله|الرحمن|الرحيم',
    'fatihah 1 normalized tokens',
  );
  assertEqual(normalizeArabicForSearch('مَٰلِكِ'), 'ملك', 'dagger alef strip');
});

runCase('scores exact Fatihah transcript match at 1.0', () => {
  const result = scoreAyahAgainstTranscript('بسم الله الرحمن الرحيم', {
    surahId: 1,
    ayahNumber: 1,
    arabicUthmani: FATIHAH_1_UTHMANI,
  });
  assertEqual(result.similarityScore, 1, 'similarityScore');
  assertEqual(result.matchedWordCount, 4, 'matchedWordCount');
  assertEqual(result.referenceWordCount, 4, 'referenceWordCount');
});

runCase('handles missing word in partial transcript cleanly', () => {
  const result = scoreAyahAgainstTranscript('الحمد لله العالمين', {
    surahId: 1,
    ayahNumber: 2,
    arabicUthmani: FATIHAH_2_UTHMANI,
  });
  assertEqual(result.matchedWordCount, 3, 'matchedWordCount');
  assertEqual(
    result.wordComparisons[2]?.status,
    'missing_in_transcript',
    'missing word index 2',
  );
});

runCase('builds safe FTS5 OR query from transcript words', () => {
  const q = buildCandidateFtsOrQuery('قل هو الله احد');
  assertCondition(q !== null, 'query not null');
  if (q === null) {
    throw new Error('Unexpected null query');
  }
  assertCondition(q.includes('"الله"'), 'contains quoted token');
  assertCondition(q.includes(' OR '), 'contains OR operator');
});

runCase('matches transcript via SQLite DB interface for full_quran mode', () => {
  const fakeDb = {
    getAllSync<T>(): T[] {
      return [
        { surah_id: 1, ayah_number: 1, arabic_uthmani: FATIHAH_1_UTHMANI },
        { surah_id: 1, ayah_number: 2, arabic_uthmani: FATIHAH_2_UTHMANI },
      ] as unknown as T[];
    },
  };

  const outcome = matchTranscriptAgainstQuranDb(
    fakeDb,
    'الحمد لله رب العالمين',
  );
  assertEqual(outcome.mode, 'full_quran', 'mode');
  assertEqual(outcome.bestMatch?.surahId, 1, 'matched surah');
  assertEqual(outcome.bestMatch?.ayahNumber, 2, 'matched ayah');
});

runCase('extracts textual Tajweed cues strictly marked as non-acoustic', () => {
  const cues = extractTextualTajweedCues('إِنَّآ أَعْطَيْنَٰكَ ٱلْكَوْثَرَ');
  assertCondition(
    cues.some((c) => c.ruleKey === 'wajib_ghunnah'),
    'has wajib ghunnah cue',
  );
  assertCondition(
    cues.some((c) => c.ruleKey === 'madd_mark'),
    'has madd mark cue',
  );
  assertCondition(
    cues.every(
      (c) =>
        c.verificationStatus ===
        'textual_rule_only_not_acoustically_verified',
    ),
    'strictly non-acoustic verification tag',
  );
});

console.log('ALL 6 RECITATION MATCHER TESTS PASSED');
