const ARABIC_NON_DAGGER_MARKS_RE =
  /[\u0610-\u061A\u0640\u064B-\u065F\u06D6-\u06ED]/g;
const ARABIC_STRIP_MARKS_RE =
  /[\u0610-\u061A\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g;

const ARABIC_LETTER_MAP: Readonly<Record<string, string>> = {
  '\u0622': '\u0627', // آ -> ا
  '\u0623': '\u0627', // أ -> ا
  '\u0625': '\u0627', // إ -> ا
  '\u0671': '\u0627', // ٱ (Alef Wasla) -> ا
  '\u0672': '\u0627', // ٲ -> ا
  '\u0673': '\u0627', // ٳ -> ا
  '\u0675': '\u0627', // ٵ -> ا
  '\u0649': '\u064A', // ى -> ي (matches Tanzil final Yeh & Alef Maqsura)
  '\u0629': '\u0647', // ة -> ه (Teh Marbuta folded symmetrically with search index)
};

const ARABIC_CHAR_RE = /[\u0622\u0623\u0625\u0629\u0649\u0671-\u0673\u0675]/g;

/**
 * Normalises Arabic characters for search and offline text matching without
 * modifying displayed Uthmani Arabic. Keep aligned with `scripts/build_quran_db.py`.
 */
export function normalizeArabicForSearch(text: string): string {
  return text
    .normalize('NFKC')
    .replace(ARABIC_STRIP_MARKS_RE, '')
    .replace(ARABIC_CHAR_RE, (ch) => ARABIC_LETTER_MAP[ch] ?? ch);
}

/**
 * Produces an Imlaei-spelled companion form (expanding Uthmani dagger Alef
 * `ٰ` and `وٰ` -> `ا`) for ASR transcript matching against Tanzil text.
 */
export function normalizeArabicImlaei(text: string): string {
  return text
    .normalize('NFKC')
    .replace(ARABIC_NON_DAGGER_MARKS_RE, '')
    .replace(/\u0649\u0670/g, '\u0649')
    .replace(/\u0648\u0670/g, '\u0627')
    .replace(/\u0670/g, '\u0627')
    .replace(ARABIC_CHAR_RE, (ch) => ARABIC_LETTER_MAP[ch] ?? ch);
}
