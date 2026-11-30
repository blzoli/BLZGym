import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { BackHandler, Platform } from 'react-native';

// Only the focused tab should intercept Back for its in-place screens.
export function useAndroidBack(enabled: boolean, onBack: () => void) {
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'android' || !enabled) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [enabled, onBack]));
}
