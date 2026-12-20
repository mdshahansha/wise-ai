import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../components/AppText';
import { SyncBanner } from '../components/SyncBanner';
import { MonthSelector } from '../components/MonthSelector';
import { Row } from '../components/Row';
import { Segmented } from '../components/Segmented';
import { Empty, ErrorState, Loading } from '../components/States';
import { useApi } from '../hooks/useApi';
import { useCategories, useMembers } from '../hooks/useReference';
import { useTranslation } from '../localization';
import { useAppSelector } from '../store';
import { useTheme } from '../theme/ThemeProvider';
import { spacing, layout } from '../theme/tokens';
import type { ExpenseDto, ExpenseSource } from '../types/api';
import { currentYearMonth } from '../utils/date';
import { formatRupees } from '../utils/money';

type Filter = 'ALL' | ExpenseSource;

export function ExpensesScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const meId = useAppSelector((s) => s.auth.me!.member.id);
  const thisMonth = currentYearMonth();
  const [month, setMonth] = useState(thisMonth);
  const [filter, setFilter] = useState<Filter>('ALL');
  const list = useApi<ExpenseDto[]>(`/expenses?month=${month}${filter === 'ALL' ? '' : `&source=${filter}`}`);
  const members = useMembers();
  const categories = useCategories();
  const catName = (id: string) => categories.data?.find((c) => c.id === id)?.name ?? '';
  const { reload } = list;
  // Refresh when coming back from Add, so a new expense shows up.
  useFocusEffect(useCallback(() => { reload().catch(() => undefined); }, [reload]));

  const rows = (list.data ?? []).filter((e) => e.status !== 'VOID');
  return (
    <SafeAreaView testID="screen-expenses" edges={['top']} style={[styles.root, { backgroundColor: colors.bg }]}>
      <View style={styles.head}>
        <AppText variant="title">{t('tabs.expenses')}</AppText>
        <SyncBanner />
        <MonthSelector value={month} onChange={setMonth} max={thisMonth} />
        <Segmented<Filter> testID="expense-filter" label={t('expenses.filter')} value={filter} onChange={setFilter}
          options={[{ value: 'ALL', label: t('expenses.all') }, { value: 'RENT', label: t('expenses.rent') }, { value: 'SHARED', label: t('expenses.bills') }, { value: 'EXTRA', label: t('expenses.extra') }]} />
      </View>
      {list.error && !list.data ? <ErrorState message={list.error} onRetry={list.reload} />
        : !list.data ? <Loading />
        : (
          <FlatList
            testID="expense-list" data={rows} keyExtractor={(e) => e.id} contentContainerStyle={styles.list}
            refreshControl={<RefreshControl refreshing={list.loading} onRefresh={list.reload} tintColor={colors.primary} />}
            ListEmptyComponent={<Empty text={t('expenses.empty')} />}
            renderItem={({ item: e }) => {
              const share = e.shares.find((s) => s.memberId === meId);
              const payers = e.payers.map((p) => members.nameOf(p.memberId).split(' ')[0]).join(', ');
              const shareNote = !share ? t('expenses.notIncluded')
                : share.paid >= share.amount ? t('expenses.settled')
                : t('expenses.yourShare', { amount: formatRupees(share.amount - share.paid) });
              return (
                <Row testID={`expense-${e.id}`} title={e.title}
                  subtitle={`${catName(e.categoryId)} · ${e.expenseDate} · ${payers ? t('expenses.paidBy', { names: payers }) : t('expenses.notPaid')}${e.status === 'DRAFT' ? ` · ${t('expenses.draft')}` : ''}`}
                  value={formatRupees(e.total)} note={shareNote} />
              );
            }}
          />
        )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  head: { padding: spacing.lg, gap: spacing.md },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, width: '100%', maxWidth: layout.maxContentWidth, alignSelf: 'center' },
});
