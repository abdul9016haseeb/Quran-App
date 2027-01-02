export interface HeadingReading {
  trueHeading: number;
  magHeading: number;
  accuracy: number;
}

export interface HeadingSubscription {
  remove: () => void;
}

/** Lazily loads expo-location only when the Qibla screen subscribes to compass updates. */
export async function watchDeviceHeading(
  onHeading: (reading: HeadingReading) => void,
): Promise<HeadingSubscription> {
  const Location = await import('expo-location');
  return Location.watchHeadingAsync(onHeading);
}
