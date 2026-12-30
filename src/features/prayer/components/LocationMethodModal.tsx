import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '../../../app/providers/PreferencesProvider';
import { AppText } from '../../../components/ui/AppText';
import { IconButton } from '../../../components/ui/IconButton';
import { SearchField } from '../../../components/ui/SearchField';
import { TAMIL_NADU_CITIES, type CityPreset } from '../../../data/tamilNaduCities';
import {
  DEFAULT_PRAYER_OFFSETS,
  type AsrMadhabId,
  type PrayerCalculationMethodId,
  type StoredPrayerSettings,
} from '../../../services/storage/preferenceSchema';
import {
  ASR_MADHAB_OPTIONS,
  CALCULATION_METHOD_OPTIONS,
  hasAnyPrayerOffset,
} from '../prayerCalculator';

type SettingsTab = 'location' | 'method';

interface LocationMethodModalProps {
  visible: boolean;
  settings: StoredPrayerSettings;
  onClose: () => void;
  onUpdate: (next: StoredPrayerSettings) => void;
}

export function LocationMethodModal({
  visible,
  settings,
  onClose,
  onUpdate,
}: LocationMethodModalProps) {
  if (!visible) {
    return null;
  }

  return (
    <LocationMethodContent
      settings={settings}
      onClose={onClose}
      onUpdate={onUpdate}
    />
  );
}

function LocationMethodContent({
  settings,
  onClose,
  onUpdate,
}: Omit<LocationMethodModalProps, 'visible'>) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<SettingsTab>('location');
  const [cityQuery, setCityQuery] = useState('');
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const filteredCities = useMemo(() => {
    const needle = cityQuery.trim().toLowerCase();
    if (!needle) {
      return TAMIL_NADU_CITIES;
    }
    return TAMIL_NADU_CITIES.filter(
      (city) =>
        city.nameTamil.toLowerCase().includes(needle) ||
        city.nameLatin.toLowerCase().includes(needle) ||
        city.districtTamil.toLowerCase().includes(needle),
    );
  }, [cityQuery]);

  const handleSelectCity = (city: CityPreset) => {
    setGpsError(null);
    onUpdate({
      ...settings,
      location: {
        id: city.id,
        nameTamil: city.nameTamil,
        nameLatin: city.nameLatin,
        districtTamil: city.districtTamil,
        latitude: city.latitude,
        longitude: city.longitude,
        source: 'preset',
      },
    });
    onClose();
  };

  const handleUseGps = async () => {
    setGpsBusy(true);
    setGpsError(null);
    try {
      const Location = await import('expo-location');
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setGpsError(
          'இருப்பிட அனுமதி வழங்கப்படவில்லை. கீழே உள்ள பட்டியலில் நகரத்தைத் தேர்ந்தெடுக்கவும்.',
        );
        return;
      }

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const { latitude, longitude } = position.coords;

      let nameLatin = `${latitude.toFixed(2)}°, ${longitude.toFixed(2)}°`;
      let nameTamil = 'தற்போதைய இடம்';
      let districtTamil = 'GPS இருப்பிடம்';

      try {
        const [place] = await Location.reverseGeocodeAsync({
          latitude,
          longitude,
        });
        if (place) {
          const cityName =
            place.city ?? place.subregion ?? place.region ?? undefined;
          if (cityName) {
            nameLatin = cityName;
            nameTamil = cityName;
          }
          const regionName = [place.subregion, place.region]
            .filter(Boolean)
            .join(', ');
          if (regionName) {
            districtTamil = regionName;
          }
        }
      } catch {
        // Offline reverse geocoding may fail; coordinates still calculate accurately.
      }

      onUpdate({
        ...settings,
        location: {
          id: 'gps',
          nameTamil,
          nameLatin,
          districtTamil,
          latitude,
          longitude,
          source: 'gps',
        },
      });
      onClose();
    } catch {
      setGpsError(
        'இருப்பிடத்தைப் பெற முடியவில்லை. நகரப் பட்டியலில் இருந்து தேர்வு செய்யவும்.',
      );
    } finally {
      setGpsBusy(false);
    }
  };

  const handleMethodChange = (method: PrayerCalculationMethodId) => {
    onUpdate({ ...settings, method });
  };

  const handleMadhabChange = (madhab: AsrMadhabId) => {
    onUpdate({ ...settings, madhab });
  };

  const handleResetOffsets = () => {
    onUpdate({
      ...settings,
      offsets: { ...DEFAULT_PRAYER_OFFSETS },
    });
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="இருப்பிட அமைப்புகளை மூடு"
          onPress={onClose}
          style={styles.backdropDismiss}
        />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surface,
              borderTopLeftRadius: theme.radii.xxl,
              borderTopRightRadius: theme.radii.xxl,
              paddingBottom: Math.max(insets.bottom, theme.spacing.lg),
            },
          ]}
        >
          <View
            style={[
              styles.grabber,
              {
                backgroundColor: theme.colors.borderStrong,
                marginTop: theme.spacing.sm,
                marginBottom: theme.spacing.sm,
              },
            ]}
          />

          <View style={[styles.header, { paddingHorizontal: theme.spacing.lg }]}>
            <AppText
              variant="heading"
              style={{ fontFamily: theme.fonts.tamilBold }}
            >
              இருப்பிடம் & கணக்கீட்டு முறை
            </AppText>
            <IconButton name="close" label="மூடு" onPress={onClose} />
          </View>

          <View
            style={[styles.tabRow, { borderBottomColor: theme.colors.divider }]}
          >
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'location' }}
              accessibilityLabel="இருப்பிடம்"
              onPress={() => setActiveTab('location')}
              style={styles.tabButton}
            >
              <AppText
                variant="bodySmall"
                color={
                  activeTab === 'location'
                    ? theme.colors.primary
                    : theme.colors.textMuted
                }
                style={{
                  fontFamily:
                    activeTab === 'location'
                      ? theme.fonts.tamilSemiBold
                      : theme.fonts.tamilMedium,
                }}
              >
                இருப்பிடம்
              </AppText>
              <View
                style={[
                  styles.tabIndicator,
                  {
                    backgroundColor:
                      activeTab === 'location'
                        ? theme.colors.primary
                        : 'transparent',
                  },
                ]}
              />
            </Pressable>

            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === 'method' }}
              accessibilityLabel="முறை மற்றும் மத்ஹப்"
              onPress={() => setActiveTab('method')}
              style={styles.tabButton}
            >
              <AppText
                variant="bodySmall"
                color={
                  activeTab === 'method'
                    ? theme.colors.primary
                    : theme.colors.textMuted
                }
                style={{
                  fontFamily:
                    activeTab === 'method'
                      ? theme.fonts.tamilSemiBold
                      : theme.fonts.tamilMedium,
                }}
              >
                முறை & மத்ஹப்
              </AppText>
              <View
                style={[
                  styles.tabIndicator,
                  {
                    backgroundColor:
                      activeTab === 'method'
                        ? theme.colors.primary
                        : 'transparent',
                  },
                ]}
              />
            </Pressable>
          </View>

          {activeTab === 'location' ? (
            <View
              style={[
                styles.locationBody,
                { paddingHorizontal: theme.spacing.lg },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="GPS மூலம் தற்போதைய இடத்தைக் கண்டறி"
                disabled={gpsBusy}
                onPress={handleUseGps}
                style={({ pressed }) => [
                  styles.gpsButton,
                  {
                    backgroundColor: theme.colors.primarySoft,
                    borderColor: theme.colors.borderStrong,
                    borderRadius: theme.radii.md,
                    marginTop: theme.spacing.md,
                    opacity: gpsBusy ? 0.65 : pressed ? 0.8 : 1,
                  },
                ]}
              >
                {gpsBusy ? (
                  <ActivityIndicator
                    size="small"
                    color={theme.colors.primary}
                    style={{ marginRight: theme.spacing.sm }}
                  />
                ) : (
                  <Ionicons
                    name="locate"
                    size={18}
                    color={theme.colors.primary}
                    style={{ marginRight: theme.spacing.sm }}
                  />
                )}
                <AppText
                  variant="subheading"
                  color={theme.colors.onPrimarySoft}
                  style={{ fontSize: theme.fontSize.bodySmall }}
                >
                  {gpsBusy
                    ? 'இருப்பிடம் கண்டறியப்படுகிறது…'
                    : 'தற்போதைய இடத்தைக் கண்டறி (GPS)'}
                </AppText>
              </Pressable>

              {gpsError ? (
                <AppText
                  variant="caption"
                  color={theme.colors.danger}
                  style={{ marginTop: theme.spacing.xs }}
                >
                  {gpsError}
                </AppText>
              ) : null}

              <View style={{ marginTop: theme.spacing.md }}>
                <SearchField
                  value={cityQuery}
                  onChangeText={setCityQuery}
                  placeholder="நகரம் தேடுங்கள்…"
                />
              </View>

              <ScrollView
                style={styles.cityList}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {filteredCities.map((city) => {
                  const selected =
                    settings.location.source === 'preset' &&
                    settings.location.id === city.id;
                  return (
                    <Pressable
                      key={city.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`${city.nameTamil}, ${city.districtTamil}`}
                      onPress={() => handleSelectCity(city)}
                      style={({ pressed }) => [
                        styles.cityRow,
                        {
                          borderBottomColor: theme.colors.divider,
                          backgroundColor: selected
                            ? theme.colors.primarySoft
                            : pressed
                              ? theme.colors.surfaceMuted
                              : 'transparent',
                          borderRadius: selected ? theme.radii.sm : 0,
                          paddingHorizontal: theme.spacing.sm,
                        },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <AppText
                          variant="bodySmall"
                          color={
                            selected
                              ? theme.colors.onPrimarySoft
                              : theme.colors.text
                          }
                          style={{
                            fontFamily: selected
                              ? theme.fonts.tamilSemiBold
                              : theme.fonts.tamilMedium,
                          }}
                        >
                          {city.nameTamil}
                        </AppText>
                        <AppText variant="caption" style={{ fontSize: 10 }}>
                          {city.nameLatin} · {city.districtTamil}
                        </AppText>
                      </View>
                      {selected ? (
                        <Ionicons
                          name="checkmark-circle"
                          size={20}
                          color={theme.colors.primary}
                        />
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : (
            <ScrollView
              contentContainerStyle={{
                paddingHorizontal: theme.spacing.lg,
                paddingTop: theme.spacing.md,
                paddingBottom: theme.spacing.md,
              }}
              showsVerticalScrollIndicator={false}
            >
              <AppText
                variant="label"
                color={theme.colors.textSecondary}
                style={{ marginBottom: theme.spacing.sm }}
              >
                அஸ்ர் மத்ஹப்
              </AppText>
              <View style={styles.chipRow}>
                {ASR_MADHAB_OPTIONS.map((option) => {
                  const active = settings.madhab === option.id;
                  return (
                    <Pressable
                      key={option.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => handleMadhabChange(option.id)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active
                            ? theme.colors.primary
                            : theme.colors.surfaceMuted,
                          borderRadius: theme.radii.pill,
                        },
                      ]}
                    >
                      <AppText
                        variant="label"
                        color={
                          active
                            ? theme.colors.onPrimary
                            : theme.colors.textSecondary
                        }
                      >
                        {option.labelTamil}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>

              <AppText
                variant="label"
                color={theme.colors.textSecondary}
                style={{
                  marginTop: theme.spacing.lg,
                  marginBottom: theme.spacing.sm,
                }}
              >
                கணக்கீட்டு முறை
              </AppText>
              <View style={styles.methodList}>
                {CALCULATION_METHOD_OPTIONS.map((option) => {
                  const active = settings.method === option.id;
                  return (
                    <Pressable
                      key={option.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => handleMethodChange(option.id)}
                      style={[
                        styles.methodRow,
                        {
                          backgroundColor: active
                            ? theme.colors.primarySoft
                            : theme.colors.surfaceMuted,
                          borderColor: active
                            ? theme.colors.primary
                            : 'transparent',
                          borderRadius: theme.radii.sm,
                        },
                      ]}
                    >
                      <AppText
                        variant="bodySmall"
                        color={
                          active
                            ? theme.colors.onPrimarySoft
                            : theme.colors.text
                        }
                        style={{ flex: 1 }}
                      >
                        {option.labelTamil}
                      </AppText>
                      {active ? (
                        <Ionicons
                          name="checkmark-circle"
                          size={18}
                          color={theme.colors.primary}
                        />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>

              <AppText
                variant="caption"
                color={theme.colors.textMuted}
                style={{ marginTop: theme.spacing.lg, lineHeight: 18 }}
              >
                தனிப்பட்ட தொழுகை நேரங்களை மாற்ற தொழுகை நேரப் பக்கத்தில் உள்ள
                ‘திருத்து’ பொத்தானைப் பயன்படுத்தவும்.
              </AppText>

              {hasAnyPrayerOffset(settings.offsets) ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="அனைத்து நிமிடத் திருத்தங்களையும் பூஜ்ஜியமாக மாற்று"
                  onPress={handleResetOffsets}
                  style={({ pressed }) => [
                    styles.resetOffsetsButton,
                    { opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <AppText
                    variant="label"
                    color={theme.colors.primary}
                    style={{ fontSize: theme.fontSize.caption }}
                  >
                    அனைத்துத் திருத்தங்களையும் மீட்டமை (0)
                  </AppText>
                </Pressable>
              ) : null}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdropDismiss: {
    flex: 1,
  },
  sheet: {
    maxHeight: '84%',
    overflow: 'hidden',
  },
  grabber: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
  },
  tabRow: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabButton: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 12,
  },
  tabIndicator: {
    height: 3,
    width: '100%',
    marginTop: 10,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
  },
  locationBody: {
    flexShrink: 1,
  },
  gpsButton: {
    minHeight: 46,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  cityList: {
    marginTop: 10,
    maxHeight: 340,
  },
  cityRow: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
  },
  resetOffsetsButton: {
    minHeight: 44,
    alignSelf: 'flex-start',
    justifyContent: 'center',
    marginTop: 4,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  methodList: {
    gap: 6,
  },
  methodRow: {
    minHeight: 46,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
  },
});
