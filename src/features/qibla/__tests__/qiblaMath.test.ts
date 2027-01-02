import {
  computeQiblaTurnDelta,
  formatQiblaTurnGuidanceTamil,
  isAlignedWithQibla,
  normalizeDegrees,
  shortestAngleDelta,
  smoothHeading,
  unwrapAngle,
} from '../qiblaMath';

describe('qiblaMath', () => {
  test('normalises angles into [0, 360)', () => {
    expect(normalizeDegrees(0)).toBe(0);
    expect(normalizeDegrees(360)).toBe(0);
    expect(normalizeDegrees(-15)).toBe(345);
    expect(normalizeDegrees(725)).toBe(5);
  });

  test('computes shortest signed angle delta across north wrap-around', () => {
    expect(shortestAngleDelta(350, 10)).toBe(20);
    expect(shortestAngleDelta(10, 350)).toBe(-20);
    expect(shortestAngleDelta(0, 180)).toBe(180);
  });

  test('smooths heading smoothly across 359° -> 2° wrap', () => {
    const smoothed = smoothHeading(359, 2, 0.5);
    expect(smoothed).toBeCloseTo(0.5, 5);
    expect(smoothHeading(null, 294.4)).toBeCloseTo(294.4, 5);
  });

  test('unwraps angles continuously across north without snapping', () => {
    expect(unwrapAngle(355, 5)).toBe(365);
    expect(unwrapAngle(5, 355)).toBe(-5);
    expect(unwrapAngle(725, 10)).toBe(730);
  });

  test('detects Qibla alignment and prints left/right Tamil turn guidance', () => {
    expect(isAlignedWithQibla(294.4, 294.4)).toBe(true);
    expect(isAlignedWithQibla(298, 294.4)).toBe(true);
    expect(isAlignedWithQibla(280, 294.4)).toBe(false);
    expect(isAlignedWithQibla(null, 294.4)).toBe(false);

    expect(computeQiblaTurnDelta(280, 294.4)).toBeCloseTo(14.4, 1);
    expect(formatQiblaTurnGuidanceTamil(294, 294.4)).toBe(
      'கிப்லா திசையை நோக்கியுள்ளீர்கள்',
    );
    expect(formatQiblaTurnGuidanceTamil(280, 294.4)).toBe(
      'வலது புறம் 14° திரும்பவும்',
    );
    expect(formatQiblaTurnGuidanceTamil(310, 294.4)).toBe(
      'இடது புறம் 16° திரும்பவும்',
    );
  });
});
