import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, touchTarget } from '../theme/tokens';
import { AppText } from './AppText';

/** Wrapping chips. Single or multiple choice. */
export function Chips({ options, selected, onToggle, multi, label, testID }: {
  options: { value: string; label: string }[]; selected: string[]; onToggle: (v: string) => void; multi?: boolean; label: string; testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole={multi ? undefined : 'radiogroup'} accessibilityLabel={label} style={styles.wrap}>
      {options.map((o) => {
        const on = selected.includes(o.value);
        return (
          <Pressable key={o.value} testID={testID ? `${testID}-${o.value}` : undefined}
            accessibilityRole={multi ? 'checkbox' : 'radio'} accessibilityState={{ checked: on }} accessibilityLabel={o.label}
            onPress={() => onToggle(o.value)}
            style={[styles.chip, { borderColor: on ? colors.primary : colors.divider, backgroundColor: on ? colors.primary : colors.surface }]}>
            <AppText variant="label" style={{ color: on ? colors.onPrimary : colors.text }}>{o.label}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { minHeight: touchTarget - 8, paddingHorizontal: spacing.md, borderRadius: radius.full, borderWidth: 1, justifyContent: 'center' },
});
