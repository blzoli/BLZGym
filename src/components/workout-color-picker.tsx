import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import { appColors, listGap, workoutAccent } from '@/constants/theme';

export const defaultWorkoutColor = workoutAccent;

const palette = [
  { name: 'Mint', value: defaultWorkoutColor },
  { name: 'Sky blue', value: '#88C8F8' },
  { name: 'Lavender', value: '#C2ACF8' },
  { name: 'Pink', value: '#F2A6C8' },
  { name: 'Coral', value: '#FF9D8B' },
  { name: 'Orange', value: '#F7B672' },
  { name: 'Gold', value: '#EBD479' },
  { name: 'Lime', value: '#BDD985' },
];

export default function WorkoutColorPicker({ value, disabled, onChange }: {
  value: string;
  disabled?: boolean;
  onChange: (color: string) => void;
}) {
  return (
    <View accessibilityRole="radiogroup" style={styles.palette}>
      {palette.map((color) => (
        <Pressable
          key={color.value}
          accessibilityLabel={color.name}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === color.value, disabled }}
          disabled={disabled}
          onPress={() => onChange(color.value)}
          style={[styles.swatch, { backgroundColor: color.value }, value === color.value && styles.selected]}>
          {value === color.value && <Text style={styles.check}>{'\u2713'}</Text>}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  palette: { flexDirection: 'row', flexWrap: 'wrap', gap: listGap, maxWidth: 4 * 44 + 3 * listGap },
  swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  selected: { borderColor: appColors.text },
  check: { color: appColors.background, fontWeight: '700', fontSize: 18 },
});
