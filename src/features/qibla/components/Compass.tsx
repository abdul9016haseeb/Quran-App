import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { useAppTheme } from '../../../app/providers/PreferencesProvider';
import { AppText } from '../../../components/ui/AppText';
import { unwrapAngle } from '../qiblaMath';

interface CompassProps {
  /** Qibla bearing in degrees clockwise from true north. */
  bearing: number;
  /** Live device heading in degrees clockwise from north, or null when static. */
  heading?: number | null;
  /** True when the device is facing within the alignment threshold of Qibla. */
  aligned?: boolean;
  size?: number;
}

export interface CompassHandle {
  /** Updates dial/needle rotations directly without a React render. */
  setHeading: (heading: number | null) => void;
}

const DialTicks = React.memo(function DialTicks({
  size,
  goldColor,
  tickColor,
  goldTextColor,
  mutedTextColor,
}: {
  size: number;
  goldColor: string;
  tickColor: string;
  goldTextColor: string;
  mutedTextColor: string;
}) {
  const ticks = useMemo(() => {
    const radius = size / 2 - 12;
    return Array.from({ length: 72 }, (_, index) => {
      const angle = index * 5;
      const radians = (angle * Math.PI) / 180;
      const isMajor = angle % 45 === 0;
      const isMedium = angle % 15 === 0;
      return {
        angle,
        isMajor,
        left: size / 2 + radius * Math.sin(radians) - 1,
        top:
          size / 2 -
          radius * Math.cos(radians) -
          (isMajor ? 6 : isMedium ? 4 : 2.5),
        width: isMajor ? 2.5 : 1.5,
        height: isMajor ? 12 : isMedium ? 8 : 5,
      };
    });
  }, [size]);

  return (
    <>
      {ticks.map((tick) => (
        <View
          key={tick.angle}
          style={{
            position: 'absolute',
            left: tick.left,
            top: tick.top,
            width: tick.width,
            height: tick.height,
            borderRadius: 1,
            backgroundColor: tick.isMajor ? goldColor : tickColor,
            transform: [{ rotate: `${tick.angle}deg` }],
          }}
        />
      ))}

      <AppText
        variant="label"
        color={goldTextColor}
        style={[styles.cardinal, { top: 30, left: 0, right: 0 }]}
      >
        N
      </AppText>
      <AppText
        variant="label"
        color={mutedTextColor}
        style={[styles.cardinal, { top: size / 2 - 8, right: 28 }]}
      >
        E
      </AppText>
      <AppText
        variant="label"
        color={mutedTextColor}
        style={[styles.cardinal, { bottom: 30, left: 0, right: 0 }]}
      >
        S
      </AppText>
      <AppText
        variant="label"
        color={mutedTextColor}
        style={[styles.cardinal, { top: size / 2 - 8, left: 28 }]}
      >
        W
      </AppText>
    </>
  );
});

const SETTLE_EPSILON_DEG = 0.05;
const LERP_STRENGTH = 0.55;
const SMALL_STEP_DIRECT_DEG = 1.5;

/**
 * Qibla compass dial driven by native-thread `Animated.Value` rotations with
 * a zero-render `requestAnimationFrame` smoother and GPU-layered static ticks
 * so low-rate Android heading sensors glide smoothly instead of stepping.
 */
const CompassComponent = React.forwardRef<CompassHandle, CompassProps>(
  function CompassComponent(
    { bearing, heading = null, aligned = false, size = 270 },
    ref,
  ) {
  const theme = useAppTheme();
  const outerBorderColor = aligned ? theme.colors.primary : theme.colors.gold;

  const unwrappedHeadingRef = useRef<number>(heading ?? 0);
  const targetUnwrappedRef = useRef<number>(heading ?? 0);
  const rafIdRef = useRef<number | null>(null);
  const bearingRef = useRef(bearing);
  bearingRef.current = bearing;
  const imperativeDrivenRef = useRef(false);
  const latestHeadingRef = useRef<number | null>(heading ?? null);
  const [dialAngle] = useState(
    () => new Animated.Value(heading != null ? -heading : 0),
  );
  const [needleAngle] = useState(
    () => new Animated.Value(heading != null ? bearing - heading : bearing),
  );

  const stopSmoothingLoop = useCallback(() => {
    if (rafIdRef.current != null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const writeAngles = useCallback(
    (unwrapped: number) => {
      dialAngle.setValue(-unwrapped);
      needleAngle.setValue(bearingRef.current - unwrapped);
    },
    [dialAngle, needleAngle],
  );

  const startSmoothingLoop = useCallback(() => {
    if (rafIdRef.current != null) {
      return;
    }
    const step = () => {
      const current = unwrappedHeadingRef.current;
      const target = targetUnwrappedRef.current;
      const diff = target - current;
      if (Math.abs(diff) <= SETTLE_EPSILON_DEG) {
        unwrappedHeadingRef.current = target;
        writeAngles(target);
        rafIdRef.current = null;
        return;
      }
      const next = current + diff * LERP_STRENGTH;
      unwrappedHeadingRef.current = next;
      writeAngles(next);
      rafIdRef.current = requestAnimationFrame(step);
    };
    rafIdRef.current = requestAnimationFrame(step);
  }, [writeAngles]);

  const applyHeading = useCallback(
    (nextHeading: number | null, immediate = false) => {
      if (nextHeading == null) {
        stopSmoothingLoop();
        unwrappedHeadingRef.current = 0;
        targetUnwrappedRef.current = 0;
        writeAngles(0);
        return;
      }
      const nextUnwrapped = unwrapAngle(
        targetUnwrappedRef.current,
        nextHeading,
      );
      targetUnwrappedRef.current = nextUnwrapped;
      if (
        immediate ||
        Math.abs(nextUnwrapped - unwrappedHeadingRef.current) <=
          SMALL_STEP_DIRECT_DEG
      ) {
        stopSmoothingLoop();
        unwrappedHeadingRef.current = nextUnwrapped;
        writeAngles(nextUnwrapped);
        return;
      }
      startSmoothingLoop();
    },
    [startSmoothingLoop, stopSmoothingLoop, writeAngles],
  );

  useEffect(() => stopSmoothingLoop, [stopSmoothingLoop]);

  useImperativeHandle(
    ref,
    () => ({
      setHeading(nextHeading: number | null) {
        const wasUnset = latestHeadingRef.current == null;
        imperativeDrivenRef.current = true;
        latestHeadingRef.current = nextHeading;
        applyHeading(nextHeading, wasUnset && nextHeading != null);
      },
    }),
    [applyHeading],
  );

  useEffect(() => {
    if (imperativeDrivenRef.current) {
      // Bearing changes still need to reposition the needle using the latest
      // imperative float heading; prop readout changes must not quantize it.
      writeAngles(unwrappedHeadingRef.current);
      return;
    }
    const wasUnset = latestHeadingRef.current == null;
    latestHeadingRef.current = heading ?? null;
    applyHeading(heading ?? null, wasUnset && heading != null);
  }, [applyHeading, bearing, heading, writeAngles]);

  const dialRotate = useMemo(
    () =>
      dialAngle.interpolate({
        inputRange: [-360000, 360000],
        outputRange: ['-360000deg', '360000deg'],
      }),
    [dialAngle],
  );
  const needleRotate = useMemo(
    () =>
      needleAngle.interpolate({
        inputRange: [-360000, 360000],
        outputRange: ['-360000deg', '360000deg'],
      }),
    [needleAngle],
  );

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={
        heading != null
          ? `நேரடி கிப்லா திசைகாட்டி, கிப்லா ${bearing.toFixed(1)} டிகிரி, தற்போதைய திசை ${Math.round(heading)} டிகிரி`
          : `கிப்லா திசைகாட்டி, ${bearing.toFixed(1)} டிகிரி`
      }
      style={{ width: size, height: size, alignItems: 'center' }}
    >
      {heading != null ? (
        <View
          pointerEvents="none"
          style={[
            styles.lubberPointer,
            {
              borderTopColor: aligned
                ? theme.colors.primary
                : theme.colors.textMuted,
            },
          ]}
        />
      ) : null}

      <View
        style={[
          styles.face,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: aligned
              ? theme.colors.primarySoft
              : theme.colors.surface,
            borderColor: outerBorderColor,
            borderWidth: aligned ? 3 : 2,
          },
        ]}
      >
        <View
          style={[
            styles.innerRing,
            {
              top: 20,
              bottom: 20,
              left: 20,
              right: 20,
              borderRadius: (size - 40) / 2,
              borderColor: aligned ? theme.colors.primary : theme.colors.border,
            },
          ]}
        />
        <View
          style={[
            styles.innerRing,
            {
              top: 42,
              bottom: 42,
              left: 42,
              right: 42,
              borderRadius: (size - 84) / 2,
              borderColor: theme.colors.divider,
            },
          ]}
        />

        <Animated.View
          pointerEvents="none"
          collapsable={false}
          renderToHardwareTextureAndroid
          style={{
            position: 'absolute',
            width: size,
            height: size,
            transform: [{ rotate: dialRotate }],
          }}
        >
          <DialTicks
            size={size}
            goldColor={theme.colors.gold}
            tickColor={theme.colors.borderStrong}
            goldTextColor={theme.colors.goldText}
            mutedTextColor={theme.colors.textMuted}
          />
        </Animated.View>

        <Animated.View
          pointerEvents="none"
          collapsable={false}
          renderToHardwareTextureAndroid
          style={{
            position: 'absolute',
            width: size,
            height: size,
            transform: [{ rotate: needleRotate }],
          }}
        >
          <View
            style={{
              position: 'absolute',
              top: size * 0.17,
              left: size / 2 - 8,
              width: 0,
              height: 0,
              borderLeftWidth: 8,
              borderRightWidth: 8,
              borderBottomWidth: 16,
              borderLeftColor: 'transparent',
              borderRightColor: 'transparent',
              borderBottomColor: aligned
                ? theme.colors.primary
                : theme.colors.gold,
            }}
          />
          <View
            style={{
              position: 'absolute',
              top: size * 0.17 + 12,
              left: size / 2 - 1.5,
              width: 3,
              height: size * 0.33,
              borderRadius: 2,
              backgroundColor: theme.colors.primary,
            }}
          />
          <View
            style={{
              position: 'absolute',
              top: size / 2 - 5,
              left: size / 2 - 5,
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: theme.colors.gold,
              borderWidth: 2,
              borderColor: theme.colors.surface,
            }}
          />
        </Animated.View>

        <View
          style={{
            position: 'absolute',
            top: size / 2 - 18,
            left: size / 2 - 18,
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: aligned
              ? theme.colors.primary
              : theme.colors.goldSoft,
            borderWidth: 1,
            borderColor: aligned ? theme.colors.primary : theme.colors.gold,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <View
            style={{
              width: 12,
              height: 12,
              borderRadius: 2,
              backgroundColor: theme.colors.headerDeep,
              borderWidth: 1,
              borderColor: theme.colors.gold,
            }}
          />
        </View>
      </View>
    </View>
  );
  },
);

export const Compass = React.memo(CompassComponent);

const styles = StyleSheet.create({
  lubberPointer: {
    position: 'absolute',
    top: -10,
    zIndex: 2,
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderTopWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  face: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerRing: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
  },
  cardinal: {
    position: 'absolute',
    textAlign: 'center',
    fontSize: 12,
  },
});
