import { DarkTheme, ThemeProvider } from 'expo-router';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { SQLiteProvider } from 'expo-sqlite';
import { hide } from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { Suspense, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { MD3DarkTheme, PaperProvider } from 'react-native-paper';

import { SessionFeedbackProvider } from '@/components/session-feedback';
import AppTabs from '@/components/app-tabs';
import { appColors as colors, workoutAccent } from '@/constants/theme';
import { initializeDatabase } from '@/database';
import { WeightUnitProvider } from '@/hooks/use-weight-unit';

const paperTheme = {
  ...MD3DarkTheme,
  roundness: 5,
  colors: {
    ...MD3DarkTheme.colors,
    primary: workoutAccent,
    onPrimary: '#123421',
    secondaryContainer: colors.backgroundSelected,
    onSecondaryContainer: colors.text,
    background: colors.background,
    surface: colors.backgroundElement,
    onSurface: colors.text,
    onSurfaceVariant: colors.textSecondary,
    outline: '#677A6D',
    outlineVariant: colors.backgroundSelected,
  },
};
const navigationTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.background, card: colors.backgroundElement, primary: workoutAccent },
};

export default function TabLayout() {
  const [previewSplash, setPreviewSplash] = useState(() => Platform.OS !== 'web' && Boolean(Constants.expoGoConfig));
  const [logoLoaded, setLogoLoaded] = useState(false);

  useEffect(() => {
    if (!previewSplash || !logoLoaded) return;
    hide();
    const timer = setTimeout(() => setPreviewSplash(false), 900);
    return () => clearTimeout(timer);
  }, [logoLoaded, previewSplash]);

  if (Platform.OS === 'web') {
    return <Text>Open BLZGym in Expo Go on an Android or iOS device or emulator.</Text>;
  }

  return (
    <ThemeProvider value={navigationTheme}>
      <PaperProvider theme={paperTheme}>
        <StatusBar style="light" />
        <View style={styles.root}>
          {previewSplash ? (
            <BrandedSplash onLogoLoaded={() => setLogoLoaded(true)} />
          ) : (
            <Suspense fallback={<BrandedSplash />}>
              {/* Tab queries start only after the local schema is ready. */}
              <SQLiteProvider databaseName="zolgym.db" onInit={initializeDatabase} useSuspense>
                <GestureHandlerRootView style={styles.root}>
                  <SessionFeedbackProvider>
                    <WeightUnitProvider>
                      <AppTabs />
                    </WeightUnitProvider>
                  </SessionFeedbackProvider>
                </GestureHandlerRootView>
              </SQLiteProvider>
            </Suspense>
          )}
        </View>
      </PaperProvider>
    </ThemeProvider>
  );
}

function BrandedSplash({ onLogoLoaded }: { onLogoLoaded?: () => void }) {
  return (
    <View style={styles.splash}>
      <StatusBar style="dark" />
      <Image
        source={require('@/assets/images/BLZGym-logo.png')}
        style={styles.logo}
        contentFit="contain"
        accessibilityLabel="BLZGym loading"
        onLoadEnd={onLogoLoaded}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  logo: { width: 180, height: 50 },
});
