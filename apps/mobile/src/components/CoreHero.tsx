import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from '../localization';
import { useTheme } from '../theme/ThemeProvider';
import { radius, spacing, touchTarget } from '../theme/tokens';
import type { BalancesDto } from '../types/api';
import { formatRupees } from '../utils/money';
import { AppText } from './AppText';
import { BottomSheet } from './BottomSheet';
import { LedgerCore } from './LedgerCore';

/**
 * Home centrepiece for the Doomsday look: the Ledger Core with live balances, a row of member
 * chips (the accessible way to pick a member) and a bottom sheet with the picked member's balance.
 */
export function CoreHero({ balances, nameOf, meId }: { balances: BalancesDto; nameOf: (id: string) => string; meId: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [selected, setSelected] = useState<string | null>(null);
  // Fit the core on the narrowest phones (screen padding + panel padding on each side).
  const coreSize = Math.min(300, useWindowDimensions().width - 72);
  const members = useMemo(() => balances.members.map((b) => ({ id: b.memberId, name: nameOf(b.memberId), net: b.net })), [balances, nameOf]);
  const pick = members.find((m) => m.id === selected);
  const you = t('common.you');
  const first = (id: string) => (id === meId ? you.charAt(0).toUpperCase() + you.slice(1) : nameOf(id).split(' ')[0]!);

  return (
    <View testID="home-core" style={[styles.panel, { backgroundColor: colors.bgSecondary, borderColor: colors.divider }]}>
      <AppText variant="label" tone="secondary" style={styles.micro}>
        {t('core.balances')}
      </AppText>
      <View style={styles.center}>
        <LedgerCore members={members} selected={selected} onSelect={setSelected} size={coreSize} assemble />
      </View>
      <View style={styles.chips}>
        {members.map((m) => (
          <Pressable key={m.id} accessibilityRole="button" accessibilityState={{ selected: selected === m.id }}
            accessibilityLabel={`${first(m.id)}, ${m.net === 0 ? t('core.even') : formatRupees(m.net)}`}
            onPress={() => setSelected(selected === m.id ? null : m.id)}
            style={[styles.chip, { borderColor: selected === m.id ? colors.highlight : colors.divider }]}>
            <View style={[styles.dot, { backgroundColor: m.net > 0 ? colors.primary : m.net < 0 ? colors.warning : colors.textMuted }]} />
            <AppText variant="caption" numberOfLines={1}>{first(m.id)}</AppText>
          </Pressable>
        ))}
      </View>
      <BottomSheet open={!!pick} onClose={() => setSelected(null)} testID="core-sheet">
        {pick && (
          <>
            <AppText variant="title">{nameOf(pick.id)}</AppText>
            <AppText amount tone={pick.net > 0 ? 'success' : pick.net < 0 ? 'error' : 'secondary'} variant="heading">
              {pick.net > 0 ? t('core.isOwed', { amount: formatRupees(pick.net) }) : pick.net < 0 ? t('core.owes', { amount: formatRupees(-pick.net) }) : t('core.even')}
            </AppText>
          </>
        )}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderRadius: radius.md, borderWidth: 1, padding: spacing.lg, gap: spacing.sm, overflow: 'hidden' },
  micro: { textTransform: 'uppercase', letterSpacing: 1.4, fontSize: 11 },
  center: { alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: touchTarget - 8, paddingHorizontal: spacing.md, borderWidth: 1, borderRadius: radius.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
