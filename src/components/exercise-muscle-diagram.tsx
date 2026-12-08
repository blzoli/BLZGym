import { StyleSheet, View } from 'react-native';
import { BodySilhouette } from 'react-native-body-parts-anatomy';
import { Text } from 'react-native-paper';

import { Label, Panel } from '@/components/workout-ui';
import { appColors, listGap, workoutAccent } from '@/constants/theme';
import type { SavedExercise } from '@/database';
import { useBodyDiagram } from '@/hooks/use-body-diagram';
import { anatomyGroupsForTag } from '@/muscle-soreness';

const secondaryColor = '#88C8F8';
const views = ['front', 'back'] as const;

export default function ExerciseMuscleDiagram({ exercise }: { exercise: SavedExercise }) {
  const { diagram } = useBodyDiagram();
  const primary = new Set<string>(anatomyGroupsForTag(exercise.target ?? ''));
  const secondary = new Set<string>((exercise.secondaryMuscles ?? []).flatMap(anatomyGroupsForTag));
  // Use broad custom tags when there are no diagram regions for the specific tags.
  const groups = primary.size || secondary.size
    ? [...new Set([...primary, ...secondary])]
    : [...new Set((exercise.muscleGroups ?? []).flatMap(anatomyGroupsForTag))];

  return (
    <Panel inset>
      <Label>Muscle use</Label>
      <View style={styles.diagrams}>
        {views.map((view) => (
          <View key={view} style={styles.side}>
            <BodySilhouette
              gender={diagram}
              view={view}
              selectByGroup
              zoomable={false}
              selectedSlugs={groups}
              selectedFragmentColor={workoutAccent}
              unselectedFragmentColor={appColors.backgroundSelected}
              outlineColor={appColors.textSecondary}
              colorForSlug={(slug) => secondary.has(slug) && !primary.has(slug) ? secondaryColor : undefined}
            />
            <Text variant="labelMedium">{view === 'front' ? 'Front' : 'Back'}</Text>
          </View>
        ))}
      </View>
      {groups.length === 0 ? <Label>No matching muscle regions.</Label> : (
        <View style={styles.legend}>
          {(primary.size > 0 || secondary.size === 0) && (
            <Text><Text style={{ color: workoutAccent }}>● </Text>{primary.size > 0 ? 'Target muscle' : 'Tagged muscle groups'}</Text>
          )}
          {[...secondary].some((slug) => !primary.has(slug)) && (
            <Text><Text style={{ color: secondaryColor }}>● </Text>Also works</Text>
          )}
        </View>
      )}
    </Panel>
  );
}

const styles = StyleSheet.create({
  diagrams: { flexDirection: 'row', justifyContent: 'center', gap: listGap },
  side: { flex: 1, minWidth: 0, maxWidth: 120, alignItems: 'center', gap: 4 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: listGap },
});
