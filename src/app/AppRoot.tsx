import Ionicons from '@expo/vector-icons/Ionicons';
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
import { StatusBar } from 'expo-status-bar';
import React, { Component, Suspense, useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { RootNavigator } from '../navigation/RootNavigator';
import { OpenRecitationPoCHarness } from '../features/dev/OpenRecitationPoCHarness';
import {
  ensureQuranDatabaseReady,
  QURAN_DB_NAME,
} from '../services/storage/quranDatabaseBootstrap';
import { hideBrandSplash } from './brandSplash';
import { PreferencesProvider } from './providers/PreferencesProvider';
import { StartupReadyContext } from './startupReadiness';

const QURAN_DB_ASSET_ID: number = require('../../assets/quran.db');

interface StartupErrorBoundaryState {
  errorMessage: string | null;
}

class StartupErrorBoundary extends Component<
  { children: React.ReactNode; onError: (message: string) => void },
  StartupErrorBoundaryState
> {
  state: StartupErrorBoundaryState = { errorMessage: null };

  static getDerivedStateFromError(error: unknown): StartupErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'தரவுத்தளத்தைத் திறக்க முடியவில்லை.';
    return { errorMessage: message };
  }

  componentDidCatch(error: unknown) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'தரவுத்தளத்தைத் திறக்க முடியவில்லை.';
    this.props.onError(message);
  }

  render() {
    if (this.state.errorMessage) {
      return null;
    }
    return this.props.children;
  }
}

export function AppRoot() {
  const [fontsLoaded, fontError] = useFonts({
    Amiri_400Regular,
    Amiri_700Bold,
    NotoSansTamil_400Regular,
    NotoSansTamil_500Medium,
    NotoSansTamil_600SemiBold,
    NotoSansTamil_700Bold,
    NotoSerifTamil_400Regular,
    NotoSerifTamil_600SemiBold,
    NotoSerifTamil_700Bold,
    ...Ionicons.font,
  });
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [homeReady, setHomeReady] = useState(false);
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
            err instanceof Error
              ? errorTextOrDefault(err)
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
    setHomeReady(false);
    setBootstrapAttempt((attempt) => attempt + 1);
  }, []);

  const handleHomeReady = useCallback(() => {
    setHomeReady(true);
  }, []);

  const handleSqliteError = useCallback((message: string) => {
    setDbError(message);
  }, []);

  const activeError =
    dbError ??
    (fontError
      ? fontError.message || 'எழுத்துருக்களை ஏற்ற முடியவில்லை.'
      : null);

  useEffect(() => {
    if (homeReady || activeError) {
      hideBrandSplash();
    }
  }, [homeReady, activeError]);

  if (activeError) {
    const errorTitle = dbError
      ? 'தரவுத்தளப் புதுப்பிப்பில் பிழை ஏற்பட்டது. மீண்டும் முயலவும்.'
      : 'செயலியின் எழுத்துருக்களை ஏற்ற முடியவில்லை. மீண்டும் முயலவும்.';
    return (
      <View accessibilityLabel={errorTitle} style={styles.errorContainer}>
        <StatusBar style="light" />
        <Text style={styles.errorText}>{errorTitle}</Text>
        <Text style={styles.errorDetail} numberOfLines={3}>
          {activeError}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="தயாரிப்பை மீண்டும் முயல்க"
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
    return <View style={styles.root} />;
  }

  return (
    <View style={styles.root}>
      <SafeAreaProvider>
        <PreferencesProvider>
          <StartupReadyContext.Provider value={handleHomeReady}>
            <StartupErrorBoundary
              key={bootstrapAttempt}
              onError={handleSqliteError}
            >
              <Suspense fallback={null}>
                <SQLiteProvider
                  databaseName={QURAN_DB_NAME}
                  assetSource={{ assetId: QURAN_DB_ASSET_ID }}
                >
                  <RootNavigator />
                  {__DEV__ && homeReady ? <OpenRecitationPoCHarness /> : null}
                </SQLiteProvider>
              </Suspense>
            </StartupErrorBoundary>
          </StartupReadyContext.Provider>
        </PreferencesProvider>
      </SafeAreaProvider>
    </View>
  );
}

function errorTextOrDefault(err: Error): string {
  return err.message || 'குர்ஆன் தரவுத்தளத்தைத் தயார் செய்ய முடியவில்லை.';
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0B5D3B',
  },
  errorContainer: {
    flex: 1,
    backgroundColor: '#0B5D3B',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  errorText: {
    color: '#FFFFFF',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
  },
  errorDetail: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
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
