import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { useAppTheme, usePreferences } from '../../app/providers/PreferencesProvider';
import { AppText } from '../../components/ui/AppText';
import { Card } from '../../components/ui/Card';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { SampleBadge } from '../../components/ui/SampleBadge';
import { Screen } from '../../components/ui/Screen';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { LocationMethodModal } from '../prayer/components/LocationMethodModal';
import {
  computeQiblaBearing,
  getCompassDirectionLabel,
} from '../prayer/prayerCalculator';
import { Compass, type CompassHandle } from './components/Compass';
import { watchDeviceHeading } from './headingSensor';
import {
  formatQiblaTurnGuidanceTamil,
  isAlignedWithQibla,
  smoothHeading,
} from './qiblaMath';
import type { RootStackParamList } from '../../navigation/types';

type SensorStatus = 'loading' | 'active' | 'unavailable';

export function QiblaScreen() {
  const theme = useAppTheme();
  const { prayerSettings, setPrayerSettings } = usePreferences();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [sensorStatus, setSensorStatus] = useState<SensorStatus>('loading');
  const [locationModalOpen, setLocationModalOpen] = useState(false);

  const qiblaBearing = computeQiblaBearing(
    prayerSettings.location.latitude,
    prayerSettings.location.longitude,
  );
  const handleOpenLocation = useCallback(() => setLocationModalOpen(true), []);
  const handleCloseLocation = useCallback(() => setLocationModalOpen(false), []);
  const handleBackToPrayer = useCallback(
    () => navigation.navigate('MainTabs', { screen: 'Prayer' }),
    [navigation],
  );

  return (
    <Screen>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />

      <ScreenHeader
        title="கிப்லா திசை"
        subtitle={
          sensorStatus === 'active'
            ? 'நேரடி திசைகாட்டி'
            : 'மக்கா நோக்கிய திசை'
        }
        right={sensorStatus === 'active' ? undefined : <SampleBadge />}
      />

      <ScrollView
        contentContainerStyle={{
          padding: theme.spacing.lg,
          paddingBottom: theme.spacing.xxxl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`இருப்பிடம்: ${prayerSettings.location.nameTamil}. மாற்றத் தட்டவும்`}
          onPress={handleOpenLocation}
          style={({ pressed }) => [
            styles.locationCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.md,
              padding: theme.spacing.md,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.locationIcon,
              {
                backgroundColor: theme.colors.primarySoft,
                marginRight: 10,
              },
            ]}
          >
            <Ionicons
              name={
                prayerSettings.location.source === 'gps' ? 'locate' : 'location'
              }
              size={18}
              color={theme.colors.primary}
            />
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="subheading" style={{ fontSize: 15 }}>
              {prayerSettings.location.nameTamil}
            </AppText>
            <AppText variant="caption" style={{ fontSize: 10 }}>
              {prayerSettings.location.districtTamil}
            </AppText>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <AppText
              variant="label"
              color={theme.colors.goldText}
              style={{ fontSize: 10 }}
            >
              கிப்லா கோணம்
            </AppText>
            <AppText
              variant="subheading"
              style={{ fontSize: 15, fontVariant: ['tabular-nums'] }}
            >
              {qiblaBearing.toFixed(1)}°
            </AppText>
          </View>
        </Pressable>

        <QiblaLiveCompass
          bearing={qiblaBearing}
          sensorStatus={sensorStatus}
          onStatusChange={setSensorStatus}
        />

        <View style={{ marginTop: theme.spacing.lg, gap: 10 }}>
          <InfoLine
            icon="navigate-outline"
            text="சாதனத்தைத் தட்டையாகப் பிடித்து, காபா அம்புக்குறியை நோக்கித் திரும்பவும்."
          />
          <InfoLine
            icon="shield-checkmark-outline"
            text="இருப்பிடம் சாதனத்தில் மட்டுமே பயன்படுத்தப்படும்; சேவையகத்திற்கு அனுப்பப்படாது."
          />
          <InfoLine
            icon="compass-outline"
            text="காந்தப் பொருட்கள் அருகில் இருந்தால் திசை தவறாகக் காட்டலாம்."
          />
        </View>

        <PrimaryButton
          label="தொழுகை நேரங்களுக்குத் திரும்பு"
          variant="soft"
          icon="time-outline"
          onPress={handleBackToPrayer}
          style={{ marginTop: theme.spacing.xl }}
        />
      </ScrollView>

      <LocationMethodModal
        visible={locationModalOpen}
        settings={prayerSettings}
        onClose={handleCloseLocation}
        onUpdate={setPrayerSettings}
      />
    </Screen>
  );
}

const READOUT_THROTTLE_MS = 120;

interface QiblaLiveCompassProps {
  bearing: number;
  sensorStatus: SensorStatus;
  onStatusChange: (status: SensorStatus) => void;
}

const QiblaLiveCompass = React.memo(function QiblaLiveCompass({
  bearing,
  sensorStatus,
  onStatusChange,
}: QiblaLiveCompassProps) {
  const theme = useAppTheme();
  const compassRef = useRef<CompassHandle | null>(null);
  const [displayHeading, setDisplayHeading] = useState<number | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const smoothedHeadingRef = useRef<number | null>(null);
  const lastAccuracyRef = useRef<number | null>(null);
  const lastStatusRef = useRef<SensorStatus>('loading');
  const displayedHeadingRef = useRef<number | null>(null);
  const pendingHeadingRef = useRef<number | null>(null);
  const lastReadoutCommitRef = useRef(0);
  const readoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    let subscription: { remove: () => void } | null = null;
    let receivedReading = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const clearReadoutTimer = () => {
      if (readoutTimerRef.current != null) {
        clearTimeout(readoutTimerRef.current);
        readoutTimerRef.current = null;
      }
    };

    const commitReadout = () => {
      const nextHeading = pendingHeadingRef.current;
      readoutTimerRef.current = null;
      if (nextHeading == null) {
        return;
      }
      pendingHeadingRef.current = null;
      lastReadoutCommitRef.current = Date.now();
      if (displayedHeadingRef.current === nextHeading) {
        return;
      }
      displayedHeadingRef.current = nextHeading;
      setDisplayHeading(nextHeading);
    };

    const scheduleReadout = (nextHeading: number) => {
      if (
        nextHeading === displayedHeadingRef.current &&
        pendingHeadingRef.current == null
      ) {
        return;
      }
      if (pendingHeadingRef.current === nextHeading) {
        return;
      }
      pendingHeadingRef.current = nextHeading;
      const elapsed = Date.now() - lastReadoutCommitRef.current;
      if (elapsed >= READOUT_THROTTLE_MS) {
        if (readoutTimerRef.current != null) {
          clearTimeout(readoutTimerRef.current);
          readoutTimerRef.current = null;
        }
        commitReadout();
        return;
      }
      if (readoutTimerRef.current == null) {
        readoutTimerRef.current = setTimeout(
          commitReadout,
          READOUT_THROTTLE_MS - elapsed,
        );
      }
    };

    fallbackTimer = setTimeout(() => {
      if (active && !receivedReading) {
        lastStatusRef.current = 'unavailable';
        onStatusChange('unavailable');
      }
    }, 3000);

    (async () => {
      try {
        const sub = await watchDeviceHeading((data) => {
          if (!active) return;
          const raw =
            data.trueHeading >= 0 ? data.trueHeading : data.magHeading;
          if (!Number.isFinite(raw)) {
            return;
          }
          receivedReading = true;
          if (fallbackTimer != null) {
            clearTimeout(fallbackTimer);
            fallbackTimer = null;
          }
          const prev = smoothedHeadingRef.current;
          const next = smoothHeading(prev, raw);
          smoothedHeadingRef.current = next;
          // Feed the raw angle into Compass's 60 fps rAF smoother so we don't
          // double-smooth on top of expo-location's low-rate updates.
          compassRef.current?.setHeading(raw);
          scheduleReadout(Math.round(next));
          if (lastAccuracyRef.current !== data.accuracy) {
            lastAccuracyRef.current = data.accuracy;
            setAccuracy(data.accuracy);
          }
          if (lastStatusRef.current !== 'active') {
            lastStatusRef.current = 'active';
            onStatusChange('active');
          }
        });
        if (!active) {
          sub.remove();
          return;
        }
        subscription = sub;
      } catch {
        if (active) {
          if (fallbackTimer != null) {
            clearTimeout(fallbackTimer);
            fallbackTimer = null;
          }
          lastStatusRef.current = 'unavailable';
          onStatusChange('unavailable');
        }
      }
    })();

    return () => {
      active = false;
      if (fallbackTimer != null) {
        clearTimeout(fallbackTimer);
      }
      clearReadoutTimer();
      subscription?.remove();
    };
  }, [onStatusChange]);

  const aligned = isAlignedWithQibla(displayHeading, bearing);
  const direction = getCompassDirectionLabel(bearing);
  const lowAccuracy =
    sensorStatus === 'active' && accuracy != null && accuracy <= 1;
  const guidanceText =
    displayHeading != null
      ? formatQiblaTurnGuidanceTamil(displayHeading, bearing)
      : 'மக்கத்துல் முகர்ரமா நோக்கிய கணக்கிடப்பட்ட கோணம்';

  return (
    <>
      <View
        style={{
          alignItems: 'center',
          marginTop: theme.spacing.xl,
          marginBottom: theme.spacing.lg,
        }}
      >
        <Compass
          ref={compassRef}
          bearing={bearing}
          heading={displayHeading}
          aligned={aligned}
          size={286}
        />
        <AppText
          variant="heading"
          align="center"
          color={aligned ? theme.colors.primary : theme.colors.text}
          style={{ marginTop: theme.spacing.lg }}
        >
          {aligned
            ? 'கிப்லா நேராக உள்ளது'
            : `${bearing.toFixed(1)}° ${direction.tamil}`}
        </AppText>
        <AppText
          variant="caption"
          align="center"
          color={aligned ? theme.colors.primary : theme.colors.textMuted}
          style={{ fontSize: 12, marginTop: 4 }}
        >
          {guidanceText}
        </AppText>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Card
          style={{
            flex: 1,
            padding: theme.spacing.md,
            alignItems: 'center',
          }}
        >
          <AppText variant="caption" style={{ fontSize: 10 }}>
            {displayHeading != null ? 'தற்போதைய திசை' : 'அளவு'}
          </AppText>
          <AppText
            variant="heading"
            style={{ fontSize: 18, fontVariant: ['tabular-nums'] }}
          >
            {displayHeading != null
              ? `${displayHeading}°`
              : `${bearing.toFixed(1)}°`}
          </AppText>
        </Card>
        <Card
          style={{
            flex: 1,
            padding: theme.spacing.md,
            alignItems: 'center',
          }}
        >
          <AppText variant="caption" style={{ fontSize: 10 }}>
            திசை
          </AppText>
          <AppText variant="heading" style={{ fontSize: 18 }}>
            {direction.code}
          </AppText>
        </Card>
      </View>

      {lowAccuracy ? (
        <Card
          tone="gold"
          style={{ marginTop: theme.spacing.lg, flexDirection: 'row' }}
        >
          <Ionicons
            name="sync-outline"
            size={18}
            color={theme.colors.goldText}
            style={{ marginRight: 8, marginTop: 1 }}
          />
          <View style={{ flex: 1 }}>
            <AppText
              variant="subheading"
              color={theme.colors.goldText}
              style={{ fontSize: 13 }}
            >
              திசைகாட்டியைச் சீரமைக்கவும்
            </AppText>
            <AppText
              variant="caption"
              color={theme.colors.goldText}
              style={{ marginTop: 3, fontSize: 11, lineHeight: 16 }}
            >
              காந்தக் குறுக்கீடு உள்ளது. துல்லியத்தை அதிகரிக்க சாதனத்தை
              காற்றில் ‘8’ (∞) வடிவில் சில முறை அசைக்கவும்.
            </AppText>
          </View>
        </Card>
      ) : sensorStatus === 'unavailable' ? (
        <Card
          tone="gold"
          style={{ marginTop: theme.spacing.lg, flexDirection: 'row' }}
        >
          <Ionicons
            name="information-circle-outline"
            size={18}
            color={theme.colors.goldText}
            style={{ marginRight: 8, marginTop: 1 }}
          />
          <View style={{ flex: 1 }}>
            <AppText
              variant="subheading"
              color={theme.colors.goldText}
              style={{ fontSize: 13 }}
            >
              நேரடி சென்சார் கிடைக்கவில்லை
            </AppText>
            <AppText
              variant="caption"
              color={theme.colors.goldText}
              style={{ marginTop: 3, fontSize: 11, lineHeight: 16 }}
            >
              இந்தச் சாதனத்தில் காந்தமானி (magnetometer) சென்சார்
              இல்லை அல்லது இந்த பில்டில் இன்னும் இணைக்கப்படவில்லை. மேலே
              காட்டப்படும் கிப்லா கோணம் ({bearing.toFixed(1)}°) உங்கள்
              இருப்பிடத்திற்காக ஆஃப்லைனில் கணக்கிடப்பட்டுள்ளது.
            </AppText>
          </View>
        </Card>
      ) : null}
    </>
  );
});

function InfoLine({
  icon,
  text,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  text: string;
}) {
  const theme = useAppTheme();

  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
      <Ionicons
        name={icon}
        size={15}
        color={theme.colors.textMuted}
        style={{ marginTop: 2, marginRight: 8 }}
      />
      <AppText
        variant="bodySmall"
        color={theme.colors.textSecondary}
        style={{ flex: 1, fontSize: 12, lineHeight: 18 }}
      >
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  locationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
  locationIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
