import type { WholeTakeAnalysisResult } from '../../../../modules/tajweed-engine/src';
import {
  buildDemoMistakePreview,
  decoderHypothesisToMistakeCards,
  demoWordDurationMs,
  formatRecitationTimer,
  formatSessionRangeLabel,
  matchContinuousAyahStream,
  matchLiveTokensToReference,
  splitArabicWords,
  toArabicIndicDigits,
} from '../recitationLogic';

describe('recitationLogic', () => {
  test('splits Arabic words cleanly while preserving marks', () => {
    expect(splitArabicWords('  قُلْ  هُوَ\tٱللَّهُ  ')).toEqual([
      'قُلْ',
      'هُوَ',
      'ٱللَّهُ',
    ]);
  });

  test('clamps demo word durations to readable bounds', () => {
    expect(demoWordDurationMs('ا')).toBeGreaterThanOrEqual(600);
    expect(demoWordDurationMs('ا'.repeat(100))).toBeLessThanOrEqual(1500);
  });

  test('formats timer and Arabic-Indic ayah numbers', () => {
    expect(formatRecitationTimer(0)).toBe('00:00');
    expect(formatRecitationTimer(65)).toBe('01:05');
    expect(toArabicIndicDigits(1)).toBe('١');
    expect(toArabicIndicDigits(112)).toBe('١١٢');
    expect(formatSessionRangeLabel('அல்இக்லாஸ்', 1, 4)).toBe(
      'அல்இக்லாஸ் — 1 → அல்இக்லாஸ் — 4',
    );
  });

  test('builds clearly labelled demo mistakes from actual ayah words only', () => {
    const cards = buildDemoMistakePreview(
      112,
      1,
      'قُلْ هُوَ ٱللَّهُ أَحَدٌ',
    );
    expect(cards).toHaveLength(1);
    expect(cards[0]?.source).toBe('demo');
    expect(cards[0]?.expectedText).toBe('قُلْ هُوَ ٱللَّهُ أَحَدٌ');
    expect(cards[0]?.recitedText).toBe('قُلْ ٱللَّهُ أَحَدٌ');
  });

  test('maps decoderHypothesis diffs honestly without inventing recited Arabic text', () => {
    const mockResult = {
      recordId: 'rec-1',
      surah: 112,
      ayah: 1,
      decoderHypothesis: {
        version: 'decoder-hyp-v1',
        recordId: 'rec-1',
        surah: 112,
        ayah: 1,
        exactMatch: false,
        ambiguousAlignment: false,
        tiedStepCount: 0,
        editDistance: 3,
        referenceUnitCount: 16,
        decodedUnitCount: 16,
        substitutions: 3,
        omissions: 0,
        insertions: 0,
        filteredNonAcousticCount: 0,
        leadingInsertions: 0,
        changedWords: [
          {
            sdkWordIndex: 1,
            referenceUnits: [27, 33, 28, 31],
            decodedUnits: [3, 32, 11, 31],
            substitutions: 3,
            omissions: 0,
            insertions: 0,
            firstMs: 1720,
            lastMs: 1960,
            minConfidence: 0.85,
          },
        ],
        edits: [],
      },
    } as unknown as WholeTakeAnalysisResult;

    const cards = decoderHypothesisToMistakeCards(
      mockResult,
      'قُلْ هُوَ ٱللَّهُ أَحَدٌ',
    );
    expect(cards).toHaveLength(1);
    expect(cards[0]?.source).toBe('decoder');
    expect(cards[0]?.category).toBe('incorrect');
    expect(cards[0]?.sdkWordIndex).toBe(1);
    expect(cards[0]?.recitedText).toBeUndefined();
    expect(cards[0]?.diagnosticDetail).toContain('SDK சொல் #1');
    expect(cards[0]?.diagnosticDetail).toContain('1720–1960ms');
  });

  test('matches live settled tokens strictly in order and stops on mismatch', () => {
    const refWords = [
      { index: 0, units: [2, 3] },
      { index: 1, units: [4, 4, 5] }, // preserves valid double token
    ];

    // Partial match inside word 1
    const partial = matchLiveTokensToReference(refWords, [0, 2, 1, 3, 4], 2);
    expect(partial.status).toBe('tracking');
    expect(partial.matchedUnits).toBe(3);
    expect(partial.totalRefUnits).toBe(5);
    expect(partial.matchedWordCount).toBe(1);
    expect(partial.activeWordIndex).toBe(1);
    expect(partial.wordCountAligned).toBe(true);

    // Complete ayah plus extra units (mirrors Oppo live mic 1:1 I=20 take)
    const completePlusExtra = matchLiveTokensToReference(
      refWords,
      [2, 3, 4, 4, 5, 9, 10],
      2,
    );
    expect(completePlusExtra.status).toBe('ayah_complete');
    expect(completePlusExtra.matchedWordCount).toBe(2);
    expect(completePlusExtra.extraUnitsAfterAyah).toBe(2);

    // Mismatch halts strictly without unlocking remaining words
    const mismatch = matchLiveTokensToReference(refWords, [2, 3, 4, 9, 5], 2);
    expect(mismatch.status).toBe('mismatch');
    expect(mismatch.matchedUnits).toBe(3);
    expect(mismatch.matchedWordCount).toBe(1);
    expect(mismatch.mismatchWordIndex).toBe(1);

    // Unaligned SDK vs Mushaf word count never guesses word slots
    const unaligned = matchLiveTokensToReference(refWords, [2, 3], 4);
    expect(unaligned.wordCountAligned).toBe(false);
    expect(unaligned.status).toBe('unaligned_word_count');
    expect(unaligned.matchedWordCount).toBe(0);
    expect(unaligned.matchedUnits).toBe(2);
  });

  test('advances automatically across consecutive ayahs and stops honestly on mismatch', () => {
    const ayahRefs = [
      {
        ayahNumber: 1,
        mushafWordCount: 2,
        referenceWords: [
          { index: 0, units: [2, 3] },
          { index: 1, units: [4, 5] },
        ],
      },
      {
        ayahNumber: 2,
        mushafWordCount: 2,
        referenceWords: [
          { index: 0, units: [6, 7] },
          { index: 1, units: [8, 9] },
        ],
      },
      {
        ayahNumber: 3,
        mushafWordCount: 1,
        referenceWords: [{ index: 0, units: [10, 11] }],
      },
    ];

    // Recited all of ayah 1 + first word of ayah 2 → automatically advances to ayah 2!
    const midAyah2 = matchContinuousAyahStream(ayahRefs, [
      2, 3, 4, 5, 6, 7, 8,
    ]);
    expect(midAyah2.completedAyahNumbers).toEqual([1]);
    expect(midAyah2.activeOffset).toBe(1);
    expect(midAyah2.activeMatch.status).toBe('tracking');
    expect(midAyah2.activeMatch.matchedWordCount).toBe(1);
    expect(midAyah2.activeMatch.activeWordIndex).toBe(1);
    expect(midAyah2.allLoadedComplete).toBe(false);

    // Mismatch inside ayah 2 stays on ayah 2 and never jumps to ayah 3.
    const mismatchAyah2 = matchContinuousAyahStream(ayahRefs, [
      2, 3, 4, 5, 6, 99,
    ]);
    expect(mismatchAyah2.completedAyahNumbers).toEqual([1]);
    expect(mismatchAyah2.activeOffset).toBe(1);
    expect(mismatchAyah2.activeMatch.status).toBe('mismatch');
    expect(mismatchAyah2.activeMatch.mismatchWordIndex).toBe(0);

    // All three ayahs complete + 2 extra units reported cleanly.
    const allDone = matchContinuousAyahStream(ayahRefs, [
      2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
    ]);
    expect(allDone.completedAyahNumbers).toEqual([1, 2, 3]);
    expect(allDone.activeOffset).toBe(2);
    expect(allDone.allLoadedComplete).toBe(true);
    expect(allDone.activeMatch.extraUnitsAfterAyah).toBe(2);

    // Single waqf echo of ayah 1's final unit (mirrors Oppo 1:1->1:2 token 25 @ 5880ms)
    // is skipped ONLY when the next token matches ayah 2's opening unit.
    const waqfEcho = matchContinuousAyahStream(ayahRefs, [
      2, 3, 4, 5, 5, 6, 7, 8, 9,
    ]);
    expect(waqfEcho.completedAyahNumbers).toEqual([1, 2]);
    expect(waqfEcho.activeOffset).toBe(2);
    expect(waqfEcho.activeMatch.status).toBe('idle');

    // A non-echo wrong token at the boundary is NOT skipped.
    const wrongAfterAyah1 = matchContinuousAyahStream(ayahRefs, [
      2, 3, 4, 5, 99, 6, 7,
    ]);
    expect(wrongAfterAyah1.completedAyahNumbers).toEqual([1]);
    expect(wrongAfterAyah1.activeOffset).toBe(1);
    expect(wrongAfterAyah1.activeMatch.status).toBe('mismatch');
  });

  test('handles tajweed waqf echo, wasl vowel, and hamzat al-wasl onset without relaxing intra-ayah hamza', () => {
    const ayahWithHamza = [
      {
        ayahNumber: 1,
        mushafWordCount: 1,
        referenceWords: [{ index: 0, units: [11, 35, 25] }], // ... r ii m
      },
      {
        ayahNumber: 2,
        mushafWordCount: 2,
        referenceWords: [
          { index: 0, units: [2, 31, 24, 7] }, // ء a l ح (hamzat al-wasl onset)
          { index: 1, units: [31, 2, 31] }, // intra-ayah hamzat al-qat'
        ],
      },
    ];

    // Waqf echo (25) + soft vowel onset without glottal stop (31 instead of 2,31)
    // Mirrors real Oppo takes 7b8eff1b & 19b38679.
    const waqfPlusSoftOnset = matchContinuousAyahStream(ayahWithHamza, [
      11, 35, 25, 25, 31, 24, 7, 31, 2, 31,
    ]);
    expect(waqfPlusSoftOnset.completedAyahNumbers).toEqual([1, 2]);
    expect(waqfPlusSoftOnset.allLoadedComplete).toBe(true);

    // Crisp ibtida' glottal onset (2,31) also completes cleanly.
    const crispOnset = matchContinuousAyahStream(ayahWithHamza, [
      11, 35, 25, 25, 2, 31, 24, 7, 31, 2, 31,
    ]);
    expect(crispOnset.completedAyahNumbers).toEqual([1, 2]);
    expect(crispOnset.allLoadedComplete).toBe(true);

    // Wasl connecting kasra (32 = i) between ayah 1 and ayah 2 is accepted when ayah 2 starts right after.
    const waslLiaison = matchContinuousAyahStream(ayahWithHamza, [
      11, 35, 25, 32, 31, 24, 7, 31, 2, 31,
    ]);
    expect(waslLiaison.completedAyahNumbers).toEqual([1, 2]);

    // Wrong vowel (32=i instead of 31=a) MUST halt honestly.
    const wrongVowel = matchContinuousAyahStream(ayahWithHamza, [
      11, 35, 25, 32, 24, 7,
    ]);
    expect(wrongVowel.completedAyahNumbers).toEqual([1]);
    expect(wrongVowel.activeMatch.status).toBe('mismatch');

    // Missing intra-ayah hamzat al-qat' (word 1: [31, 2, 31] vs [31, 31]) MUST halt honestly.
    const missingInnerHamza = matchContinuousAyahStream(ayahWithHamza, [
      11, 35, 25, 31, 24, 7, 31, 31,
    ]);
    expect(missingInnerHamza.completedAyahNumbers).toEqual([1]);
    expect(missingInnerHamza.activeMatch.status).toBe('mismatch');
    expect(missingInnerHamza.activeMatch.mismatchWordIndex).toBe(1);

    // Lone trailing waqf echo before the user starts the next ayah stays idle
    // (mirrors Oppo take e936b97e ending on trailing ن after 1:2).
    const trailingEchoOnly = matchContinuousAyahStream(ayahWithHamza, [
      11, 35, 25, 25,
    ]);
    expect(trailingEchoOnly.completedAyahNumbers).toEqual([1]);
    expect(trailingEchoOnly.activeOffset).toBe(1);
    expect(trailingEchoOnly.activeMatch.status).toBe('idle');
    expect(trailingEchoOnly.activeMatch.mismatchWordIndex).toBeNull();
  });

  test('resyncs honestly on real 62:5 Imam #2 cluster glitches without faking mismatched words', () => {
    // Clean 41-unit prefix for w0..w6 (exact length verified from Row 13) +
    // verbatim SDK referenceUnits for w7..w22 from Waydroid JSONL export.
    const prefixLengths = [6, 7, 7, 8, 4, 3, 6]; // sum = 41
    let nextPrefixId = 100;
    const prefixWords = prefixLengths.map((len, index) => ({
      index,
      units: Array.from({ length: len }, () => {
        nextPrefixId += 1;
        return nextPrefixId;
      }),
    }));
    const w7to22 = [
      { index: 7, units: [23, 31, 25, 31, 5, 31, 24, 32] },
      { index: 8, units: [24, 7, 32, 25, 34, 11, 32] },
      { index: 9, units: [29, 31, 7, 25, 32, 24, 33] },
      { index: 10, units: [2, 31, 13, 21, 34, 11, 31, 25] },
      { index: 11, units: [3, 32, 2, 13, 31] },
      { index: 12, units: [25, 31, 5, 31, 24, 33] },
      { index: 13, units: [24, 22, 31, 28, 25, 32] },
      { index: 14, units: [24, 31, 10, 35, 26, 31] },
      { index: 15, units: [23, 31, 10, 31, 3, 36] },
      { index: 16, units: [3, 32, 2, 34, 29, 34, 4, 32] },
      { index: 17, units: [24, 34, 27, 32] },
      { index: 18, units: [28, 31, 24, 34, 27, 33] },
      { index: 19, units: [24, 34] },
      { index: 20, units: [29, 31, 27, 9, 32] },
      { index: 21, units: [24, 22, 31, 28, 25, 31] },
      { index: 22, units: [18, 34, 24, 32, 25, 35, 26] },
    ];
    const ref62_5 = [...prefixWords, ...w7to22];
    const prefixStream = prefixWords.flatMap((w) => w.units);

    // Exact Row 13 decoded stream: w7+w8 merged ل + dropped ح, w9 ح م->ه د, w10 ف->م + dropped م,
    // w11..w21 100% clean, w22 missing final ن (26).
    const imam2Decoded = [
      ...prefixStream,
      23, 31, 25, 31, 5, 31, // w7 without ل i
      24, 32, 25, 34, 11, 32, // w8 without ح (ل i merges with w7 end)
      29, 31, 27, 9, 32, 24, 33, // w9 ح م -> ه د
      2, 31, 13, 25, 34, 11, 31, // w10 ف -> م, missing final م
      ...w7to22.slice(4, 15).flatMap((w) => w.units), // w11..w21 clean
      18, 34, 24, 32, 25, 35, // w22 missing final ن
    ];

    const res = matchLiveTokensToReference(ref62_5, imam2Decoded, 23);
    expect(res.totalRefUnits).toBe(138);
    expect(res.resyncedPastMismatch).toBe(true);
    expect(res.status).toBe('mismatch'); // w22 still missing final ن
    expect(res.activeWordIndex).toBe(22);
    // Flagged words stay honestly marked — never turned green!
    expect(res.mismatchedWordIndices).toEqual([8, 9, 10]);
    // Words 0..7 AND 11..21 highlight cleanly instead of freezing at 49/138!
    expect(res.matchedWordIndices).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
    ]);
    expect(res.matchedUnits).toBeGreaterThanOrEqual(125);
    expect(res.matchedUnits).toBeLessThan(138);

    // Imam #1 partial take (ر -> ن on w8, no w11+ continuation) stays halted on w8.
    const imam1Decoded = [
      ...prefixStream,
      ...w7to22[0]!.units,
      24, 7, 32, 25, 34, 26, 32, // w8 ر(11) -> ن(26)
    ];
    const imam1 = matchLiveTokensToReference(ref62_5, imam1Decoded, 23);
    expect(imam1.status).toBe('mismatch');
    expect(imam1.resyncedPastMismatch).toBe(false);
    expect(imam1.matchedUnits).toBe(54);
    expect(imam1.mismatchWordIndex).toBe(8);
    expect(imam1.mismatchedWordIndices).toEqual([8]);
    expect(imam1.matchedWordIndices).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  test('auto-advances past a single-word substitution with >=75% match while preserving red flag, and blocks wrong-ayah takes', () => {
    const surahAyahs = [
      {
        ayahNumber: 1,
        mushafWordCount: 3,
        // Mirrors 85:1 (w0=9 units, w1=4 units, w2=6 units -> 19 units total)
        referenceWords: [
          { index: 0, units: [28, 31, 13, 13, 31, 25, 34, 2, 32] },
          { index: 1, units: [10, 34, 4, 32] },
          { index: 2, units: [24, 3, 33, 11, 36, 12] },
        ],
      },
      {
        ayahNumber: 2,
        mushafWordCount: 2,
        referenceWords: [
          { index: 0, units: [28, 31, 24, 29, 31, 28, 25] },
          { index: 1, units: [24, 25, 31, 28, 36, 9] },
        ],
      },
    ];

    // w0 substituted و(28)->ء(2), rest of ayah 1 clean, starting ayah 2.
    const stream = matchContinuousAyahStream(surahAyahs, [
      2, 31, 13, 13, 31, 25, 34, 2, 32,
      10, 34, 4, 32,
      24, 3, 33, 11, 36, 12,
      28, 31, 24, 29,
    ]);
    expect(stream.completedAyahNumbers).toEqual([1]);
    expect(stream.completedWithMismatchAyahNumbers).toEqual([1]);
    expect(stream.mismatchedWordsByAyah).toEqual({ 1: [0] });
    expect(stream.activeOffset).toBe(1);
    expect(stream.activeMatch.status).toBe('tracking');
    expect(stream.activeMatch.matchedUnits).toBe(4);

    // Wrong-ayah: reciting 112:1 against 1:1 (even with shared للaaه!) MUST NOT advance.
    const fatiha = [
      {
        ayahNumber: 1,
        mushafWordCount: 4,
        referenceWords: [
          { index: 0, units: [3, 32, 13, 25, 32] },
          { index: 1, units: [24, 24, 34, 27, 32] },
          { index: 2, units: [24, 11, 11, 31, 7, 25, 34, 26, 32] },
          { index: 3, units: [24, 11, 11, 31, 7, 35, 25] },
        ],
      },
      {
        ayahNumber: 2,
        mushafWordCount: 2,
        referenceWords: [
          { index: 0, units: [2, 31, 24, 7, 31, 25, 9, 33] },
          { index: 1, units: [24, 32, 24, 34, 27, 32] },
        ],
      },
    ];
    const wrongAyah112 = [22, 33, 24, 27, 33, 28, 31, 24, 24, 34, 27, 33, 2, 31, 7, 31, 9];
    const wrong = matchContinuousAyahStream(fatiha, wrongAyah112);
    expect(wrong.completedAyahNumbers).toEqual([]);
    expect(wrong.activeOffset).toBe(0);
    expect(wrong.activeMatch.status).toBe('mismatch');
    expect(wrong.activeMatch.matchedUnits / wrong.activeMatch.totalRefUnits).toBeLessThan(0.75);
  });

  test('blocks auto-advance when matched ratio falls below 75% without a valid next-ayah anchor', () => {
    const ayahs = [
      {
        ayahNumber: 1,
        mushafWordCount: 3,
        referenceWords: [
          { index: 0, units: [2, 3, 4, 5, 6, 7] },
          { index: 1, units: [8, 9, 10, 11, 12, 13] },
          { index: 2, units: [14, 15, 16, 17] },
        ],
      },
      {
        ayahNumber: 2,
        mushafWordCount: 1,
        referenceWords: [{ index: 0, units: [20, 21, 22, 23, 24, 25] }],
      },
    ];
    // Only w2 (4/16 = 25%) matches and no ayah-2 anchor follows -> MUST NOT advance!
    const lowCoverage = matchContinuousAyahStream(ayahs, [
      99, 98, 97, 96, 14, 15, 16, 17,
    ]);
    expect(lowCoverage.completedAyahNumbers).toEqual([]);
    expect(lowCoverage.skippedAyahNumbers).toEqual([]);
    expect(lowCoverage.activeOffset).toBe(0);
    expect(lowCoverage.activeMatch.status).toBe('ayah_complete_with_mismatch');
    expect(lowCoverage.activeMatch.mismatchedWordIndices).toEqual([0, 1]);
  });

  test('recovers across a collapsed ayah (Surah 77:16 -> 77:17) via inter-ayah lookahead while flagging skipped ayah red', () => {
    const surah77 = [
      {
        ayahNumber: 15,
        mushafWordCount: 3,
        referenceWords: [
          { index: 0, units: [28, 31, 29, 24, 33] },
          { index: 1, units: [29, 31, 28, 25, 31, 2, 32, 10, 32] },
          { index: 2, units: [24, 32, 24, 25, 33, 23, 31, 10, 32, 3, 35, 26] },
        ],
      },
      {
        ayahNumber: 16,
        mushafWordCount: 3,
        referenceWords: [
          { index: 0, units: [2, 31, 24, 31, 25] }, // أَلَمْ
          { index: 1, units: [26, 33, 27, 24, 32, 23, 32] }, // نُهْلِكِ
          { index: 2, units: [24, 2, 31, 28, 31, 24, 35, 26] }, // الْأَوَّلِينَ
        ],
      },
      {
        ayahNumber: 17,
        mushafWordCount: 3,
        referenceWords: [
          { index: 0, units: [5, 33, 25, 31] }, // ثُمَّ
          { index: 1, units: [26, 33, 4, 3, 32, 19, 33, 27, 33, 25, 33] }, // نُتْبِعُهُمُ
          { index: 2, units: [24, 2, 34, 8, 32, 11, 35, 26] }, // الْآخِرِينَ
        ],
      },
    ];

    // Real Row 26 pattern: 77:15 clean, 77:16 collapses to `a ل ك i ء a ل ii ن`,
    // then 77:17 starts cleanly (mirrors fresh Row 27).
    const stream = [
      ...surah77[0]!.referenceWords.flatMap((w) => w.units),
      31, 24, 23, 32, 2, 31, 24, 35, 26, // collapsed 77:16
      ...surah77[2]!.referenceWords.slice(0, 2).flatMap((w) => w.units), // clean 77:17 start
    ];

    const res = matchContinuousAyahStream(surah77, stream);
    expect(res.completedAyahNumbers).toEqual([15]); // 77:16 NEVER marked completed!
    expect(res.skippedAyahNumbers).toEqual([16]);
    expect(res.mismatchedWordsByAyah[16]).toEqual([0, 1, 2]);
    expect(res.mismatchSeveritiesByAyah[16]).toEqual({
      0: 'major',
      1: 'major',
      2: 'major',
    });
    expect(res.activeOffset).toBe(2); // smoothly tracking 77:17!
    expect(res.activeMatch.status).toBe('tracking');
    expect(res.activeMatch.matchedWordIndices).toEqual([0, 1]);

    // Wrong-ayah guard: reciting 112:1 against 1:1..1:3 must NOT jump ahead.
    const fatiha = [
      {
        ayahNumber: 1,
        mushafWordCount: 2,
        referenceWords: [
          { index: 0, units: [3, 32, 13, 25, 32] },
          { index: 1, units: [24, 24, 34, 27, 32] },
        ],
      },
      {
        ayahNumber: 2,
        mushafWordCount: 2,
        referenceWords: [
          { index: 0, units: [2, 31, 24, 7, 31, 25, 9, 33] },
          { index: 1, units: [24, 32, 24, 34, 27, 32] },
        ],
      },
      {
        ayahNumber: 3,
        mushafWordCount: 1,
        referenceWords: [{ index: 0, units: [24, 11, 11, 31, 7, 25, 34, 26, 32] }],
      },
    ];
    const wrong = matchContinuousAyahStream(fatiha, [
      22, 33, 24, 27, 33, 28, 31, 24, 24, 34, 27, 33, 2, 31, 7, 31, 9,
    ]);
    expect(wrong.skippedAyahNumbers).toEqual([]);
    expect(wrong.activeOffset).toBe(0);
    expect(wrong.activeMatch.status).toBe('mismatch');
  });

  test('classifies single short-vowel diffs as minor (amber) while keeping consonants, long vowels, and multi-unit diffs major (red)', () => {
    // Mirrors 62:6 owner w12 (`فَتَمَنَّوُا۟ ٱلْمَوْتَ`): only final short vowel u(33) dropped!
    const ayah62_6_pair = [
      {
        ayahNumber: 6,
        mushafWordCount: 3,
        referenceWords: [
          { index: 5, units: [15, 31, 19, 31, 25, 4, 33, 25] }, // ز a ع a م ت u م
          { index: 12, units: [21, 31, 4, 31, 25, 31, 26, 31, 28, 33] }, // ف a ت a م a ن a و u
          { index: 13, units: [24, 25, 31, 28, 4, 31] }, // ل م a و ت a
        ],
      },
    ];

    // Both w0 (a->i flip) and w1 (dropped trailing u before w2) are single short-vowel diffs -> minor!
    const minorOnly = matchContinuousAyahStream(ayah62_6_pair, [
      15, 32, 19, 31, 25, 4, 33, 25, // w0: a(31) -> i(32)
      21, 31, 4, 31, 25, 31, 26, 31, 28, // w1: trailing u(33) dropped
      24, 25, 31, 28, 4, 31, // w2 clean
    ]);
    expect(minorOnly.activeMatch.status).toBe('ayah_complete_with_mismatch');
    expect(minorOnly.activeMatch.mismatchedWordIndices).toEqual([0, 1]);
    expect(minorOnly.activeMatch.wordMismatchSeverities).toEqual({
      0: 'minor',
      1: 'minor',
    });
    expect(minorOnly.mismatchSeveritiesByAyah).toEqual({
      6: { 0: 'minor', 1: 'minor' },
    });

    // Long vowel aa(34) -> a(31) (mirrors 76:5 w7 كَافُورًا) MUST remain major!
    const longVowelRef = [
      { index: 0, units: [23, 34, 21, 36, 11, 31] },
      { index: 1, units: [25, 31, 13, 4, 31, 11, 34] },
    ];
    const longVowelDiff = matchLiveTokensToReference(
      longVowelRef,
      [23, 31, 21, 36, 11, 31, 25, 31, 13, 4, 31, 11, 34],
      2,
    );
    expect(longVowelDiff.wordMismatchSeverities).toEqual({ 0: 'major' });

    // Consonant substitution ر(11) -> ن(26) MUST remain major!
    const consonantRef = [
      { index: 0, units: [24, 7, 32, 25, 34, 11, 32] },
      { index: 1, units: [29, 31, 7, 25, 32, 24, 33] },
    ];
    const consonantDiff = matchLiveTokensToReference(
      consonantRef,
      [24, 7, 32, 25, 34, 26, 32, 29, 31, 7, 25, 32, 24, 33],
      2,
    );
    expect(consonantDiff.wordMismatchSeverities).toEqual({ 0: 'major' });

    // Two separate short-vowel slips in the same word MUST escalate to major!
    const twoVowelsInOneWord = matchLiveTokensToReference(
      [
        { index: 0, units: [21, 31, 4, 31, 25, 31, 26, 31, 28, 33] },
        { index: 1, units: [24, 25, 31, 28, 4, 31] },
      ],
      [21, 32, 4, 31, 25, 31, 26, 31, 28, 24, 25, 31, 28, 4, 31],
      2,
    );
    expect(twoVowelsInOneWord.wordMismatchSeverities).toEqual({ 0: 'major' });
  });

  test('prevents a short ayah from swallowing the next ayah via a repeated closing word (Row 28 77:13 -> 77:14)', () => {
    const surah77Pair = [
      {
        ayahNumber: 13,
        mushafWordCount: 2,
        referenceWords: [
          { index: 0, units: [24, 32, 29, 31, 28, 25, 32] }, // ل i ي a و م i
          { index: 1, units: [24, 21, 31, 15, 24] }, // ل ف a ص ل
        ],
      },
      {
        ayahNumber: 14,
        mushafWordCount: 5,
        referenceWords: [
          { index: 0, units: [28, 31, 25, 34] }, // و a م aa
          { index: 1, units: [2, 31, 9, 11, 34, 23, 31] }, // ء a د ر aa ك a
          { index: 2, units: [25, 34] }, // م aa
          { index: 3, units: [29, 31, 28, 25, 33] }, // ي a و م u
          { index: 4, units: [24, 21, 31, 15, 24] }, // ل ف a ص ل
        ],
      },
      {
        ayahNumber: 15,
        mushafWordCount: 3,
        referenceWords: [
          { index: 0, units: [28, 31, 29, 24, 33] }, // و a ي ل u
          { index: 1, units: [29, 31, 28, 25, 31, 2, 32, 10, 32] },
          { index: 2, units: [24, 32, 24, 25, 33, 23, 31, 10, 32, 3, 35, 26] },
        ],
      },
    ];

    // Exact Row 28 pattern: 77:13 misreads `ف ص` as `ت`, 77:14 drops `aa` in `وَمَآ`,
    // then 77:14 finishes cleanly and 77:15 starts with `و a ل u`.
    const stream = [
      24, 32, 29, 31, 28, 25, 32, 24, 4, 31, 24, // 77:13 with `ف ص` -> `ت`
      28, 31, 25, 2, 31, 9, 11, 34, 23, 31, 25, 34, 29, 31, 28, 25, 33, 24, 21, 31, 15, 24, // 77:14 missing `aa`
      28, 31, 24, 33, // 77:15 start `و a ل u`
    ];

    const res = matchContinuousAyahStream(surah77Pair, stream);
    expect(res.skippedAyahNumbers).toEqual([13]);
    expect(res.completedAyahNumbers).toEqual([14]);
    expect(res.mismatchedWordsByAyah[14]).toEqual([0]);
    expect(res.activeOffset).toBe(2); // 77:15
    expect(res.activeMatch.matchedUnits).toBe(2); // `و a` matched, stops at `ل` != `ي`
  });

  test('recovers on Row 29 77:19 -> 77:20 collapsed start via unique interior anchor AND handles clean current-ayah replay', () => {
    const ayah19 = {
      ayahNumber: 19,
      mushafWordCount: 3,
      referenceWords: [
        { index: 0, units: [28, 31, 29, 24, 33] }, // و a ي ل u
        { index: 1, units: [29, 31, 28, 25, 31, 2, 32, 10, 32] }, // ي a و م a ء i ذ i
        { index: 2, units: [24, 32, 24, 25, 33, 23, 31, 10, 32, 3, 35, 26] }, // ل i ل م u ك a ذ i ب ii ن
      ],
    };
    const ayah20 = {
      ayahNumber: 20,
      mushafWordCount: 4,
      referenceWords: [
        { index: 0, units: [2, 31, 24, 31, 25] }, // أَلَمْ
        { index: 1, units: [26, 31, 8, 24, 33, 22, 23, 33, 25] }, // نَخْلُقكُّم
        { index: 2, units: [25, 32, 25, 34, 2, 32] }, // مِّن مَّآءٍ
        { index: 3, units: [25, 31, 27, 35, 26] }, // مَّهِينٍ
      ],
    };
    const ayah21 = {
      ayahNumber: 21,
      mushafWordCount: 4,
      referenceWords: [
        { index: 0, units: [21, 31, 6, 19, 31, 24, 26, 34, 27, 33] },
        { index: 1, units: [21, 35] },
        { index: 2, units: [22, 31, 11, 34, 11, 32] },
        { index: 3, units: [25, 31, 23, 35, 26] },
      ],
    };

    // Case 1: 77:19 mangled (14/26), 77:20 opening collapsed, BUT `مِّن مَّآءٍ مَّهِينٍ`
    // matches cleanly (11 unique units) -> jumps onto 77:20 instead of freezing on 77:19!
    const collapsed20 = matchContinuousAyahStream(
      [ayah19, ayah20, ayah21],
      [
        28, 31, 32, 10, 32, ...ayah19.referenceWords[2]!.units, // 77:19 missing يَوْمَ
        31, 31, 25, 26, 31, 24, 33, 23, 33, // 77:20 collapsed start
        25, 32, 25, 34, 2, 32, 25, 31, 27, 35, 26, // 77:20 clean `مِّن مَّآءٍ مَّهِينٍ`
      ],
    );
    expect(collapsed20.completedAyahNumbers).toEqual([]);
    expect(collapsed20.skippedAyahNumbers).toEqual([19]);
    expect(collapsed20.activeOffset).toBe(1); // 77:20!
    expect(collapsed20.activeMatch.status).toBe('ayah_complete_with_mismatch');
    expect(collapsed20.activeMatch.matchedWordIndices).toEqual([2, 3]);

    // Case 2: Reader pauses and replays 77:19 cleanly (26/26) while mic stays ON!
    const replayed19 = matchContinuousAyahStream(
      [ayah19, ayah20, ayah21],
      [
        28, 31, 32, 10, 32, ...ayah19.referenceWords[2]!.units, // mangled 77:19
        ...ayah19.referenceWords.flatMap((w) => w.units), // clean 77:19 retry!
        ...ayah20.referenceWords[0]!.units, // entering 77:20!
      ],
    );
    expect(replayed19.skippedAyahNumbers).toEqual([]);
    expect(replayed19.completedAyahNumbers).toEqual([19]);
    expect(replayed19.activeOffset).toBe(1); // smoothly tracking 77:20!
    expect(replayed19.activeMatch.matchedWordIndices).toEqual([0]);

    // Case 3: Repeated chorus (`لِّلْمُكَذِّبِينَ`) shared between current and next ayah
    // MUST NOT trigger a false Pass B interior jump!
    const chorusAyahNext = {
      ayahNumber: 20,
      mushafWordCount: 2,
      referenceWords: [
        { index: 0, units: [99, 98, 97, 96, 95, 94, 93] },
        { index: 1, units: [...ayah19.referenceWords[2]!.units] }, // repeated chorus!
      ],
    };
    const noChorusJump = matchContinuousAyahStream(
      [ayah19, chorusAyahNext],
      [
        28, 31, 32, 10, 32, ...ayah19.referenceWords[2]!.units, // partial 77:19
        1, 88, 87, 86, ...ayah19.referenceWords[2]!.units, // repeated chorus only, NOT 77:20 opening
      ],
    );
    expect(noChorusJump.skippedAyahNumbers).toEqual([]);
  });

  test('does not self-jump or paint previous ayah all red when consecutive ayahs share an opening (77:29 -> 77:30)', () => {
    // 77:29 and 77:30 both begin with `ٱنطَلِقُوٓا۟ إِلَىٰ` (shared 10-unit prefix).
    const sharedOpening = [26, 16, 31, 24, 32, 22, 35, 2, 32, 24, 34];
    const ayah29 = {
      ayahNumber: 29,
      mushafWordCount: 5,
      referenceWords: [
        { index: 0, units: [26, 16, 31, 24, 32, 22, 35] }, // ٱنطَلِقُوٓا۟
        { index: 1, units: [2, 32, 24, 34] }, // إِلَىٰ
        { index: 2, units: [25, 34, 23, 33, 26, 4, 33, 25] }, // مَا كُنتُم
        { index: 3, units: [3, 32, 27, 35] }, // بِهِۦ
        { index: 4, units: [4, 33, 23, 31, 10, 32, 3, 35, 26] }, // تُكَذِّبُونَ
      ],
    };
    const ayah30 = {
      ayahNumber: 30,
      mushafWordCount: 4,
      referenceWords: [
        { index: 0, units: [26, 16, 31, 24, 32, 22, 35] }, // ٱنطَلِقُوٓا۟
        { index: 1, units: [2, 32, 24, 34] }, // إِلَىٰ
        { index: 2, units: [18, 32, 24, 32] }, // ظِلٍّ
        { index: 3, units: [10, 35, 5, 31, 24, 34, 5, 32] }, // ذِى ثَلَٰثِ
      ],
    };

    // Case 1: Still reciting 77:29, word 2 has a mismatch -> MUST stay on 77:29,
    // NOT falsely match 77:29's own opening as 77:30 and paint 77:29 all red!
    const mid29 = matchContinuousAyahStream(
      [ayah29, ayah30],
      [...sharedOpening, 25, 34, 23, 33, 99, 4, 33, 25],
    );
    expect(mid29.activeOffset).toBe(0);
    expect(mid29.skippedAyahNumbers).toEqual([]);
    expect(mid29.activeMatch.matchedWordIndices).toEqual([0, 1]);

    // Case 2: 77:29 finishes words 0..3 cleanly and stalls on word 4 (`تُكَذِّبُونَ`),
    // then 77:30 starts cleanly -> advances to 77:30 while keeping words 0..3 green
    // (NOT wiping all 5 words red!).
    const advanceTo30 = matchContinuousAyahStream(
      [ayah29, ayah30],
      [
        ...ayah29.referenceWords[0]!.units,
        ...ayah29.referenceWords[1]!.units,
        ...ayah29.referenceWords[2]!.units,
        ...ayah29.referenceWords[3]!.units,
        4, 33, 23, 31, // truncated last word of 77:29
        ...ayah30.referenceWords[0]!.units,
        ...ayah30.referenceWords[1]!.units,
        ...ayah30.referenceWords[2]!.units,
      ],
    );
    expect(advanceTo30.activeOffset).toBe(1);
    expect(advanceTo30.skippedAyahNumbers).toEqual([]);
    expect(advanceTo30.completedAyahNumbers).toEqual([29]);
    expect(advanceTo30.mismatchedWordsByAyah[29]).toEqual([4]);
  });

  test('does not jump from 77:47 over 77:48 to identical 77:49 on its own opening', () => {
    const refrain = [
      { index: 0, units: [28, 31, 29, 24, 33] },
      { index: 1, units: [29, 31, 28, 25, 31, 2, 32, 10, 32] },
      { index: 2, units: [24, 32, 24, 25, 33, 23, 31, 10, 32, 3, 35, 26] },
    ];
    const ayah47 = { ayahNumber: 47, mushafWordCount: 3, referenceWords: refrain };
    const ayah48 = {
      ayahNumber: 48,
      mushafWordCount: 3,
      referenceWords: [
        { index: 0, units: [28, 31, 2, 32, 10, 34] },
        { index: 1, units: [22, 35, 24, 31] },
        { index: 2, units: [24, 31, 27, 33, 25, 33] },
      ],
    };
    const ayah49 = { ayahNumber: 49, mushafWordCount: 3, referenceWords: refrain };

    const res = matchContinuousAyahStream(
      [ayah47, ayah48, ayah49],
      [28, 31, 29, 24, 33, 29, 31, 28, 25, 31, 99, 32],
    );
    expect(res.activeOffset).toBe(0);
    expect(res.skippedAyahNumbers).toEqual([]);
  });

  test('skips wasl tanween nasal (izhar ن / ikhfa ں / iqlab م) after -ًا ayah endings so إِنَّا matches cleanly (Surah 76:1 -> 76:2 -> 76:3)', () => {
    const ayah1 = {
      ayahNumber: 1,
      mushafWordCount: 2,
      referenceWords: [
        { index: 0, units: [14, 31, 29, 2, 31] }, // شَيْـًٔا
        { index: 1, units: [25, 31, 10, 23, 36, 11, 34] }, // مَّذْكُورًا (waqf ends in aa=34)
      ],
    };
    const ayah2 = {
      ayahNumber: 2,
      mushafWordCount: 2,
      referenceWords: [
        { index: 0, units: [2, 32, 26, 34] }, // إِنَّا
        { index: 1, units: [3, 31, 15, 35, 11, 34] }, // بَصِيرًا (waqf ends in aa=34)
      ],
    };
    const ayah3 = {
      ayahNumber: 3,
      mushafWordCount: 2,
      referenceWords: [
        { index: 0, units: [2, 32, 26, 34] }, // إِنَّا
        { index: 1, units: [27, 31, 9, 31, 29, 26, 34] }, // هَدَيْنَٰهُ (abbreviated)
      ],
    };

    // Exact Row 105 / 107 pattern: imam connects `-ًا` straight into `إِنَّا` -> `aa ن ء i ن aa`!
    const waslStream = [
      14, 31, 29, 2, 31, 25, 31, 10, 23, 36, 11, 34, // 76:1
      26, // *izhar halqi* tanween `ن`
      2, 32, 26, 34, 3, 31, 15, 35, 11, 34, // 76:2
      26, // *izhar halqi* tanween `ن`
      2, 32, 26, 34, 27, 31, 9, 31, 29, 26, 34, // 76:3
    ];
    const res = matchContinuousAyahStream([ayah1, ayah2, ayah3], waslStream);
    expect(res.completedAyahNumbers).toEqual([1, 2, 3]);
    expect(res.completedWithMismatchAyahNumbers).toEqual([]);
    expect(res.skippedAyahNumbers).toEqual([]);
    expect(res.mismatchedWordsByAyah).toEqual({});
    expect(res.allLoadedComplete).toBe(true);

    // Safety guard: MUST NOT skip `ن` if the next ayah genuinely starts with `ن`!
    const nextStartsWithNun = {
      ayahNumber: 2,
      mushafWordCount: 1,
      referenceWords: [{ index: 0, units: [26, 31, 14, 31, 11, 34] }],
    };
    const nunSafe = matchContinuousAyahStream(
      [ayah1, nextStartsWithNun],
      [14, 31, 29, 2, 31, 25, 31, 10, 23, 36, 11, 34, 26, 31, 14, 31, 11, 34],
    );
    expect(nunSafe.completedAyahNumbers).toEqual([1, 2]);
    expect(nunSafe.mismatchedWordsByAyah).toEqual({});

    // Across a silent session rotation after `-ًا`, leading `ن` (26) before `إِنَّآ` is skipped cleanly.
    const rotated = matchContinuousAyahStream(
      [ayah2],
      [26, 2, 32, 26, 34, 3, 31, 15, 35, 11, 34],
      0,
      1,
      { prevAyahEndsWithTanweenIwad: true },
    );
    expect(rotated.completedAyahNumbers).toEqual([2]);
    expect(rotated.mismatchedWordsByAyah).toEqual({});
    expect(rotated.allLoadedComplete).toBe(true);
  });
});
