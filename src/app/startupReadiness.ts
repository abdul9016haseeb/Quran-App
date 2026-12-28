import { createContext, useCallback, useContext, useRef } from 'react';
import type { LayoutChangeEvent } from 'react-native';

export const StartupReadyContext = createContext<(() => void) | null>(null);

/**
 * Returns an `onLayout` handler that notifies AppRoot once the initial screen
 * has rendered and completed its first layout pass with non-zero dimensions.
 */
export function useNotifyHomeReady(): (event: LayoutChangeEvent) => void {
  const notifyReady = useContext(StartupReadyContext);
  const notifiedRef = useRef(false);

  return useCallback(
    (event: LayoutChangeEvent) => {
      if (notifiedRef.current || !notifyReady) return;
      if (event.nativeEvent.layout.height <= 0) return;
      notifiedRef.current = true;
      requestAnimationFrame(() => {
        notifyReady();
      });
    },
    [notifyReady],
  );
}

