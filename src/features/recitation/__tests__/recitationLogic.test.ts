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
});
