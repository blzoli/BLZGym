import { useSQLiteContext } from 'expo-sqlite';
import { useState, type RefObject } from 'react';

import { Button, Field, Label, Screen } from '@/components/workout-ui';
import { saveCustomExercise, type SavedExercise } from '@/database';
import { isBundledExercise } from '@/exercise-catalog';

const fields = [
  { key: 'target', label: 'Target muscle', placeholder: 'e.g. Lats' },
  { key: 'equipment', label: 'Equipment', placeholder: 'e.g. Dumbbell' },
  { key: 'bodyPart', label: 'Body area', placeholder: 'e.g. Upper body' },
  { key: 'muscleGroups', label: 'Muscle groups', placeholder: 'Separate groups with commas' },
  { key: 'secondaryMuscles', label: 'Secondary muscles', placeholder: 'Separate muscles with commas' },
  { key: 'steps', label: 'Instructions', placeholder: 'Write one step per line' },
] as const;

type Props = {
  initialExercise: SavedExercise;
  variation?: boolean;
  editing?: boolean;
  choosing: boolean;
  onCancel: () => void;
  onSaved: (name: string) => Promise<void>;
  saving: RefObject<boolean>;
};

export default function CustomExerciseForm({ initialExercise, variation, editing, choosing, onCancel, onSaved, saving }: Props) {
  const db = useSQLiteContext();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const nicknameOnly = Boolean(editing && isBundledExercise(initialExercise.name));
  const [draft, setDraft] = useState(() => ({
    name: initialExercise.name,
    nickname: initialExercise.nickname ?? '',
    target: initialExercise.target ?? '',
    equipment: initialExercise.equipment ?? '',
    bodyPart: initialExercise.bodyPart ?? '',
    muscleGroups: initialExercise.muscleGroups?.join(', ') ?? '',
    secondaryMuscles: initialExercise.secondaryMuscles?.join(', ') ?? '',
    steps: initialExercise.steps?.join('\n') ?? '',
  }));

  async function submit() {
    if (saving.current) return;
    const name = draft.name.trim();
    if (!name || (!nicknameOnly && isBundledExercise(name))) {
      setError(name ? 'That name is already in the exercise catalog.' : 'Enter an exercise name.');
      return;
    }

    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const savedName = await saveCustomExercise(db, {
        name,
        nickname: draft.nickname.trim() || (editing ? '' : undefined),
        ...(nicknameOnly ? {} : {
          equipment: draft.equipment.trim() || (editing ? '' : undefined),
          bodyPart: draft.bodyPart.trim() || (editing ? '' : undefined),
          muscleGroups: readList(draft.muscleGroups, /[,\n]/) ?? (editing ? [] : undefined),
          secondaryMuscles: readList(draft.secondaryMuscles, /[,\n]/) ?? (editing ? [] : undefined),
          steps: readList(draft.steps, /\r?\n/) ?? (editing ? [] : undefined),
          target: draft.target.trim() || (editing ? '' : undefined),
        }),
      }, { createOnly: variation });
      if (savedName === null) {
        setError('That exercise name already exists. Give your variation a new name.');
        return;
      }
      await onSaved(savedName);
    } catch {
      setError('Could not save the exercise. Try again.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <Screen title={editing ? 'Edit exercise' : variation ? 'Exercise variation' : 'Custom exercise'}>
      <Label>Exercise name</Label>
      <Field
        accessibilityLabel="Custom exercise name"
        placeholder="e.g. Single-arm cable row"
        value={draft.name}
        editable={!busy && !editing}
        onChangeText={(name) => setDraft((current) => ({ ...current, name }))}
      />
      <Field
        label="Nickname (optional)"
        value={draft.nickname}
        editable={!busy}
        onChangeText={(nickname) => setDraft((current) => ({ ...current, nickname }))}
      />
      {!nicknameOnly && fields.map(({ key, label, placeholder }) => (
        <Field
          key={key}
          label={label}
          accessibilityLabel={label}
          placeholder={placeholder}
          value={draft[key]}
          editable={!busy}
          multiline={key === 'steps'}
          onChangeText={(value) => setDraft((current) => ({ ...current, [key]: value }))}
        />
      ))}
      {error !== '' && <Label>{error}</Label>}
      <Button mode="contained" title={choosing ? 'Save and add' : 'Save exercise'} disabled={busy} onPress={submit} />
      <Button mode="text" title="Cancel" disabled={busy} onPress={onCancel} />
    </Screen>
  );
}

function readList(value: string, separator: RegExp) {
  const items = value.split(separator).map((item) => item.trim()).filter(Boolean);
  return items.length ? items : undefined;
}
