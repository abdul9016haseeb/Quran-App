import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import type { FlatList } from 'react-native';

import type { Ayah } from '../../types/content';

/**
 * Breathing space (in dp) kept below the fixed ScreenHeader when aligning the
 * start of an active ayah to the top of the reading area.
 */
const TOP_ALIGN_VIEW_OFFSET_PX = 12;
const MAX_RETRY_PER_PLAYBACK_SCROLL = 3;
const MAX_RETRY_PER_TARGET_SCROLL = 12;
const RETRY_DELAY_MS = 80;

interface UseAyahAutoscrollOptions {
  surahId: number;
  ayahNumbers: readonly number[];
  activeAyah: number | null;
  isPlaying: boolean;
  targetAyah?: number | null;
}

export interface AyahAutoscrollState {
  setFlatListRef: (node: FlatList<Ayah> | null) => void;
  onScrollToIndexFailed: (info: {
    index: number;
    highestMeasuredFrameIndex: number;
    averageItemLength: number;
  }) => void;
}

/**
 * Aligns the beginning of each newly playing ayah to the top of the FlatList
 * reading area (below the fixed header) without interfering with manual
 * scrolling or attaching per-row measurement refs.
 */
export function useAyahAutoscroll({
  surahId,
  ayahNumbers,
  activeAyah,
  isPlaying,
  targetAyah = null,
}: UseAyahAutoscrollOptions): AyahAutoscrollState {
  const flatListRef = useRef<FlatList<Ayah> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRequestIdRef = useRef(0);
  const retryTrackerRef = useRef({ requestId: -1, count: 0 });
  const lastScrolledKeyRef = useRef<string | null>(null);
  const lastTargetKeyRef = useRef<string | null>(null);
  const targetScrollRequestIdRef = useRef<number | null>(null);
  const previousSurahIdRef = useRef(surahId);
  const wasPlayingRef = useRef(false);
  const isPlayingRef = useRef(isPlaying);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const ayahIndexByNumber = useMemo(() => {
    const indexMap = new Map<number, number>();
    ayahNumbers.forEach((ayahNumber, index) => {
      indexMap.set(ayahNumber, index);
    });
    return indexMap;
  }, [ayahNumbers]);

  const clearPendingRetry = useCallback(() => {
    if (retryTimerRef.current != null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const invalidatePendingScrolls = useCallback(() => {
    clearPendingRetry();
    scrollRequestIdRef.current += 1;
  }, [clearPendingRetry]);

  useEffect(() => {
    return () => {
      clearPendingRetry();
      scrollRequestIdRef.current += 1;
    };
  }, [clearPendingRetry]);

  const setFlatListRef = useCallback((node: FlatList<Ayah> | null) => {
    flatListRef.current = node;
  }, []);

  const scrollToTopOfReadingArea = useCallback(
    (ayahNumber: number, mode: 'playback' | 'target'): boolean => {
      const index = ayahIndexByNumber.get(ayahNumber);
      if (index == null || index < 0) return false;

      const list = flatListRef.current;
      if (!list) return false;

      clearPendingRetry();
      const requestId = ++scrollRequestIdRef.current;
      targetScrollRequestIdRef.current =
        mode === 'target' ? requestId : null;

      list.scrollToIndex({
        index,
        animated: mode === 'playback',
        viewPosition: 0,
        viewOffset: TOP_ALIGN_VIEW_OFFSET_PX,
      });

      // Keep retry tracker bound to this request id if FlatList needs an offscreen jump.
      retryTrackerRef.current = { requestId, count: 0 };
      return true;
    },
    [ayahIndexByNumber, clearPendingRetry],
  );

  // Reset tracking when navigating to another surah.
  useEffect(() => {
    if (previousSurahIdRef.current === surahId) return;
    previousSurahIdRef.current = surahId;
    invalidatePendingScrolls();
    targetScrollRequestIdRef.current = null;
    lastScrolledKeyRef.current = null;
    lastTargetKeyRef.current = null;
    wasPlayingRef.current = false;
  }, [invalidatePendingScrolls, surahId]);

  // Trigger top-aligned scroll only when playback starts/resumes or activeAyah changes.
  useEffect(() => {
    const wasPlaying = wasPlayingRef.current;
    wasPlayingRef.current = isPlaying;

    if (!isPlaying || activeAyah == null) {
      // Do not cancel an in-flight Search/Bookmark deep-link scroll when playback is idle.
      if (targetScrollRequestIdRef.current == null || wasPlaying) {
        invalidatePendingScrolls();
        targetScrollRequestIdRef.current = null;
      }
      if (activeAyah == null) {
        lastScrolledKeyRef.current = null;
      }
      return;
    }

    const targetKey = `${surahId}:${activeAyah}`;
    const justStartedOrResumed = !wasPlaying;
    const ayahChanged = lastScrolledKeyRef.current !== targetKey;

    if (!justStartedOrResumed && !ayahChanged) {
      return;
    }

    lastScrolledKeyRef.current = targetKey;
    scrollToTopOfReadingArea(activeAyah, 'playback');
  }, [activeAyah, invalidatePendingScrolls, isPlaying, scrollToTopOfReadingArea, surahId]);

  // Deep-link into a specific ayah (from Search or Bookmarks) once.
  useEffect(() => {
    if (targetAyah == null) {
      lastTargetKeyRef.current = null;
      return;
    }
    const key = `${surahId}:${targetAyah}`;
    if (lastTargetKeyRef.current === key) return;
    if (scrollToTopOfReadingArea(targetAyah, 'target')) {
      lastTargetKeyRef.current = key;
    }
  }, [scrollToTopOfReadingArea, surahId, targetAyah]);

  const onScrollToIndexFailed = useCallback(
    (info: {
      index: number;
      highestMeasuredFrameIndex: number;
      averageItemLength: number;
    }) => {
      const list = flatListRef.current;
      const requestId = scrollRequestIdRef.current;
      const isTargetScroll =
        targetScrollRequestIdRef.current === requestId;
      if (!list || (!isPlayingRef.current && !isTargetScroll)) return;

      if (retryTrackerRef.current.requestId !== requestId) {
        retryTrackerRef.current = { requestId, count: 0 };
      }
      retryTrackerRef.current.count += 1;

      const maxRetries = isTargetScroll
        ? MAX_RETRY_PER_TARGET_SCROLL
        : MAX_RETRY_PER_PLAYBACK_SCROLL;
      const estimatedOffset = Math.max(
        0,
        info.averageItemLength * info.index - TOP_ALIGN_VIEW_OFFSET_PX,
      );
      if (retryTrackerRef.current.count > maxRetries) {
        list.scrollToOffset({
          offset: estimatedOffset,
          animated: !isTargetScroll,
        });
        return;
      }

      list.scrollToOffset({ offset: estimatedOffset, animated: false });
      clearPendingRetry();
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null;
        if (scrollRequestIdRef.current !== requestId) {
          return;
        }
        if (!isPlayingRef.current && targetScrollRequestIdRef.current !== requestId) {
          return;
        }
        flatListRef.current?.scrollToIndex({
          index: info.index,
          animated: !isTargetScroll,
          viewPosition: 0,
          viewOffset: TOP_ALIGN_VIEW_OFFSET_PX,
        });
      }, RETRY_DELAY_MS);
    },
    [clearPendingRetry],
  );

  return useMemo(
    () => ({
      setFlatListRef,
      onScrollToIndexFailed,
    }),
    [onScrollToIndexFailed, setFlatListRef],
  );
}
