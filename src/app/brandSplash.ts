import { NativeModules, Platform } from 'react-native';

interface BrandSplashNativeModule {
  hide?: () => void;
}

const brandSplash = NativeModules.BrandSplash as
  | BrandSplashNativeModule
  | undefined;

/**
 * Dismisses the native Android startup logo+spinner overlay once the
 * homepage has completed layout (or when a fatal startup error needs display).
 */
export function hideBrandSplash(): void {
  if (Platform.OS !== 'android') return;
  try {
    brandSplash?.hide?.();
  } catch {
    // Ignore if native module is unavailable on this runtime.
  }
}
