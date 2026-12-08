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
const MAX_RETRY_PER_SCROLL = 3;
const RETRY_DELAY_MS = 80;

interface UseAyahAutoscrollOptions {
  surahId: number;
  ayahNumbers: readonly number[];
  activeAyah: number | null;
  isPlaying: boolean;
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
}: UseAyahAutoscrollOptions): AyahAutoscrollState {
  const flatListRef = useRef<FlatList<Ayah> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRequestIdRef = useRef(0);
  const retryTrackerRef = useRef({ requestId: -1, count: 0 });
  const lastScrolledKeyRef = useRef<string | null>(null);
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
    (ayahNumber: number) => {
      const index = ayahIndexByNumber.get(ayahNumber);
      if (index == null || index < 0) return;

      clearPendingRetry();
      const requestId = ++scrollRequestIdRef.current;
      const list = flatListRef.current;
      if (!list) return;

      list.scrollToIndex({
        index,
        animated: true,
        viewPosition: 0,
        viewOffset: TOP_ALIGN_VIEW_OFFSET_PX,
      });

      // Keep retry tracker bound to this request id if FlatList needs an offscreen jump.
      retryTrackerRef.current = { requestId, count: 0 };
    },
    [ayahIndexByNumber, clearPendingRetry],
  );

  // Reset tracking when navigating to another surah.
  useEffect(() => {
    if (previousSurahIdRef.current === surahId) return;
    previousSurahIdRef.current = surahId;
    invalidatePendingScrolls();
    lastScrolledKeyRef.current = null;
    wasPlayingRef.current = false;
  }, [invalidatePendingScrolls, surahId]);

  // Trigger top-aligned scroll only when playback starts/resumes or activeAyah changes.
  useEffect(() => {
    const wasPlaying = wasPlayingRef.current;
    wasPlayingRef.current = isPlaying;

    if (!isPlaying || activeAyah == null) {
      invalidatePendingScrolls();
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
    scrollToTopOfReadingArea(activeAyah);
  }, [activeAyah, invalidatePendingScrolls, isPlaying, scrollToTopOfReadingArea, surahId]);

  const onScrollToIndexFailed = useCallback(
    (info: {
      index: number;
      highestMeasuredFrameIndex: number;
      averageItemLength: number;
    }) => {
      const list = flatListRef.current;
      if (!list || !isPlayingRef.current) return;

      const requestId = scrollRequestIdRef.current;
      if (retryTrackerRef.current.requestId !== requestId) {
        retryTrackerRef.current = { requestId, count: 0 };
      }
      retryTrackerRef.current.count += 1;

      const estimatedOffset = Math.max(
        0,
        info.averageItemLength * info.index - TOP_ALIGN_VIEW_OFFSET_PX,
      );
      if (retryTrackerRef.current.count > MAX_RETRY_PER_SCROLL) {
        list.scrollToOffset({ offset: estimatedOffset, animated: true });
        return;
      }

      list.scrollToOffset({ offset: estimatedOffset, animated: false });
      clearPendingRetry();
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null;
        if (scrollRequestIdRef.current !== requestId || !isPlayingRef.current) {
          return;
        }
        flatListRef.current?.scrollToIndex({
          index: info.index,
          animated: true,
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
