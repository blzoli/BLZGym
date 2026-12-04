import { SymbolView } from 'expo-symbols';
import type { ComponentProps, PropsWithChildren, ReactElement, ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, type ButtonProps, type StyleProp, type ViewStyle } from 'react-native';
import { Button as PaperButton, Surface, Text, TextInput, TouchableRipple } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { appColors as colors, listGap } from '@/constants/theme';

export function Screen({ title, headerAction, children }: PropsWithChildren<{ title: string | ReactElement; headerAction?: ReactNode }>) {
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {typeof title === 'string' ? <ScreenHeading title={title} action={headerAction} /> : title}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function ScreenHeading({ title, action }: { title: string; action?: ReactNode }) {
  if (!action) return <Label heading>{title}</Label>;

  return (
    <View style={styles.header}>
      <Label heading>{title}</Label>
      <View style={[styles.headerAction, __DEV__ && Platform.OS === 'android' && styles.previewAction]}>
        {action}
      </View>
    </View>
  );
}

export function Label({ heading, children }: PropsWithChildren<{ heading?: boolean }>) {
  return (
    <Text variant={heading ? 'headlineSmall' : 'bodyLarge'} accessibilityRole={heading ? 'header' : undefined} style={[{ color: colors.text }, heading && styles.heading]}>
      {children}
    </Text>
  );
}

export function ExerciseLabel({ name, heading }: { name: string; heading?: boolean }) {
  // Format display text only. Stored names link templates, sessions, and statistics.
  return <Label heading={heading}>{name.replace(/\p{L}/u, (letter) => letter.toUpperCase())}</Label>;
}

export function DropdownChevron({ expanded }: { expanded: boolean }) {
  return (
    <SymbolView
      name={{
        ios: expanded ? 'chevron.up' : 'chevron.down',
        android: expanded ? 'keyboard_arrow_up' : 'keyboard_arrow_down',
        web: expanded ? 'keyboard_arrow_up' : 'keyboard_arrow_down',
      }}
      tintColor="#FFFFFF"
      size={22}
      accessible={false}
      importantForAccessibility="no"
    />
  );
}

export function NavigationRow({ title, onPress, expanded }: { title: string; onPress: () => void; expanded?: boolean }) {
  return (
    <Panel flush>
      <TouchableRipple accessibilityRole="button" accessibilityLabel={title} accessibilityState={expanded === undefined ? undefined : { expanded }} onPress={onPress}>
        <View style={styles.navigationRow}>
          <View style={styles.navigationLabel}><Label>{title}</Label></View>
          <SymbolView
            name={{
              ios: expanded ? 'chevron.down' : 'chevron.right',
              android: expanded ? 'keyboard_arrow_down' : 'chevron_right',
              web: expanded ? 'keyboard_arrow_down' : 'chevron_right',
            }}
            tintColor={colors.textSecondary}
            size={24}
            accessible={false}
            importantForAccessibility="no"
          />
        </View>
      </TouchableRipple>
    </Panel>
  );
}

export function Field({ style, joined, ...props }: ComponentProps<typeof TextInput> & { joined?: boolean }) {
  return (
    <TextInput
      mode="outlined"
      dense
      outlineColor={joined ? 'transparent' : undefined}
      activeOutlineColor={joined ? 'transparent' : undefined}
      outlineStyle={joined ? styles.joinedField : styles.field}
      style={style}
      {...props}
    />
  );
}

export function Panel({ children, borderColor, inset, flush, style }: PropsWithChildren<{
  borderColor?: string;
  inset?: boolean;
  flush?: boolean;
  style?: StyleProp<ViewStyle>;
}>) {
  return (
    <Surface elevation={0} style={[
      styles.panel,
      flush && styles.flushPanel,
      { backgroundColor: inset ? colors.background : colors.backgroundElement, borderColor: borderColor ?? colors.backgroundSelected },
      style,
    ]}>
      {children}
    </Surface>
  );
}

export function Button({ title, mode = 'contained-tonal', ...props }: Pick<ButtonProps, 'title' | 'onPress' | 'disabled' | 'accessibilityLabel'> & {
  mode?: ComponentProps<typeof PaperButton>['mode'];
}) {
  return <PaperButton mode={mode} contentStyle={styles.button} {...props}>{title}</PaperButton>;
}

export function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  return <Button mode="text" title="Remove" accessibilityLabel={label} onPress={onPress} />;
}

const styles = StyleSheet.create({
  navigationRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: listGap },
  navigationLabel: { flex: 1 },
  screen: { flex: 1 },
  content: { gap: listGap, padding: 20, width: '100%', maxWidth: 640, alignSelf: 'center' },
  header: { paddingRight: 100 },
  headerAction: { position: 'absolute', top: -8, right: 0 },
  previewAction: { position: 'absolute', top: -8, right: 0 },
  heading: { fontWeight: '700' },
  field: { borderRadius: 14 },
  joinedField: { borderRadius: 0 },
  panel: { gap: listGap, padding: 20, borderRadius: 24, borderWidth: 1 },
  flushPanel: { padding: 0, overflow: 'hidden' },
  button: { minHeight: 46 },
});
