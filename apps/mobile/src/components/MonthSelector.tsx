import React from 'react';
import { I18nManager, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from '../localization';
import { useTheme } from '../theme/ThemeProvider';
import { spacing, touchTarget } from '../theme/tokens';
import { formatMonth, shiftMonth } from '../utils/date';
import { AppText } from './AppText';

/** Previous / next month. Arrows flip in RTL so "previous" always points backwards in reading order. */
export function MonthSelector({ value, onChange, max }: { value: string; onChange: (ym: string) => void; max: string }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [back, fwd] = I18nManager.isRTL ? ['›', '‹'] : ['‹', '›'];
  const atMax = value >= max;
  return (
    <View style={styles.row}>
      <Pressable testID="month-prev" accessibilityRole="button" accessibilityLabel={t('common.prevMonth')} onPress={() => onChange(shiftMonth(value, -1))} style={styles.btn}>
        <AppText variant="title" style={{ color: colors.primary }}>{back}</AppText>
      </Pressable>
      <AppText testID="month-label" variant="heading">{formatMonth(value)}</AppText>
      <Pressable testID="month-next" accessibilityRole="button" accessibilityLabel={t('common.nextMonth')} accessibilityState={{ disabled: atMax }}
        disabled={atMax} onPress={() => onChange(shiftMonth(value, 1))} style={[styles.btn, atMax && styles.off]}>
        <AppText variant="title" style={{ color: colors.primary }}>{fwd}</AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  btn: { minWidth: touchTarget, minHeight: touchTarget, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.3 },
});
