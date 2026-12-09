import React, { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { spacing, touchTarget } from '../theme/tokens';
import { AppText } from './AppText';

/** List row: title and subtitle at the start, value and note at the end. */
export function Row({ title, subtitle, value, note, testID, divider = true, end }: {
  title: string; subtitle?: string; value?: string; note?: ReactNode; testID?: string; divider?: boolean; end?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View testID={testID} accessible accessibilityLabel={[title, subtitle, value].filter(Boolean).join(', ')}
      style={[styles.row, divider && { borderBottomColor: colors.divider, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <View style={styles.main}>
        <AppText variant="heading" numberOfLines={1}>{title}</AppText>
        {subtitle ? <AppText variant="caption" tone="secondary" numberOfLines={2}>{subtitle}</AppText> : null}
      </View>
      <View style={styles.end}>
        {value ? <AppText variant="heading" amount>{value}</AppText> : null}
        {typeof note === 'string' ? <AppText variant="caption" tone="secondary">{note}</AppText> : note}
        {end}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touchTarget + 8, paddingVertical: spacing.sm },
  main: { flex: 1, gap: 2 },
  end: { alignItems: 'flex-end', gap: 2 },
});
