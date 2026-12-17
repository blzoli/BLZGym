import { SymbolView } from 'expo-symbols';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

import { appColors as colors } from '@/constants/theme';
import type { FormRating } from '@/database';

const formOptions = [
  { value: 1, symbol: 'sentiment_very_dissatisfied', emoji: '😣', label: 'Very poor' },
  { value: 2, symbol: 'sentiment_dissatisfied', emoji: '🙁', label: 'Poor' },
  { value: 3, symbol: 'sentiment_neutral', emoji: '😐', label: 'Okay' },
  { value: 4, symbol: 'sentiment_satisfied', emoji: '🙂', label: 'Good' },
  { value: 5, symbol: 'sentiment_very_satisfied', emoji: '😄', label: 'Excellent' },
] as const;

const neutral = formOptions[2];

export default function FormRatingScale({ value, onChange, disabled = false }: {
  value?: FormRating | null;
  onChange?: (value: FormRating | null) => void;
  disabled?: boolean;
}) {
  const selected = formOptions.find((option) => option.value === value) ?? neutral;
  return (
    <View
      accessible={!onChange}
      accessibilityRole={onChange ? 'radiogroup' : undefined}
      accessibilityLabel={onChange ? undefined : `Form ${selected.value} out of 5, ${selected.label}`}
      style={styles.scale}>
      {onChange && <Text variant="labelMedium">Form:</Text>}
      {formOptions.map((option) => {
        const checked = option === selected;
        const style = [styles.option, !onChange && styles.compactOption, checked && styles.selected];
        const face = Platform.OS === 'android' ? (
          <SymbolView name={{ android: option.symbol }} tintColor={colors.text} size={19} />
        ) : <Text>{option.emoji}</Text>;

        if (!onChange) {
          return (
            <View key={option.value} style={style} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {face}
            </View>
          );
        }

        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={`Form ${option.value} out of 5, ${option.label}`}
            accessibilityState={{ checked, disabled }}
            disabled={disabled}
            onPress={() => {
              if (!checked) onChange(option === neutral ? null : option.value);
            }}
            style={style}>
            {face}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  scale: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  option: { width: 30, height: 40, borderWidth: 1, borderColor: 'transparent', borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  compactOption: { width: 24, height: 28, borderRadius: 8 },
  selected: { backgroundColor: colors.backgroundSelected, borderColor: colors.text },
});
