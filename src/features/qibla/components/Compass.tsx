import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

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

/**
 * Qibla compass dial driven by native-thread `Animated.Value` rotations so
 * live heading updates stay smooth at 60 fps without re-rendering all 72 ticks.
 */
function CompassComponent({
  bearing,
  heading = null,
  aligned = false,
  size = 270,
}: CompassProps) {
  const theme = useAppTheme();
  const outerBorderColor = aligned ? theme.colors.primary : theme.colors.gold;

  const unwrappedHeadingRef = useRef<number>(heading ?? 0);
  const [dialAngle] = useState(
    () => new Animated.Value(heading != null ? -heading : 0),
  );
  const [needleAngle] = useState(
    () => new Animated.Value(heading != null ? bearing - heading : bearing),
  );

  useEffect(() => {
    const nextUnwrapped =
      heading != null ? unwrapAngle(unwrappedHeadingRef.current, heading) : 0;
    unwrappedHeadingRef.current = nextUnwrapped;

    const targetDial = heading != null ? -nextUnwrapped : 0;
    const targetNeedle = heading != null ? bearing - nextUnwrapped : bearing;

    if (heading == null) {
      dialAngle.setValue(targetDial);
      needleAngle.setValue(targetNeedle);
      return;
    }

    const anim = Animated.parallel([
      Animated.timing(dialAngle, {
        toValue: targetDial,
        duration: 100,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(needleAngle, {
        toValue: targetNeedle,
        duration: 100,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [bearing, dialAngle, heading, needleAngle]);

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
          style={{
            position: 'absolute',
            width: size,
            height: size,
            transform: [{ rotate: needleRotate }],
          }}
          pointerEvents="none"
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
}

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
