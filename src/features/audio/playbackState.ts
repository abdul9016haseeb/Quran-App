export type PlaybackCompletionAction =
  | { readonly type: 'repeat'; readonly ayahNumber: number }
  | { readonly type: 'advance'; readonly ayahNumber: number }
  | { readonly type: 'stop' };

/**
 * Decides what should happen when an ayah finishes playing.
 * Reading `repeatOne` at completion time lets mid-ayah toggles take effect
 * cleanly without interrupting or restarting the currently playing audio.
 */
export function resolveCompletionAction(params: {
  activeAyah: number | null;
  ayahNumbers: readonly number[];
  repeatOne: boolean;
}): PlaybackCompletionAction {
  const { activeAyah, ayahNumbers, repeatOne } = params;
  if (activeAyah == null || ayahNumbers.length === 0) {
    return { type: 'stop' };
  }

  const index = ayahNumbers.indexOf(activeAyah);
  if (index < 0) {
    return { type: 'stop' };
  }

  if (repeatOne) {
    return { type: 'repeat', ayahNumber: activeAyah };
  }

  const nextAyah = ayahNumbers[index + 1];
  if (nextAyah == null) {
    return { type: 'stop' };
  }
  return { type: 'advance', ayahNumber: nextAyah };
}

/**
 * Computes the next or previous ayah within the current surah's ayah list.
 */
export function getSteppedAyah(
  activeAyah: number | null,
  ayahNumbers: readonly number[],
  direction: 1 | -1,
): number | null {
  if (ayahNumbers.length === 0) return null;
  if (activeAyah == null) return ayahNumbers[0] ?? null;
  const index = ayahNumbers.indexOf(activeAyah);
  if (index < 0) return ayahNumbers[0] ?? null;
  const nextIndex = (index + direction + ayahNumbers.length) % ayahNumbers.length;
  return ayahNumbers[nextIndex] ?? null;
}
