import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing } from '../theme/tokens';
import type { ExpenseSource } from '../types/api';
import { formatMonth } from '../utils/date';
import { formatRupees } from '../utils/money';
import { AppText } from './AppText';

export const SOURCES: ExpenseSource[] = ['RENT', 'SHARED', 'RENTOMOJO', 'EXTRA'];
const BAR_H = 140;

/** Stacked monthly bars by source. Tapping a bar selects that month. Each bar has a spoken summary. */
export function MonthBars({ months, selected, onSelect, labels }: {
  months: { month: string; total: number; bySource: Record<ExpenseSource, number> }[];
  selected: string; onSelect: (ym: string) => void; labels: Record<ExpenseSource, string>;
}) {
  const { colors } = useTheme();
  const tone: Record<ExpenseSource, string> = { RENT: colors.primary, SHARED: colors.accent, RENTOMOJO: colors.warning, EXTRA: colors.success };
  const max = Math.max(1, ...months.map((m) => m.total));
  return (
    <View>
      <View style={styles.bars}>
        {months.map((m) => (
          <Pressable key={m.month} testID={`bar-${m.month}`} style={styles.col} onPress={() => onSelect(m.month)}
            accessibilityRole="button" accessibilityState={{ selected: m.month === selected }}
            accessibilityLabel={`${formatMonth(m.month)}: ${formatRupees(m.total)}`}>
            <View style={[styles.stack, { height: BAR_H }]}>
              {SOURCES.filter((s) => m.bySource[s] > 0).map((s) => (
                <View key={s} style={{ height: (m.bySource[s] / max) * BAR_H, backgroundColor: tone[s] }} />
              ))}
            </View>
            <AppText variant="caption" tone={m.month === selected ? 'primary' : 'secondary'}>{formatMonth(m.month).slice(0, 3)}</AppText>
          </Pressable>
        ))}
      </View>
      <View style={styles.legend}>
        {SOURCES.map((s) => (
          <View key={s} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: tone[s] }]} />
            <AppText variant="caption" tone="secondary">{labels[s]}</AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  col: { flex: 1, alignItems: 'center', gap: spacing.xs, minHeight: 48 },
  stack: { width: '70%', justifyContent: 'flex-end', borderRadius: radius.sm, overflow: 'hidden' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  swatch: { width: 10, height: 10, borderRadius: 3 },
});
