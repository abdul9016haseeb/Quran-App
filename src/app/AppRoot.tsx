import { Amiri_400Regular } from '@expo-google-fonts/amiri/400Regular';
import { Amiri_700Bold } from '@expo-google-fonts/amiri/700Bold';
import { NotoSansTamil_400Regular } from '@expo-google-fonts/noto-sans-tamil/400Regular';
import { NotoSansTamil_500Medium } from '@expo-google-fonts/noto-sans-tamil/500Medium';
import { NotoSansTamil_600SemiBold } from '@expo-google-fonts/noto-sans-tamil/600SemiBold';
import { NotoSansTamil_700Bold } from '@expo-google-fonts/noto-sans-tamil/700Bold';
import { NotoSerifTamil_400Regular } from '@expo-google-fonts/noto-serif-tamil/400Regular';
import { NotoSerifTamil_600SemiBold } from '@expo-google-fonts/noto-serif-tamil/600SemiBold';
import { NotoSerifTamil_700Bold } from '@expo-google-fonts/noto-serif-tamil/700Bold';
import { useFonts } from 'expo-font';
import { SQLiteProvider } from 'expo-sqlite';
import React, { Suspense, useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { RootNavigator } from '../navigation/RootNavigator';
import {
  ensureQuranDatabaseReady,
  QURAN_DB_NAME,
} from '../services/storage/quranDatabaseBootstrap';
import { PreferencesProvider } from './providers/PreferencesProvider';

const QURAN_DB_ASSET_ID: number = require('../../assets/quran.db');

export function AppRoot() {
  const [fontsLoaded] = useFonts({
    Amiri_400Regular,
    Amiri_700Bold,
    NotoSansTamil_400Regular,
    NotoSansTamil_500Medium,
    NotoSansTamil_600SemiBold,
    NotoSansTamil_700Bold,
    NotoSerifTamil_400Regular,
    NotoSerifTamil_600SemiBold,
    NotoSerifTamil_700Bold,
  });
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [bootstrapAttempt, setBootstrapAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    ensureQuranDatabaseReady(QURAN_DB_ASSET_ID)
      .then(() => {
        if (!cancelled) {
          setDbReady(true);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const message =
            err instanceof Error && err.message
              ? err.message
              : 'குர்ஆன் தரவுத்தளத்தைத் தயார் செய்ய முடியவில்லை.';
          setDbError(message);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [bootstrapAttempt]);

  const retryBootstrap = useCallback(() => {
    setDbReady(false);
    setDbError(null);
    setBootstrapAttempt((attempt) => attempt + 1);
  }, []);

  if (dbError) {
    return (
      <View style={styles.loading}>
        <View style={styles.loadingMark}>
          <Text style={styles.loadingArabic}>القرآن</Text>
        </View>
        <Text style={styles.loadingTitle}>அல் குர்ஆன்</Text>
        <Text style={styles.errorText}>
          தரவுத்தளப் புதுப்பிப்பில் பிழை ஏற்பட்டது. மீண்டும் முயலவும்.
        </Text>
        <Text style={styles.errorDetail} numberOfLines={3}>
          {dbError}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="தரவுத்தளத் தயாரிப்பை மீண்டும் முயல்க"
          onPress={retryBootstrap}
          style={({ pressed }) => [
            styles.retryButton,
            { opacity: pressed ? 0.8 : 1 },
          ]}
        >
          <Text style={styles.retryText}>மீண்டும் முயல்க</Text>
        </Pressable>
      </View>
    );
  }

  if (!fontsLoaded || !dbReady) {
    return (
      <View style={styles.loading}>
        <View style={styles.loadingMark}>
          <Text style={styles.loadingArabic}>القرآن</Text>
        </View>
        <Text style={styles.loadingTitle}>அல் குர்ஆன்</Text>
        <ActivityIndicator
          color="#C5A059"
          size="small"
          style={{ marginTop: 18 }}
        />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <PreferencesProvider>
        <Suspense
          fallback={
            <View style={styles.loading}>
              <ActivityIndicator color="#C5A059" size="small" />
            </View>
          }
        >
          <SQLiteProvider
            databaseName={QURAN_DB_NAME}
            assetSource={{ assetId: QURAN_DB_ASSET_ID }}
          >
            <RootNavigator />
          </SQLiteProvider>
        </Suspense>
      </PreferencesProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: '#0B5D3B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingMark: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 1,
    borderColor: '#C5A059',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  loadingArabic: {
    color: '#C5A059',
    fontSize: 24,
  },
  loadingTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    letterSpacing: 0.3,
  },
  errorText: {
    color: '#FFFFFF',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 16,
    paddingHorizontal: 28,
    lineHeight: 21,
  },
  errorDetail: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 28,
  },
  retryButton: {
    marginTop: 18,
    minHeight: 44,
    minWidth: 140,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: '#C5A059',
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    color: '#0B5D3B',
    fontSize: 14,
    fontWeight: '600',
  },
});
