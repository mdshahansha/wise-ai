import type { ForecastDto, InsightDto, InsightsDto, TrendReportDto } from '@flatmate/shared';
import { formatRupees } from '@flatmate/financial-engine';
import { shiftMonth } from '../modules/reports';

const WINDOW = 6;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const sd = (xs: number[]) => { const m = mean(xs); return xs.length > 1 ? Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1)) : 0; };
const pct = (a: number, b: number) => Math.round(((a - b) * 100) / b);

/**
 * Deterministic analysis. Numbers come from statistics on confirmed expenses; no model is involved.
 * `trend` must cover WINDOW complete months before `month` plus `month` itself.
 */
export function analyse(month: string, trend: TrendReportDto, partialMonth: boolean): InsightsDto {
  const history = trend.months.filter((m) => m.month < month).slice(-WINDOW);
  const current = trend.months.find((m) => m.month === month);
  const window = { from: history[0]?.month ?? month, to: history.at(-1)?.month ?? month };
  const insights: InsightDto[] = [];
  const so = partialMonth ? ' so far' : '';

  for (const c of trend.categories) {
    const series = history.map((m) => m.byCategory[c.id] ?? 0);
    const nonZero = series.filter((v) => v > 0);
    const now = current?.byCategory[c.id] ?? 0;
    if (nonZero.length === 0) {
      if (now > 0) insights.push({ kind: 'NEW', categoryId: c.id, current: now, average: null, message: `${c.name} is new this month: ${formatRupees(now)}${so}.` });
      continue;
    }
    if (nonZero.length < 3 || now === 0) continue;
    const avg = mean(nonZero);
    const dev = sd(nonZero);
    const change = pct(now, avg);
    const z = dev > 0 ? (now - avg) / dev : 0;
    // Flag only changes that are both statistically unusual and big enough to matter (₹500+).
    if (Math.abs(now - avg) >= 50_000 && (Math.abs(z) >= 2 || Math.abs(change) >= 40)) {
      if (now > avg) {
        insights.push({ kind: 'SPIKE', categoryId: c.id, current: now, average: Math.round(avg),
          message: `${c.name} is ${formatRupees(now)}${so}, ${change}% above its ${nonZero.length}-month average of ${formatRupees(Math.round(avg))}.` });
      } else if (now < avg && !partialMonth) {
        insights.push({ kind: 'DROP', categoryId: c.id, current: now, average: Math.round(avg),
          message: `${c.name} is ${formatRupees(now)}, ${Math.abs(change)}% below its ${nonZero.length}-month average of ${formatRupees(Math.round(avg))}.` });
      }
    }
  }
  const top = current ? Object.entries(current.byCategory).sort((a, b) => b[1] - a[1])[0] : undefined;
  if (top && current && current.total > 0) {
    const name = trend.categories.find((c) => c.id === top[0])?.name ?? 'One category';
    insights.push({ kind: 'TOP', categoryId: top[0], current: top[1], average: null,
      message: `${name} is the biggest item${so}: ${formatRupees(top[1])} of ${formatRupees(current.total)} (${Math.round((top[1] * 100) / current.total)}%).` });
  }
  return { month, partialMonth, window, insights, forecast: forecast(shiftMonth(month, partialMonth ? 0 : 1), history, trend.categories) };
}

/**
 * Next-month estimate per recurring category: mean of the last 3 complete months, range ±1 standard
 * deviation over the window. Categories seen in fewer than 3 of the months are left out (one-offs).
 */
export function forecast(target: string, history: TrendReportDto['months'], categories: TrendReportDto['categories']): ForecastDto {
  const limitations = [
    `Based on ${history.length} complete month${history.length === 1 ? '' : 's'} of confirmed expenses.`,
    'Recurring categories only (seen in at least 3 months); one-off extras are not predicted.',
    'Does not know about rent changes, new members or new Rentomojo items until they are recorded.',
  ];
  const rows: ForecastDto['categories'] = [];
  for (const c of categories) {
    const series = history.map((m) => m.byCategory[c.id] ?? 0);
    const seen = series.filter((v) => v > 0).length;
    if (seen < 3) continue;
    const expected = Math.round(mean(series.slice(-3)));
    const spread = Math.round(sd(series));
    rows.push({ categoryId: c.id, name: c.name, monthsWithData: seen, expected, low: Math.max(0, expected - spread), high: expected + spread });
  }
  rows.sort((a, b) => b.expected - a.expected);
  const total = rows.reduce((a, r) => ({ low: a.low + r.low, expected: a.expected + r.expected, high: a.high + r.high }), { low: 0, expected: 0, high: 0 });
  if (history.length < 3) limitations.unshift('Not enough history yet: forecasts need at least 3 complete months.');
  return { month: target, window: { from: history[0]?.month ?? target, to: history.at(-1)?.month ?? target }, total, categories: rows, limitations };
}
