import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BodySilhouette, type GroupSlug } from 'react-native-body-parts-anatomy';
import { SegmentedButtons, Text } from 'react-native-paper';

import { appColors as colors, listGap } from '@/constants/theme';
import type { BodyDiagram, SorenessLevel } from '@/database';
import { isBodyGroup, sorenessLevels } from '@/muscle-soreness';

const suggestionColors = ['#559CD7', '#9DD9FF', '#DBF0FF'];
const suggestionLabels = ['Selected day', '1 day earlier', '2 days earlier'];

export function SorenessSuggestionLegend() {
  return (
    <View style={styles.legend}>
      {suggestionLabels.map((label, age) => (
        <Text key={label}><Text style={{ color: suggestionColors[age] }}>● </Text>{label}</Text>
      ))}
    </View>
  );
}

export default function SorenessDiagram({ gender, suggested, selected, onPress }: {
  gender: BodyDiagram;
  suggested: ReadonlyMap<GroupSlug, number>;
  selected?: ReadonlyMap<string, SorenessLevel>;
  onPress?: (slug: string) => void;
}) {
  const [view, setView] = useState<'front' | 'back'>('front');
  return (
    <>
      <SegmentedButtons
        value={view}
        onValueChange={setView}
        buttons={[{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }]}
      />
      <BodySilhouette
        testID="soreness-diagram"
        gender={gender}
        view={view}
        selectByGroup
        hitTolerance={8}
        selectedSlugs={selected ? [...selected.keys()] : []}
        unselectedFragmentColor={colors.backgroundSelected}
        outlineColor={colors.textSecondary}
        colorForSlug={(slug) => {
          const level = selected?.get(slug);
          if (level) return sorenessLevels[level].color;
          const age = isBodyGroup(slug) ? suggested.get(slug) : undefined;
          return age === undefined ? undefined : suggestionColors[age];
        }}
        onFragmentPress={onPress}
        style={styles.diagram}
      />
    </>
  );
}

const styles = StyleSheet.create({
  diagram: { alignSelf: 'center', width: 215, maxWidth: '100%' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: listGap },
});
