import { DarkTheme, ThemeProvider } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Suspense } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { MD3DarkTheme, PaperProvider } from 'react-native-paper';

import AppTabs from '@/components/app-tabs';
import { appColors as colors, workoutAccent } from '@/constants/theme';
import { initializeDatabase } from '@/database';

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
  if (Platform.OS === 'web') {
    return <Text>Open ZolGym in Expo Go on an Android or iOS device or emulator.</Text>;
  }

  return (
    <ThemeProvider value={navigationTheme}>
      <PaperProvider theme={paperTheme}>
        <StatusBar style="light" />
        <Suspense fallback={
          <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
            <ActivityIndicator color={workoutAccent} accessibilityLabel="Opening workout database" />
          </View>
        }>
          {/* Tab queries start only after the local schema is ready. */}
          <SQLiteProvider databaseName="zolgym.db" onInit={initializeDatabase} useSuspense>
            <GestureHandlerRootView style={{ flex: 1 }}>
              <AppTabs />
            </GestureHandlerRootView>
          </SQLiteProvider>
        </Suspense>
      </PaperProvider>
    </ThemeProvider>
  );
}
