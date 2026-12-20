import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../components/AppText';
import { SyncBanner } from '../components/SyncBanner';
import { Card } from '../components/Card';
import { MonthSelector } from '../components/MonthSelector';
import { Row } from '../components/Row';
import { ErrorState, Loading } from '../components/States';
import { useApi } from '../hooks/useApi';
import { useMembers } from '../hooks/useReference';
import { useTranslation } from '../localization';
import { useAppSelector } from '../store';
import { useTheme } from '../theme/ThemeProvider';
import { layout, radius, spacing } from '../theme/tokens';
import type { BalancesDto, MonthlyReportDto } from '../types/api';
import { CoreHero } from '../components/CoreHero';
import { NotificationsButton } from '../components/NotificationsButton';
import { WaitingPayments } from '../components/WaitingPayments';
import { ChampionArena } from '../components/ChampionArena';
import { Reveal } from '../components/Reveal';
import { currentYearMonth, formatMonth } from '../utils/date';
import { formatRupees } from '../utils/money';

const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part * 100) / whole));

export function HomeScreen() {
  const { t } = useTranslation();
  const { colors, skin } = useTheme();
  const me = useAppSelector((s) => s.auth.me)!;
  const thisMonth = currentYearMonth();
  const [month, setMonth] = useState(thisMonth);
  const report = useApi<MonthlyReportDto>(`/reports/monthly?month=${month}`);
  const members = useMembers();
  const balances = useApi<BalancesDto>(`/balances?month=${month}`);
  const r = report.data;
  const mine = r?.members.find((m) => m.memberId === me.member.id) ?? { share: 0, paid: 0, rent: 0 };

  return (
    <SafeAreaView testID="screen-home" edges={['top']} style={[styles.root, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={report.loading && !!r} onRefresh={() => { report.reload(); members.reload(); balances.reload(); }} tintColor={colors.primary} />}>
        <View style={styles.top}>
          <AppText variant="title" style={styles.greeting}>{t('home.greeting', { name: me.member.displayName.split(' ')[0] })}</AppText>
          <NotificationsButton />
        </View>
        <MonthSelector value={month} onChange={setMonth} max={thisMonth} />
        <SyncBanner />
        <WaitingPayments waiting={balances.data?.waiting ?? []} meId={me.member.id} nameOf={members.nameOf} onChanged={() => { balances.reload(); report.reload(); }} />

        {report.error && !r ? <ErrorState message={report.error} onRetry={report.reload} /> : !r ? <Loading /> : (
          <>
            <Reveal index={0}>
              {skin === 'doomsday' ? (
                <View testID="home-hero" style={[styles.hero, styles.heroDoom, { backgroundColor: colors.bgSecondary, borderColor: colors.divider }]}>
                  <AppText variant="label" tone="secondary" style={styles.micro}>{t('home.household', { month: formatMonth(month) })}</AppText>
                  <AppText variant="display" amount>{formatRupees(r.total)}</AppText>
                  <AppText variant="caption" tone="secondary">{t('home.expenseCount', { count: r.expenseCount })} · {t('home.collected', { pct: pct(r.collected, r.total) })}</AppText>
                </View>
              ) : (
                <View testID="home-hero" style={[styles.hero, { backgroundColor: colors.primary }]}>
                  <AppText variant="label" tone="onPrimary">{t('home.household', { month: formatMonth(month) })}</AppText>
                  <AppText variant="display" tone="onPrimary" amount>{formatRupees(r.total)}</AppText>
                  <AppText variant="caption" tone="onPrimary">{t('home.expenseCount', { count: r.expenseCount })} · {t('home.collected', { pct: pct(r.collected, r.total) })}</AppText>
                </View>
              )}
            </Reveal>

            {skin === 'doomsday' && balances.data && (
              <Reveal index={1}><CoreHero balances={balances.data} nameOf={members.nameOf} meId={me.member.id} /></Reveal>
            )}
            {skin === 'doomsday' && balances.data && (
              <Reveal index={2}>
                <ChampionArena live={balances.data.members.map((b) => ({ id: b.memberId, name: members.nameOf(b.memberId).split(' ')[0]!, owes: b.net < 0 ? -b.net : 0 }))} />
              </Reveal>
            )}

            <Card>
              <AppText variant="heading">{t('home.mine')}</AppText>
              <Row title={t('home.myShare')} value={formatRupees(mine.share)} />
              <Row title={t('home.myRent')} value={formatRupees(mine.rent)} />
              <Row title={t('home.paid')} value={formatRupees(mine.paid)} />
              <Row testID="home-outstanding" title={t('home.outstanding')} value={formatRupees(mine.share - mine.paid)} divider={false} />
            </Card>

            <Card>
              <AppText variant="heading">{t('home.byCategory')}</AppText>
              {r.byCategory.length === 0 ? <AppText tone="secondary">{t('home.nothingYet')}</AppText>
                : r.byCategory.map((c, i) => (
                  <Row key={c.categoryId} title={c.name} note={`${pct(c.total, r.total)}%`} value={formatRupees(c.total)} divider={i < r.byCategory.length - 1} />
                ))}
            </Card>

            <Card>
              <AppText variant="heading">{t('home.members')}</AppText>
              {[...r.members].sort((a, b) => (b.share - b.paid) - (a.share - a.paid)).map((m, i, arr) => (
                <Row key={m.memberId} title={members.nameOf(m.memberId) + (m.memberId === me.member.id ? ` (${t('common.you')})` : '')}
                  subtitle={t('home.covered', { pct: m.share === 0 ? 100 : pct(m.paid, m.share) })}
                  value={formatRupees(m.share - m.paid)} note={t('home.dueOf', { amount: formatRupees(m.share) })} divider={i < arr.length - 1} />
              ))}
            </Card>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  greeting: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.lg, width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center' },
  hero: { borderRadius: radius.lg, padding: spacing.xl, gap: spacing.xs },
  heroDoom: { borderWidth: 1, borderRadius: radius.md, borderTopColor: '#E0A93F55' },
  micro: { textTransform: 'uppercase', letterSpacing: 1.4, fontSize: 11 },
});
