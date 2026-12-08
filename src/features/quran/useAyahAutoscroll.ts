import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import type { FlatList, View } from 'react-native';

import type { Ayah } from '../../types/content';

export type AyahContainerNode = ComponentRef<typeof View>;

const DOCK_RESERVED_BOTTOM_PX = 136;
const COMFORT_TOP_MARGIN_PX = 8;
const MAX_RETRY_PER_SCROLL = 2;
const RETRY_DELAY_MS = 80;

interface UseAyahAutoscrollOptions {
  surahId: number;
  ayahNumbers: readonly number[];
  activeAyah: number | null;
  isPlaying: boolean;
}

export interface AyahAutoscrollState {
  followEnabled: boolean;
  manualSuspended: boolean;
  showReturnButton: boolean;
  setFlatListRef: (node: FlatList<Ayah> | null) => void;
  setListContainerRef: (node: AyahContainerNode | null) => void;
  registerAyahNode: (ayahNumber: number, node: AyahContainerNode | null) => void;
  toggleFollow: () => void;
  returnToActiveAyah: () => void;
  resetSuspension: () => void;
  onUserScrollBeginDrag: () => void;
  onScrollToIndexFailed: (info: {
    index: number;
    highestMeasuredFrameIndex: number;
    averageItemLength: number;
  }) => void;
}

/**
 * Coordinates audio-synchronised FlatList autoscroll with manual-scroll
 * suspension and dynamic-height visibility checks.
 */
export function useAyahAutoscroll({
  surahId,
  ayahNumbers,
  activeAyah,
  isPlaying,
}: UseAyahAutoscrollOptions): AyahAutoscrollState {
  const flatListRef = useRef<FlatList<Ayah> | null>(null);
  const listContainerRef = useRef<AyahContainerNode | null>(null);
  const itemNodesRef = useRef(new Map<number, AyahContainerNode>());

  const [followOverride, setFollowOverride] = useState<{
    surahId: number;
    enabled: boolean;
  } | null>(null);
  const [suspendedInSurah, setSuspendedInSurah] = useState<number | null>(null);

  const followEnabled =
    followOverride?.surahId === surahId ? followOverride.enabled : true;
  const manualSuspended = activeAyah != null && suspendedInSurah === surahId;

  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRequestIdRef = useRef(0);
  const retryTrackerRef = useRef({ requestId: -1, count: 0 });
  const lastFollowedKeyRef = useRef<string | null>(null);
  const previousFollowEnabledRef = useRef(followEnabled);
  const previousSurahIdRef = useRef(surahId);

  const activeAyahRef = useRef(activeAyah);
  const followEnabledRef = useRef(followEnabled);
  const manualSuspendedRef = useRef(manualSuspended);

  useEffect(() => {
    activeAyahRef.current = activeAyah;
  }, [activeAyah]);

  useEffect(() => {
    followEnabledRef.current = followEnabled;
  }, [followEnabled]);

  useEffect(() => {
    manualSuspendedRef.current = manualSuspended;
  }, [manualSuspended]);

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

  const setListContainerRef = useCallback((node: AyahContainerNode | null) => {
    listContainerRef.current = node;
  }, []);

  const registerAyahNode = useCallback(
    (ayahNumber: number, node: AyahContainerNode | null) => {
      if (node) {
        itemNodesRef.current.set(ayahNumber, node);
      } else {
        itemNodesRef.current.delete(ayahNumber);
      }
    },
    [],
  );

  const scrollToAyah = useCallback(
    (ayahNumber: number, forceScroll: boolean) => {
      const index = ayahIndexByNumber.get(ayahNumber);
      if (index == null || index < 0) return;

      clearPendingRetry();
      const requestId = ++scrollRequestIdRef.current;

      const performScroll = () => {
        if (scrollRequestIdRef.current !== requestId) return;
        const list = flatListRef.current;
        if (!list) return;
        list.scrollToIndex({
          index,
          animated: true,
          viewPosition: 0.25,
        });
      };

      if (forceScroll) {
        performScroll();
        return;
      }

      const containerNode = listContainerRef.current;
      const itemNode = itemNodesRef.current.get(ayahNumber);

      if (
        !containerNode ||
        !itemNode ||
        typeof containerNode.measureInWindow !== 'function' ||
        typeof itemNode.measureInWindow !== 'function'
      ) {
        performScroll();
        return;
      }

      containerNode.measureInWindow((_lx, listY, _lw, listHeight) => {
        if (scrollRequestIdRef.current !== requestId) return;
        if (!Number.isFinite(listHeight) || listHeight <= 0) {
          performScroll();
          return;
        }

        itemNode.measureInWindow((_ix, itemY, _iw, itemHeight) => {
          if (scrollRequestIdRef.current !== requestId) return;
          if (!Number.isFinite(itemHeight) || itemHeight <= 0) {
            performScroll();
            return;
          }

          const usableHeight = Math.max(120, listHeight - DOCK_RESERVED_BOTTOM_PX);
          const topBound = listY + COMFORT_TOP_MARGIN_PX;
          const bottomBound = listY + usableHeight;

          const fitsComfortably =
            itemY >= topBound && itemY + itemHeight <= bottomBound;
          const tallAyahStartsComfortably =
            itemHeight > usableHeight * 0.6 &&
            itemY >= topBound &&
            itemY <= listY + usableHeight * 0.45;

          if (fitsComfortably || tallAyahStartsComfortably) {
            return;
          }
          performScroll();
        });
      });
    },
    [ayahIndexByNumber, clearPendingRetry],
  );

  // Reset cached nodes and queued scrolls when switching surahs.
  useEffect(() => {
    if (previousSurahIdRef.current === surahId) return;
    previousSurahIdRef.current = surahId;
    invalidatePendingScrolls();
    lastFollowedKeyRef.current = null;
    itemNodesRef.current.clear();
  }, [invalidatePendingScrolls, surahId]);

  // Cancel queued scrolls when playback closes or pauses so resume re-checks visibility.
  useEffect(() => {
    if (activeAyah != null && isPlaying) return;
    invalidatePendingScrolls();
    lastFollowedKeyRef.current = null;
  }, [activeAyah, invalidatePendingScrolls, isPlaying]);

  // Synchronise scrolling with active playback and follow-mode transitions.
  useEffect(() => {
    const justEnabledFollow =
      !previousFollowEnabledRef.current && followEnabled;
    previousFollowEnabledRef.current = followEnabled;

    if (!followEnabled) {
      invalidatePendingScrolls();
      lastFollowedKeyRef.current = null;
      return;
    }

    if (activeAyah == null || manualSuspended) return;

    if (justEnabledFollow) {
      lastFollowedKeyRef.current = `${surahId}:${activeAyah}`;
      scrollToAyah(activeAyah, true);
      return;
    }

    if (!isPlaying) return;

    const targetKey = `${surahId}:${activeAyah}`;
    if (lastFollowedKeyRef.current === targetKey) return;
    lastFollowedKeyRef.current = targetKey;
    scrollToAyah(activeAyah, false);
  }, [
    activeAyah,
    followEnabled,
    invalidatePendingScrolls,
    isPlaying,
    manualSuspended,
    scrollToAyah,
    surahId,
  ]);

  const onUserScrollBeginDrag = useCallback(() => {
    invalidatePendingScrolls();
    if (activeAyahRef.current != null && followEnabledRef.current) {
      lastFollowedKeyRef.current = null;
      setSuspendedInSurah(surahId);
    }
  }, [invalidatePendingScrolls, surahId]);

  const returnToActiveAyah = useCallback(() => {
    const current = activeAyahRef.current;
    if (current == null) return;
    setFollowOverride({ surahId, enabled: true });
    setSuspendedInSurah(null);
    lastFollowedKeyRef.current = `${surahId}:${current}`;
    scrollToAyah(current, true);
  }, [scrollToAyah, surahId]);

  const toggleFollow = useCallback(() => {
    const next = !followEnabledRef.current;
    if (!next) {
      invalidatePendingScrolls();
      lastFollowedKeyRef.current = null;
    }
    setSuspendedInSurah(null);
    setFollowOverride({ surahId, enabled: next });
  }, [invalidatePendingScrolls, surahId]);

  const resetSuspension = useCallback(() => {
    lastFollowedKeyRef.current = null;
    setSuspendedInSurah(null);
  }, []);

  const onScrollToIndexFailed = useCallback(
    (info: {
      index: number;
      highestMeasuredFrameIndex: number;
      averageItemLength: number;
    }) => {
      const list = flatListRef.current;
      if (!list) return;

      const requestId = scrollRequestIdRef.current;
      if (retryTrackerRef.current.requestId !== requestId) {
        retryTrackerRef.current = { requestId, count: 0 };
      }
      retryTrackerRef.current.count += 1;

      const estimatedOffset = Math.max(0, info.averageItemLength * info.index);
      if (retryTrackerRef.current.count > MAX_RETRY_PER_SCROLL) {
        list.scrollToOffset({ offset: estimatedOffset, animated: true });
        return;
      }

      list.scrollToOffset({ offset: estimatedOffset, animated: false });
      clearPendingRetry();
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null;
        if (scrollRequestIdRef.current !== requestId) return;
        if (!followEnabledRef.current || manualSuspendedRef.current) return;
        flatListRef.current?.scrollToIndex({
          index: info.index,
          animated: true,
          viewPosition: 0.25,
        });
      }, RETRY_DELAY_MS);
    },
    [clearPendingRetry],
  );

  return {
    followEnabled,
    manualSuspended,
    showReturnButton: activeAyah != null && followEnabled && manualSuspended,
    setFlatListRef,
    setListContainerRef,
    registerAyahNode,
    toggleFollow,
    returnToActiveAyah,
    resetSuspension,
    onUserScrollBeginDrag,
    onScrollToIndexFailed,
  };
}
