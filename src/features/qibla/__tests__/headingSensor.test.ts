import { Platform } from 'react-native';

import {
  addCompassHeadingListener,
  startCompassHeading,
  stopCompassHeading,
} from '../../../../modules/tajweed-engine/src';
import { watchExpoLocationHeading } from '../expoLocationHeading';
import {
  watchDeviceHeading,
  type HeadingReading,
  type HeadingSubscription,
} from '../headingSensor';
import type { CompassHeadingEvent } from '../../../../modules/tajweed-engine/src';

jest.mock('../../../../modules/tajweed-engine/src', () => ({
  addCompassHeadingListener: jest.fn(),
  startCompassHeading: jest.fn(),
  stopCompassHeading: jest.fn(),
}));

jest.mock('../expoLocationHeading', () => ({
  watchExpoLocationHeading: jest.fn(),
}));

const mockAddListener = jest.mocked(addCompassHeadingListener);
const mockStart = jest.mocked(startCompassHeading);
const mockStop = jest.mocked(stopCompassHeading);
const mockExpoHeading = jest.mocked(watchExpoLocationHeading);

function deferredSubscription(remove: jest.Mock): HeadingSubscription {
  return { remove };
}

describe('headingSensor', () => {
  beforeEach(() => {
    mockAddListener.mockReset();
    mockStart.mockReset();
    mockStop.mockReset();
    mockExpoHeading.mockReset();
  });

  test('prefers the native 50 Hz stream on Android and stops it on remove', async () => {
    const listeners: ((event: CompassHeadingEvent) => void)[] = [];
    const removeNative = jest.fn();
    mockAddListener.mockImplementation((callback) => {
      listeners.push(callback);
      return { remove: removeNative };
    });
    mockStart.mockResolvedValue({
      started: true,
      sensor: 'rotation_vector',
      reason: null,
    });
    mockStop.mockResolvedValue(undefined);

    const readings: HeadingReading[] = [];
    const subscription = await watchDeviceHeading((reading) => {
      readings.push(reading);
    });

    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockExpoHeading).not.toHaveBeenCalled();
    expect(listeners).toHaveLength(1);
    listeners[0]?.({ azimuth: 123.5, accuracy: 3 });
    expect(readings).toEqual([
      { trueHeading: 123.5, magHeading: 123.5, accuracy: 3 },
    ]);

    subscription.remove();
    expect(removeNative).toHaveBeenCalledTimes(1);
    expect(mockStop).toHaveBeenCalledTimes(1);

    // A late native event after removal must be ignored.
    listeners[0]?.({ azimuth: 200, accuracy: 3 });
    expect(readings).toHaveLength(1);
  });

  test('falls back to expo-location when the native sensor cannot start', async () => {
    const removeNative = jest.fn();
    const removeExpo = jest.fn();
    const expoSubscription = deferredSubscription(removeExpo);
    mockAddListener.mockReturnValue({ remove: removeNative });
    mockStart.mockResolvedValue({
      started: false,
      sensor: null,
      reason: 'sensor_manager_unavailable',
    });
    mockExpoHeading.mockResolvedValue(expoSubscription);

    const subscription = await watchDeviceHeading(() => undefined);

    expect(removeNative).toHaveBeenCalledTimes(1);
    expect(mockExpoHeading).toHaveBeenCalledTimes(1);
    expect(mockStop).not.toHaveBeenCalled();
    subscription.remove();
    expect(removeExpo).toHaveBeenCalledTimes(1);
  });

  test('falls back to expo-location when the native bridge throws', async () => {
    const removeExpo = jest.fn();
    mockAddListener.mockImplementation(() => {
      throw new Error('native_module_unavailable');
    });
    mockExpoHeading.mockResolvedValue(deferredSubscription(removeExpo));

    const subscription = await watchDeviceHeading(() => undefined);

    expect(mockStart).not.toHaveBeenCalled();
    expect(mockExpoHeading).toHaveBeenCalledTimes(1);
    subscription.remove();
    expect(removeExpo).toHaveBeenCalledTimes(1);
  });

  test('falls back to expo-location if the native sensor never emits a first reading', async () => {
    jest.useFakeTimers();
    try {
      const listeners: ((event: CompassHeadingEvent) => void)[] = [];
      const removeNative = jest.fn();
      const removeExpo = jest.fn();
      mockAddListener.mockImplementation((callback) => {
        listeners.push(callback);
        return { remove: removeNative };
      });
      mockStart.mockResolvedValue({
        started: true,
        sensor: 'rotation_vector',
        reason: null,
      });
      mockStop.mockResolvedValue(undefined);
      mockExpoHeading.mockResolvedValue(deferredSubscription(removeExpo));

      const readings: HeadingReading[] = [];
      const subscription = await watchDeviceHeading((reading) => {
        readings.push(reading);
      });

      expect(mockExpoHeading).not.toHaveBeenCalled();
      jest.advanceTimersByTime(1500);
      await Promise.resolve();
      await Promise.resolve();

      expect(removeNative).toHaveBeenCalledTimes(1);
      expect(mockStop).toHaveBeenCalledTimes(1);
      expect(mockExpoHeading).toHaveBeenCalledTimes(1);

      // Late native events after fallback must be ignored.
      listeners[0]?.({ azimuth: 10, accuracy: 1 });
      expect(readings).toHaveLength(0);

      subscription.remove();
      expect(removeExpo).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  test('does not time out native fallback once a reading arrives', async () => {
    jest.useFakeTimers();
    try {
      const listeners: ((event: CompassHeadingEvent) => void)[] = [];
      const removeNative = jest.fn();
      mockAddListener.mockImplementation((callback) => {
        listeners.push(callback);
        return { remove: removeNative };
      });
      mockStart.mockResolvedValue({
        started: true,
        sensor: 'rotation_vector',
        reason: null,
      });
      mockStop.mockResolvedValue(undefined);

      const subscription = await watchDeviceHeading(() => undefined);
      listeners[0]?.({ azimuth: 45, accuracy: 3 });
      jest.advanceTimersByTime(5000);
      await Promise.resolve();

      expect(mockExpoHeading).not.toHaveBeenCalled();
      expect(removeNative).not.toHaveBeenCalled();
      subscription.remove();
      expect(mockStop).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  test('cancels native fallback when a reading arrives before start resolves', async () => {
    jest.useFakeTimers();
    try {
      const listeners: ((event: CompassHeadingEvent) => void)[] = [];
      const removeNative = jest.fn();
      mockAddListener.mockImplementation((callback) => {
        listeners.push(callback);
        return { remove: removeNative };
      });
      mockStart.mockImplementation(async () => {
        listeners[0]?.({ azimuth: 30, accuracy: 3 });
        return {
          started: true,
          sensor: 'rotation_vector',
          reason: null,
        };
      });
      mockStop.mockResolvedValue(undefined);

      const readings: HeadingReading[] = [];
      const subscription = await watchDeviceHeading((reading) => {
        readings.push(reading);
      });
      expect(readings).toHaveLength(1);
      jest.advanceTimersByTime(5000);
      await Promise.resolve();

      expect(mockExpoHeading).not.toHaveBeenCalled();
      subscription.remove();
      expect(mockStop).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  test('uses expo-location directly on non-Android platforms', async () => {
    const originalOS = Platform.OS;
    Platform.OS = 'ios';
    try {
      const removeExpo = jest.fn();
      mockExpoHeading.mockResolvedValue(deferredSubscription(removeExpo));

      const subscription = await watchDeviceHeading(() => undefined);

      expect(mockAddListener).not.toHaveBeenCalled();
      expect(mockStart).not.toHaveBeenCalled();
      expect(mockExpoHeading).toHaveBeenCalledTimes(1);
      subscription.remove();
      expect(removeExpo).toHaveBeenCalledTimes(1);
    } finally {
      Platform.OS = originalOS;
    }
  });
});
