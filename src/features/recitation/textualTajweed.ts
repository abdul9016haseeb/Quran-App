import type { TextualTajweedCue } from './types';

const SHADDAH = '\u0651';
const SUKOON_MARKS = /[\u0652\u06E1]/;
const QALQALAH_LETTERS = new Set(['ق', 'ط', 'ب', 'ج', 'د']);
const MADD_MARKS_RE = /[\u0653\u0670]/;
const IQLAB_MEEM = '\u06E2';
const IDGHAM_LETTERS = new Set(['ي', 'ن', 'م', 'و', 'ل', 'ر']);
const IZHAR_LETTERS = new Set(['ء', 'أ', 'إ', 'آ', 'ه', 'ع', 'ح', 'غ', 'خ']);
const ARABIC_LETTER_RE = /[\u0621-\u064A\u0671]/;

/**
 * Extracts deterministic orthographic Tajweed *rule cues* from Tanzil Uthmani
 * text. Strictly separates textual rule loci from acoustic pronunciation
 * verification (which is NOT implemented in the PoC).
 */
export function extractTextualTajweedCues(
  uthmaniAyahText: string,
): TextualTajweedCue[] {
  const words = uthmaniAyahText.trim().split(/\s+/).filter(Boolean);
  const cues: TextualTajweedCue[] = [];

  for (let wIdx = 0; wIdx < words.length; wIdx++) {
    const word = words[wIdx]!;
    const wordNumber = wIdx + 1;

    if (word.includes(`ن${SHADDAH}`) || word.includes(`م${SHADDAH}`)) {
      cues.push({
        ruleKey: 'wajib_ghunnah',
        label: 'Textual cue: Wajib Ghunnah (نّ / مّ)',
        wordIndex: wordNumber,
        uthmaniWord: word,
        verificationStatus: 'textual_rule_only_not_acoustically_verified',
      });
    }

    if (word.includes(IQLAB_MEEM)) {
      cues.push({
        ruleKey: 'iqlab_cue',
        label: 'Textual cue: Iqlab sign (ۢ)',
        wordIndex: wordNumber,
        uthmaniWord: word,
        verificationStatus: 'textual_rule_only_not_acoustically_verified',
      });
    }

    if (MADD_MARKS_RE.test(word)) {
      cues.push({
        ruleKey: 'madd_mark',
        label: 'Textual cue: Madd sign present (ٰ / ٓ)',
        wordIndex: wordNumber,
        uthmaniWord: word,
        verificationStatus: 'textual_rule_only_not_acoustically_verified',
      });
    }

    const chars = Array.from(word);
    for (let cIdx = 0; cIdx < chars.length; cIdx++) {
      const ch = chars[cIdx]!;
      const next = chars[cIdx + 1] ?? '';

      if (QALQALAH_LETTERS.has(ch) && SUKOON_MARKS.test(next)) {
        cues.push({
          ruleKey: 'qalqalah_sukoon',
          label: `Textual cue: Qalqalah candidate (${ch})`,
          wordIndex: wordNumber,
          uthmaniWord: word,
          verificationStatus: 'textual_rule_only_not_acoustically_verified',
        });
      }

      if (ch === 'ن' && SUKOON_MARKS.test(next)) {
        const followingLetter = findNextBaseLetter(
          chars,
          cIdx + 2,
          words[wIdx + 1],
        );
        if (followingLetter) {
          if (IDGHAM_LETTERS.has(followingLetter)) {
            cues.push({
              ruleKey: 'noon_sakinah_idgham_candidate',
              label: `Textual cue: Noon Sakinah + ${followingLetter} (Idgham locus)`,
              wordIndex: wordNumber,
              uthmaniWord: word,
              verificationStatus: 'textual_rule_only_not_acoustically_verified',
            });
          } else if (
            !IZHAR_LETTERS.has(followingLetter) &&
            followingLetter !== 'ب'
          ) {
            cues.push({
              ruleKey: 'noon_sakinah_ikhfa_candidate',
              label: `Textual cue: Noon Sakinah + ${followingLetter} (Ikhfa locus)`,
              wordIndex: wordNumber,
              uthmaniWord: word,
              verificationStatus: 'textual_rule_only_not_acoustically_verified',
            });
          }
        }
      }
    }
  }

  return cues;
}

function findNextBaseLetter(
  wordChars: string[],
  startIdx: number,
  nextWord?: string,
): string | null {
  for (let i = startIdx; i < wordChars.length; i++) {
    if (ARABIC_LETTER_RE.test(wordChars[i]!)) {
      return wordChars[i]!;
    }
  }
  if (nextWord) {
    for (const ch of Array.from(nextWord)) {
      if (ARABIC_LETTER_RE.test(ch)) {
        return ch;
      }
    }
  }
  return null;
}
