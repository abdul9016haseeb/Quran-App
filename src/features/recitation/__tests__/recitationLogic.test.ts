import type { WholeTakeAnalysisResult } from '../../../../modules/tajweed-engine/src';
import {
  buildDemoMistakePreview,
  decoderHypothesisToMistakeCards,
  demoWordDurationMs,
  formatRecitationTimer,
  formatSessionRangeLabel,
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
});
