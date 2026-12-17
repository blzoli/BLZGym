import { SymbolView } from 'expo-symbols';
import type { ComponentProps, PropsWithChildren, ReactElement, ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Button as PaperButton, Surface, Text, TextInput, TouchableRipple } from 'react-native-paper';
import { SafeAreaView } from 'react-native-safe-area-context';

import { cardGap, appColors as colors, insetPanelPaddingHorizontal, insetPanelPaddingVertical, listGap, panelGap, panelPaddingHorizontal, panelPaddingVertical, screenPadding, workoutAccent } from '@/constants/theme';

export function Screen({ title, headerAction, contentPadding = screenPadding, contentGap = cardGap, children }: PropsWithChildren<{
  title: string | ReactElement;
  headerAction?: ReactNode;
  contentPadding?: number;
  contentGap?: number;
}>) {
  const headingInset = Math.max(0, panelPaddingHorizontal - contentPadding);
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { padding: contentPadding, gap: contentGap }]}>
        <View style={{ paddingHorizontal: headingInset }}>
          {typeof title === 'string' ? <ScreenHeading title={title} action={headerAction} /> : title}
        </View>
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

export function Label({ heading, variant, children }: PropsWithChildren<{
  heading?: boolean;
  variant?: ComponentProps<typeof Text>['variant'];
}>) {
  return (
    <Text variant={variant ?? (heading ? 'headlineSmall' : 'bodyLarge')} accessibilityRole={heading ? 'header' : undefined} style={[{ color: colors.text }, heading && styles.heading]}>
      {children}
    </Text>
  );
}

export function ExerciseLabel({ name, heading, variant }: {
  name: string;
  heading?: boolean;
  variant?: ComponentProps<typeof Text>['variant'];
}) {
  // Format display text only. Stored names link templates, sessions, and statistics.
  return <Label heading={heading} variant={variant}>{name.replace(/\p{L}/u, (letter) => letter.toUpperCase())}</Label>;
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

export function DoubleWeightField({ name, label, checked, disabled, onPress }: {
  name: string;
  label: string;
  checked: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableRipple
      accessibilityLabel={`${label} for ${name}`}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onPress}>
      <View style={styles.checkboxRow}>
        <View style={styles.checkbox}>{checked && <Text maxFontSizeMultiplier={1} style={styles.checkmark}>✓</Text>}</View>
        <View style={styles.checkboxLabel}><Label>{label}</Label></View>
      </View>
    </TouchableRipple>
  );
}

export function NavigationRow({ title, onPress, expanded, action }: { title: string; onPress: () => void; expanded?: boolean; action?: ReactNode }) {
  const arrow = (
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
  );
  return (
    <Panel flush style={action ? styles.navigationWithAction : undefined}>
      <TouchableRipple
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={expanded === undefined ? undefined : { expanded }}
        onPress={onPress}
        style={action ? styles.navigationPrimary : undefined}>
        <View style={styles.navigationRow}>
          <View style={styles.navigationLabel}><Label>{title}</Label></View>
          {!action && arrow}
        </View>
      </TouchableRipple>
      {action}
      {action && (
        <TouchableRipple
          accessibilityRole="button"
          accessibilityLabel={`Open ${title}`}
          onPress={onPress}
          style={styles.navigationArrow}>
          {arrow}
        </TouchableRipple>
      )}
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

export function Panel({ children, borderColor, inset, smallPadding, flush, style }: PropsWithChildren<{ 
  borderColor?: string;
  inset?: boolean;
  smallPadding?: boolean;
  flush?: boolean;
  style?: StyleProp<ViewStyle>;
}>) {
  return (
    <Surface elevation={0} style={[
      styles.panel,
      flush ? styles.flushPanel : smallPadding ? styles.smallPanel : inset ? styles.insetPanel : styles.standardPanel,
      { backgroundColor: inset ? colors.background : colors.backgroundElement, borderColor: borderColor ?? colors.backgroundSelected },
      style,
    ]}>
      {children}
    </Surface>
  );
}

export function Button({ title, style, mode = 'contained-tonal', ...props }: Pick<ComponentProps<typeof PaperButton>, 'onPress' | 'disabled' | 'accessibilityLabel' | 'style'> & {
  title: string;
  mode?: ComponentProps<typeof PaperButton>['mode'];
}) {
  return <PaperButton mode={mode} style={style} contentStyle={styles.button} {...props}>{title}</PaperButton>;
}

export function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  return <Button mode="text" title="Remove" accessibilityLabel={label} onPress={onPress} />;
}

const styles = StyleSheet.create({
  navigationRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: panelPaddingHorizontal, gap: panelGap },
  navigationLabel: { flex: 1 },
  navigationWithAction: { flexDirection: 'row', alignItems: 'center', gap: 0, paddingRight: panelPaddingHorizontal },
  navigationPrimary: { flex: 1 },
  navigationArrow: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  checkboxRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: listGap },
  checkbox: { width: 22, height: 22, borderWidth: 1, borderColor: workoutAccent, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  checkboxLabel: { flex: 1 },
  checkmark: { color: workoutAccent, fontWeight: '700', fontSize: 14, lineHeight: 18 },
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  header: { paddingRight: 100 },
  headerAction: { position: 'absolute', top: -8, right: 0 },
  previewAction: { position: 'absolute', top: -8, right: 0 },
  heading: { fontWeight: '700' },
  field: { borderRadius: 14 },
  joinedField: { borderRadius: 0 },
  panel: { gap: panelGap, borderRadius: 24, borderWidth: 1 },
  standardPanel: { paddingHorizontal: panelPaddingHorizontal, paddingVertical: panelPaddingVertical },
  smallPanel: { paddingHorizontal: panelPaddingHorizontal*0.8, paddingVertical: panelPaddingVertical*0.8 },
  insetPanel: { paddingHorizontal: insetPanelPaddingHorizontal, paddingVertical: insetPanelPaddingVertical },
  flushPanel: { overflow: 'hidden' },
  button: { minHeight: 46 },
});
