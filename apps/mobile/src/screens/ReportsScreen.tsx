import React, { useState } from 'react';
import { Share } from 'react-native';
import { AppText } from '../components/AppText';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { MonthBars, SOURCES } from '../components/MonthBars';
import { MonthSelector } from '../components/MonthSelector';
import { Row } from '../components/Row';
import { Screen } from '../components/Screen';
import { SyncBanner } from '../components/SyncBanner';
import { ErrorState, Loading } from '../components/States';
import { errorKey, useApi, useClient } from '../hooks/useApi';
import { useTranslation } from '../localization';
import type { TrendReportDto } from '../types/api';
import { currentYearMonth, formatMonth, shiftMonth } from '../utils/date';
import { formatRupees } from '../utils/money';

const WINDOW = 6;
const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part * 100) / whole));

/** Six-month trend by source and category, with a CSV export shared through the system share sheet. */
export function ReportsScreen() {
  const { t } = useTranslation();
  const api = useClient();
  const thisMonth = currentYearMonth();
  const [end, setEnd] = useState(thisMonth);
  const [selected, setSelected] = useState(thisMonth);
  const from = shiftMonth(end, -(WINDOW - 1));
  const trend = useApi<TrendReportDto>(`/reports/trend?from=${from}&to=${end}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const labels = { RENT: t('expenses.rent'), SHARED: t('expenses.bills'), RENTOMOJO: t('rm.title'), EXTRA: t('expenses.extra') };
  const d = trend.data;
  const month = d?.months.find((m) => m.month === selected) ?? d?.months[d.months.length - 1];
  const rangeTotal = d ? d.months.reduce((a, m) => a + m.total, 0) : 0;
  const catName = (id: string) => d?.categories.find((c) => c.id === id)?.name ?? id;

  const exportCsv = async () => {
    setBusy(true); setError(null);
    try {
      const csv = await api.getText(`/reports/export.csv?from=${from}&to=${end}`);
      await Share.share({ title: `FlatMate ${from} to ${end}.csv`, message: csv });
    } catch (e) {
      setError(errorKey(e));
    } finally { setBusy(false); }
  };

  return (
    <Screen testID="screen-reports">
      <SyncBanner />
      <MonthSelector value={end} onChange={(ym) => { setEnd(ym); setSelected(ym); }} max={thisMonth} />
      <AppText tone="secondary">{t('reports.range', { from: formatMonth(from), to: formatMonth(end) })}</AppText>
      {trend.error && !d ? <ErrorState message={trend.error} onRetry={trend.reload} /> : !d || !month ? <Loading /> : (
        <>
          <Card>
            <AppText variant="heading">{t('reports.trend')}</AppText>
            <MonthBars months={d.months} selected={month.month} onSelect={setSelected} labels={labels} />
            <Row title={t('reports.rangeTotal')} value={formatRupees(rangeTotal)} note={t('reports.average', { amount: formatRupees(Math.round(rangeTotal / d.months.length)) })} divider={false} />
          </Card>

          <Card>
            <AppText variant="heading">{formatMonth(month.month)}</AppText>
            {SOURCES.map((s) => <Row key={s} title={labels[s]} value={formatRupees(month.bySource[s])} note={`${pct(month.bySource[s], month.total)}%`} />)}
            <Row testID="reports-month-total" title={t('rm.total')} value={formatRupees(month.total)} divider={false} />
          </Card>

          <Card>
            <AppText variant="heading">{t('home.byCategory')}</AppText>
            {Object.entries(month.byCategory).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([id, v], i, arr) => (
              <Row key={id} title={catName(id)} value={formatRupees(v)} note={`${pct(v, month.total)}%`} divider={i < arr.length - 1} />
            ))}
            {month.total === 0 ? <AppText tone="secondary">{t('home.nothingYet')}</AppText> : null}
          </Card>
        </>
      )}
      {error ? <Banner text={t(error, { defaultValue: error })} /> : null}
      <Button testID="btn-export-csv" kind="secondary" title={t('reports.export')} loading={busy} onPress={() => { exportCsv().catch(() => undefined); }} />
    </Screen>
  );
}
