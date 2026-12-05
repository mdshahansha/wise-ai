import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, touchTarget } from '../theme/tokens';
import { AppText } from './AppText';

/** Single-choice control (radiogroup). */
export function Segmented<T extends string>({ value, options, onChange, label, testID }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View testID={testID} accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} testID={testID ? `${testID}-${o.value}` : undefined} accessibilityRole="radio" accessibilityState={{ checked: on }}
            accessibilityLabel={o.label} onPress={() => onChange(o.value)} style={[styles.item, on && { backgroundColor: colors.primary }]}>
            <AppText variant="label" style={{ color: on ? colors.onPrimary : colors.text }}>{o.label}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', borderWidth: 1, borderRadius: radius.md, padding: spacing.xs, gap: spacing.xs },
  item: { flex: 1, minHeight: touchTarget - 8, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
});
