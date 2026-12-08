import { Field } from '@/components/workout-ui';
import type { WorkoutRecommendations } from '@/database';

export default function WorkoutRecommendationFields({ value, label, disabled, onChange }: {
  value: WorkoutRecommendations;
  label: string;
  disabled: boolean;
  onChange: (change: WorkoutRecommendations) => void;
}) {
  return (
    <>
      <Field
        label="Recommended sets (optional)"
        accessibilityLabel={`Recommended sets for ${label}`}
        value={value.recommendedSets ?? ''}
        editable={!disabled}
        multiline
        onChangeText={(recommendedSets) => onChange({ recommendedSets })}
      />
      <Field
        label="Recommended reps (optional)"
        accessibilityLabel={`Recommended reps for ${label}`}
        value={value.recommendedReps ?? ''}
        editable={!disabled}
        multiline
        onChangeText={(recommendedReps) => onChange({ recommendedReps })}
      />
      <Field
        label="Machine setup instructions (optional)"
        accessibilityLabel={`Machine setup instructions for ${label}`}
        value={value.setupInstructions ?? ''}
        editable={!disabled}
        multiline
        onChangeText={(setupInstructions) => onChange({ setupInstructions })}
      />
    </>
  );
}
