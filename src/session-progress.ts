import type { Session, SessionExercise, SessionSet } from '@/database';

export function describeSets(sets: SessionSet[]) {
  return sets.map(({ reps, weight, form }) => {
    const result = weight === null ? `${reps} reps` : `${reps} reps × ${weight} kg`;
    return form == null ? result : `${result} (form ${form}/5)`;
  });
}

const formMultipliers = { 1: 0.9, 2: 0.95, 3: 1, 4: 1.05, 5: 1.1 };

export function formMultiplier(form: SessionSet['form']) {
  return form == null ? 1 : formMultipliers[form];
}

export function effectiveWeight(weight: number, doubleWeight?: boolean) {
  return doubleWeight ? weight * 2 : weight;
}

export function estimateSetStrength({ reps, weight, form }: SessionSet, doubleWeight?: boolean) {
  if (weight === null || weight <= 0 || reps <= 0) return null;
  return effectiveWeight(weight, doubleWeight) * (1 + reps / 30) * formMultiplier(form);
}

export function getPreviousExercises(sessions: Session[], names: string[], workoutId: number) {
  // History is newest first. Both maps can point to the same exercise entry when the sources match.
  const remaining = new Set(names);
  const latest = new Map<string, SessionExercise>();
  const sameWorkout = new Map<string, SessionExercise>();
  for (const session of sessions) {
    for (const exercise of session.exercises) {
      if (!remaining.has(exercise.name) || (exercise.sets.length === 0 && !exercise.comment)) continue;
      if (!latest.has(exercise.name)) latest.set(exercise.name, exercise);
      if (session.workoutId === workoutId && !sameWorkout.has(exercise.name)) {
        sameWorkout.set(exercise.name, exercise);
      }
      if (latest.has(exercise.name) && sameWorkout.has(exercise.name)) remaining.delete(exercise.name);
    }
    if (remaining.size === 0) break;
  }
  return { latest, sameWorkout };
}

export type ExerciseProgress = {
  sessionId: number;
  date: string;
  totalReps: number;
  bestSet: number;
  heaviestWeight: number | null;
  estimated1RM: number | null;
  sets: number;
};

export function getExerciseProgress(sessions: Session[]) {
  const progress = new Map<string, ExerciseProgress[]>();
  // Database history is newest first. Build each series from oldest to newest.
  for (const session of [...sessions].reverse()) {
    for (const { name, sets, doubleWeight } of session.exercises) {
      if (sets.length === 0) continue;
      const series = progress.get(name) ?? [];
      let point = series.at(-1);
      // Repeating an exercise within one workout contributes to a single session result.
      if (!point || point.sessionId !== session.id) {
        point = { sessionId: session.id, date: session.startedAt, totalReps: 0, bestSet: 0, heaviestWeight: null, estimated1RM: null, sets: 0 };
        series.push(point);
        progress.set(name, series);
      }
      for (const set of sets) {
        const { reps, weight } = set;
        point.totalReps += reps;
        point.bestSet = Math.max(point.bestSet, reps);
        if (weight !== null) {
          const effective = effectiveWeight(weight, doubleWeight);
          point.heaviestWeight = Math.max(point.heaviestWeight ?? effective, effective);
        }
        const estimate = estimateSetStrength(set, doubleWeight);
        if (estimate !== null) point.estimated1RM = Math.max(point.estimated1RM ?? estimate, estimate);
        point.sets++;
      }
    }
  }
  return progress;
}
