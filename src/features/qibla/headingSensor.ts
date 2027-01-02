import type { EventSubscription } from 'expo-modules-core';
import { Platform } from 'react-native';

import {
  addCompassHeadingListener,
  startCompassHeading,
  stopCompassHeading,
} from '../../../modules/tajweed-engine/src';
import { watchExpoLocationHeading } from './expoLocationHeading';

export interface HeadingReading {
  trueHeading: number;
  magHeading: number;
  accuracy: number;
}

export interface HeadingSubscription {
  remove: () => void;
}

const NATIVE_FIRST_EVENT_TIMEOUT_MS = 1500;

async function watchNativeCompassHeading(
  onHeading: (reading: HeadingReading) => void,
): Promise<HeadingSubscription | null> {
  let subscription: EventSubscription | null = null;
  let fallbackSubscription: HeadingSubscription | null = null;
  let watchdog: ReturnType<typeof setTimeout> | null = null;
  let active = true;
  let nativeRunning = true;
  let receivedReading = false;

  const clearWatchdog = () => {
    if (watchdog != null) {
      clearTimeout(watchdog);
      watchdog = null;
    }
  };

  try {
    const listener = addCompassHeadingListener((event) => {
      if (!active || !nativeRunning) return;
      receivedReading = true;
      clearWatchdog();
      onHeading({
        trueHeading: event.azimuth,
        magHeading: event.azimuth,
        accuracy: event.accuracy,
      });
    });
    subscription = listener;
    const result = await startCompassHeading();
    if (!result.started) {
      active = false;
      listener.remove();
      subscription = null;
      return null;
    }
    if (!receivedReading) {
      watchdog = setTimeout(() => {
        watchdog = null;
        if (!active || !nativeRunning || receivedReading) return;
        // Registered sensor never produced a reading (e.g. emulator): stop it
        // and transparently fall back to expo-location.
        nativeRunning = false;
        subscription?.remove();
        subscription = null;
        void stopCompassHeading();
        void watchExpoLocationHeading(onHeading)
          .then((fallback) => {
            if (active) {
              fallbackSubscription = fallback;
            } else {
              fallback.remove();
            }
          })
          .catch(() => {
            // QiblaScreen's own timeout marks the compass unavailable.
          });
      }, NATIVE_FIRST_EVENT_TIMEOUT_MS);
    }
    return {
      remove() {
        if (!active) return;
        active = false;
        clearWatchdog();
        subscription?.remove();
        subscription = null;
        fallbackSubscription?.remove();
        fallbackSubscription = null;
        if (nativeRunning) {
          void stopCompassHeading();
        }
      },
    };
  } catch {
    active = false;
    clearWatchdog();
    subscription?.remove();
    return null;
  }
}

/**
 * Prefers the local Android module's 50 Hz fused compass stream and falls back
 * to expo-location when the native sensor is unavailable (iOS/Jest/emulator/error).
 */
export async function watchDeviceHeading(
  onHeading: (reading: HeadingReading) => void,
): Promise<HeadingSubscription> {
  if (Platform.OS === 'android') {
    const nativeSubscription = await watchNativeCompassHeading(onHeading);
    if (nativeSubscription) {
      return nativeSubscription;
    }
  }
  return watchExpoLocationHeading(onHeading);
}
