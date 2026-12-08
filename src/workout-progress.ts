import type { Session } from '@/database';
import { estimateSetStrength, formMultiplier } from '@/session-progress';

export type SessionTrend = 'better' | 'worse' | 'same';
type ComparisonMetric = 'reps' | 'formAdjustedReps' | 'estimated1RM' | 'sets';
type ExerciseComparison = {
  name: string;
  result:
    | { trend: SessionTrend; before: number; after: number; metric: ComparisonMetric }
    | { reason: 'No sets logged' | 'No earlier comparable sets' };
};
export type SessionRecord = Session & {
  trend: SessionTrend | null;
  exerciseComparisons: ExerciseComparison[];
};

type ExercisePerformance = { sets: number; reps: number; hasForm: boolean; estimated1RM: number | null };

function getExercisePerformances(session: Session) {
  const performances = new Map<string, ExercisePerformance>();
  for (const { name, sets, doubleWeight } of session.exercises) {
    if (sets.length === 0) continue;
    const performance = performances.get(name) ?? { sets: 0, reps: 0, hasForm: false, estimated1RM: null };
    performance.sets += sets.length;
    for (const set of sets) {
      performance.reps += set.reps * formMultiplier(set.form);
      performance.hasForm ||= set.form != null;
      const estimate = estimateSetStrength(set, doubleWeight);
      if (estimate !== null) {
        performance.estimated1RM = Math.max(performance.estimated1RM ?? estimate, estimate);
      }
    }
    performances.set(name, performance);
  }
  return performances;
}

function compareWorkout(
  names: Set<string>,
  current: Map<string, ExercisePerformance>,
  previous: Map<string, ExercisePerformance> | undefined,
) {
  const exerciseComparisons: ExerciseComparison[] = [];
  let comparable = 0;
  let votes = 0;
  for (const name of names) {
    const now = current.get(name);
    const then = previous?.get(name);
    if (!now || !then) {
      exerciseComparisons.push({ name, result: { reason: now ? 'No earlier comparable sets' : 'No sets logged' } });
      continue;
    }
    let { reps: before } = then;
    let { reps: after } = now;
    let metric: ComparisonMetric = now.hasForm || then.hasForm ? 'formAdjustedReps' : 'reps';
    if (now.estimated1RM !== null && then.estimated1RM !== null) {
      before = then.estimated1RM;
      after = now.estimated1RM;
      metric = 'estimated1RM';
      if (Math.abs(after - before) <= 1e-8 && now.sets !== then.sets) {
        before = then.sets;
        after = now.sets;
        metric = 'sets';
      }
    }
    const difference = after - before;
    const vote = Math.abs(difference) > 1e-8 ? Math.sign(difference) : 0;
    const trend = vote > 0 ? 'better' : vote < 0 ? 'worse' : 'same';
    exerciseComparisons.push({ name, result: { trend, before, after, metric } });
    comparable++;
    votes += vote;
  }
  const trend: SessionTrend | null = !comparable ? null : votes > 0 ? 'better' : votes < 0 ? 'worse' : 'same';
  return { trend, exerciseComparisons };
}

export function getSessionRecords(sessions: Session[]): SessionRecord[] {
  const previousByWorkout = new Map<number, Map<string, ExercisePerformance>>();
  // SQLite supplies newest first. Walk backward so every result uses its predecessor.
  return [...sessions].reverse().map((session) => {
    const current = getExercisePerformances(session);
    const priorSession = session.workoutId === null ? undefined : previousByWorkout.get(session.workoutId);
    // Only the first session of a fork borrows the original workout's baseline.
    const previous = priorSession ?? (session.forkedFromWorkoutId === null
      ? undefined
      : previousByWorkout.get(session.forkedFromWorkoutId));
    if (session.workoutId !== null) previousByWorkout.set(session.workoutId, current);
    const names = new Set(session.exercises.map(({ name }) => name));
    return { ...session, ...compareWorkout(names, current, previous) };
  }).reverse();
}

export const trendMarkers = {
  better: { glyph: '\u2934', color: '#A6E6B9', label: 'Better' },
  worse: { glyph: '\u2935', color: '#FF9B95', label: 'Worse' },
  same: { glyph: '\u2192', color: '#F4D679', label: 'Same' },
} satisfies Record<SessionTrend, { glyph: string; color: string; label: string }>;

export function ratingColor(rating: number | null) {
  if (rating === null) return undefined;
  const rounded = Math.round(rating);
  return rounded <= 5 ? trendMarkers.worse.color : rounded <= 7 ? trendMarkers.same.color : trendMarkers.better.color;
}
