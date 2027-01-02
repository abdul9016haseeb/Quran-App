import type { HeadingReading, HeadingSubscription } from './headingSensor';

/** Lazily loads expo-location only when the fallback heading source is needed. */
export async function watchExpoLocationHeading(
  onHeading: (reading: HeadingReading) => void,
): Promise<HeadingSubscription> {
  const Location = await import('expo-location');
  return Location.watchHeadingAsync((reading) => {
    onHeading({
      trueHeading: reading.trueHeading,
      magHeading: reading.magHeading,
      accuracy: reading.accuracy,
    });
  });
}
