import type { Session, SessionExercise, SessionSet } from '@/database';

export function describeSets(sets: SessionSet[]) {
  return sets.map(({ reps, weight }) => weight === null ? `${reps} reps` : `${reps} reps × ${weight} kg`);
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
  sets: number;
};

export function getExerciseProgress(sessions: Session[]) {
  const progress = new Map<string, ExerciseProgress[]>();
  // Database history is newest first. Build each series from oldest to newest.
  for (const session of [...sessions].reverse()) {
    for (const { name, sets } of session.exercises) {
      if (sets.length === 0) continue;
      const series = progress.get(name) ?? [];
      let point = series.at(-1);
      // Repeating an exercise within one workout contributes to a single session result.
      if (!point || point.sessionId !== session.id) {
        point = { sessionId: session.id, date: session.startedAt, totalReps: 0, bestSet: 0, heaviestWeight: null, sets: 0 };
        series.push(point);
        progress.set(name, series);
      }
      for (const { reps, weight } of sets) {
        point.totalReps += reps;
        point.bestSet = Math.max(point.bestSet, reps);
        if (weight !== null) point.heaviestWeight = Math.max(point.heaviestWeight ?? weight, weight);
        point.sets++;
      }
    }
  }
  return progress;
}
