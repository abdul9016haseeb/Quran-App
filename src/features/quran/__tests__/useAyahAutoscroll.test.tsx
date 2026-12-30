import { act, renderHook } from '@testing-library/react-native';
import type { FlatList } from 'react-native';

import type { Ayah } from '../../../types/content';
import { useAyahAutoscroll } from '../useAyahAutoscroll';

describe('useAyahAutoscroll', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('keeps an in-flight targetAyah retry alive when ayahNumbers updates while playback is idle', async () => {
    const scrollToIndex = jest.fn();
    const scrollToOffset = jest.fn();
    const mockList = {
      scrollToIndex,
      scrollToOffset,
    } as unknown as FlatList<Ayah>;

    const { result, rerender } = await renderHook(
      ({
        ayahNumbers,
        targetAyah,
      }: {
        ayahNumbers: readonly number[];
        targetAyah: number | null;
      }) =>
        useAyahAutoscroll({
          surahId: 2,
          ayahNumbers,
          activeAyah: null,
          isPlaying: false,
          targetAyah,
        }),
      {
        initialProps: {
          ayahNumbers: [1, 2, 3] as readonly number[],
          targetAyah: null as number | null,
        },
      },
    );

    await act(async () => {
      result.current.setFlatListRef(mockList);
    });

    // Trigger deep-link scroll to ayah 2 while playback is idle.
    await rerender({ ayahNumbers: [1, 2, 3], targetAyah: 2 });
    expect(scrollToIndex).toHaveBeenCalledTimes(1);
    expect(scrollToIndex).toHaveBeenLastCalledWith({
      index: 1,
      animated: false,
      viewPosition: 0,
      viewOffset: 12,
    });

    // Simulate FlatList needing a retry after measuring offscreen items.
    await act(async () => {
      result.current.onScrollToIndexFailed({
        index: 1,
        highestMeasuredFrameIndex: 0,
        averageItemLength: 100,
      });
    });
    expect(scrollToOffset).toHaveBeenCalledTimes(1);

    // Simulate async SQLite load replacing placeholder ayahs while retry timer is pending.
    await rerender({ ayahNumbers: [1, 2, 3, 4, 5], targetAyah: 2 });

    await act(async () => {
      jest.advanceTimersByTime(100);
    });

    // Retry must still fire instead of being cancelled by the idle playback effect.
    expect(scrollToIndex).toHaveBeenCalledTimes(2);
    expect(scrollToIndex).toHaveBeenLastCalledWith({
      index: 1,
      animated: false,
      viewPosition: 0,
      viewOffset: 12,
    });
  });

  it('cancels pending playback retry when playback pauses', async () => {
    const scrollToIndex = jest.fn();
    const scrollToOffset = jest.fn();
    const mockList = {
      scrollToIndex,
      scrollToOffset,
    } as unknown as FlatList<Ayah>;

    const { result, rerender } = await renderHook(
      ({
        activeAyah,
        isPlaying,
        targetAyah,
      }: {
        activeAyah: number | null;
        isPlaying: boolean;
        targetAyah: number | null;
      }) =>
        useAyahAutoscroll({
          surahId: 2,
          ayahNumbers: [1, 2, 3],
          activeAyah,
          isPlaying,
          targetAyah,
        }),
      {
        initialProps: {
          activeAyah: null as number | null,
          isPlaying: false,
          targetAyah: null as number | null,
        },
      },
    );

    await act(async () => {
      result.current.setFlatListRef(mockList);
    });

    await rerender({ activeAyah: 3, isPlaying: true, targetAyah: null });
    expect(scrollToIndex).toHaveBeenCalledTimes(1);

    await act(async () => {
      result.current.onScrollToIndexFailed({
        index: 2,
        highestMeasuredFrameIndex: 0,
        averageItemLength: 100,
      });
    });

    // User pauses playback before retry fires.
    await rerender({ activeAyah: 3, isPlaying: false, targetAyah: null });

    await act(async () => {
      jest.advanceTimersByTime(100);
    });

    expect(scrollToIndex).toHaveBeenCalledTimes(1);
  });
});
