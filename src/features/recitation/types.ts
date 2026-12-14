export type RecitationSearchMode = 'selected_ayah' | 'full_quran';

export interface AyahCandidateRecord {
  surahId: number;
  ayahNumber: number;
  arabicUthmani: string;
}

export type WordTextMatchStatus =
  | 'matched'
  | 'near_match'
  | 'missing_in_transcript';

export interface WordComparisonEntry {
  wordIndex: number;
  uthmaniWord: string;
  normalizedRefWord: string;
  matchedTranscriptWord: string | null;
  similarity: number;
  status: WordTextMatchStatus;
}

export interface AyahMatchCandidate {
  surahId: number;
  ayahNumber: number;
  arabicUthmani: string;
  similarityScore: number;
  wordOverlapRatio: number;
  matchedWordCount: number;
  referenceWordCount: number;
  wordComparisons: WordComparisonEntry[];
}

export interface TextualTajweedCue {
  ruleKey:
    | 'wajib_ghunnah'
    | 'iqlab_cue'
    | 'qalqalah_sukoon'
    | 'madd_mark'
    | 'noon_sakinah_idgham_candidate'
    | 'noon_sakinah_ikhfa_candidate';
  label: string;
  wordIndex: number;
  uthmaniWord: string;
  /** Explicitly separates orthographic cues from unimplemented acoustic verification. */
  verificationStatus: 'textual_rule_only_not_acoustically_verified';
}

export interface QuranMatchOutcome {
  mode: RecitationSearchMode;
  normalizedTranscript: string;
  candidates: AyahMatchCandidate[];
  bestMatch: AyahMatchCandidate | null;
  textualTajweedCues: TextualTajweedCue[];
}
