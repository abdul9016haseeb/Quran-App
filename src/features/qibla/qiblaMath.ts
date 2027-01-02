/**
 * Pure angle helpers for the live Qibla compass. Free of native imports so
 * wrap-around, smoothing, and alignment logic are unit-testable without hardware.
 */

export const QIBLA_ALIGNED_THRESHOLD_DEG = 5;
export const DEFAULT_HEADING_SMOOTHING = 0.55;

/** Normalises any angle in degrees into [0, 360). */
export function normalizeDegrees(degrees: number): number {
  const mod = degrees % 360;
  return mod < 0 ? mod + 360 : mod;
}

/**
 * Shortest signed angular difference from `fromDeg` to `toDeg`, in (-180, 180].
 * Positive means turn clockwise (right); negative means turn counter-clockwise (left).
 */
export function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  let delta = normalizeDegrees(toDeg) - normalizeDegrees(fromDeg);
  if (delta > 180) delta -= 360;
  if (delta <= -180) delta += 360;
  return delta;
}

/** Circular low-pass filter handling 359° <-> 0° wrap-around without snapping. */
export function smoothHeading(
  previousDeg: number | null,
  nextDeg: number,
  alpha = DEFAULT_HEADING_SMOOTHING,
): number {
  const target = normalizeDegrees(nextDeg);
  if (previousDeg == null || !Number.isFinite(previousDeg)) {
    return target;
  }
  const delta = shortestAngleDelta(previousDeg, target);
  return normalizeDegrees(previousDeg + delta * alpha);
}

/**
 * Unwraps `nextDeg` relative to a continuous `previousUnwrapped` angle so
 * native `Animated` rotation takes the shortest path across 359° <-> 0°.
 */
export function unwrapAngle(
  previousUnwrapped: number,
  nextDeg: number,
): number {
  return previousUnwrapped + shortestAngleDelta(previousUnwrapped, nextDeg);
}

/** Computes signed turn angle needed to face `qiblaBearing` from current `heading`. */
export function computeQiblaTurnDelta(
  heading: number,
  qiblaBearing: number,
): number {
  return shortestAngleDelta(heading, qiblaBearing);
}

export function isAlignedWithQibla(
  heading: number | null,
  qiblaBearing: number,
  thresholdDeg = QIBLA_ALIGNED_THRESHOLD_DEG,
): boolean {
  if (heading == null) return false;
  return Math.abs(computeQiblaTurnDelta(heading, qiblaBearing)) <= thresholdDeg;
}

/** Concise Tamil guidance telling the user how to turn toward the Qibla. */
export function formatQiblaTurnGuidanceTamil(
  heading: number,
  qiblaBearing: number,
  thresholdDeg = QIBLA_ALIGNED_THRESHOLD_DEG,
): string {
  const delta = computeQiblaTurnDelta(heading, qiblaBearing);
  const absRounded = Math.round(Math.abs(delta));
  if (Math.abs(delta) <= thresholdDeg || absRounded === 0) {
    return 'கிப்லா திசையை நோக்கியுள்ளீர்கள்';
  }
  return delta > 0
    ? `வலது புறம் ${absRounded}° திரும்பவும்`
    : `இடது புறம் ${absRounded}° திரும்பவும்`;
}
