import { formatRupees } from '@flatmate/financial-engine';
import type { MonthlyReportDto, TrendReportDto } from '@flatmate/shared';
import { Download, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { MonthBars, SOURCE_META, SOURCES, shade } from '../../components/MonthBars';
import { MonthlySelector } from '../../components/MonthlySelector';
import { ErrorState, LoadingSkeleton } from '../../components/States';
import { useApi } from '../../hooks/useApi';
import { useMembers } from '../../hooks/useReference';
import { useAuth } from '../../store/authStore';
import { currentYearMonth, formatMonth, shiftMonth } from '../../utils/month';

const RANGES = [3, 6, 12] as const;
const pct = (part: number, whole: number) => (whole === 0 ? '—' : `${Math.round((part * 100) / whole)}%`);

export default function ReportsPage() {
  const flat = useAuth((s) => s.me?.flat.name ?? 'FlatMate');
  const thisMonth = currentYearMonth();
  const [to, setTo] = useState(thisMonth);
  const [span, setSpan] = useState<(typeof RANGES)[number]>(6);
  const from = shiftMonth(to, -(span - 1));
  const [month, setMonth] = useState(thisMonth);
  const [categoryId, setCategoryId] = useState<string>('');

  const trend = useApi<TrendReportDto>(`/reports/trend?from=${from}&to=${to}`);
  const report = useApi<MonthlyReportDto>(`/reports/monthly?month=${month}`);
  const members = useMembers();
  const nameOf = (id: string) => members.data?.find((m) => m.id === id)?.displayName ?? 'Former member';

  const t = trend.data;
  const rangeTotal = t?.months.reduce((a, m) => a + m.total, 0) ?? 0;
  const avg = t ? Math.round(rangeTotal / t.months.length) : 0;
  const cat = t?.categories.find((c) => c.id === categoryId) ?? t?.categories[0];
  const catBars = useMemo(() => (t && cat ? t.months.map((m) => ({ month: m.month, segments: [{ key: cat.id, label: cat.name, value: m.byCategory[cat.id] ?? 0, color: 'var(--c-primary)' }] })) : []), [t, cat]);
  const catValues = catBars.map((b) => b.segments[0]!.value);
  const last = catValues.at(-1) ?? 0;
  const prev = catValues.at(-2) ?? 0;

  const r = report.data;
  const prevMonth = t?.months.find((m) => m.month === shiftMonth(month, -1));

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h2 className="page-title">Reports</h2>
          <p className="page-sub">Trends, monthly breakdowns and exports. Only confirmed expenses are counted.</p>
          <p className="print-only">{flat} · {formatMonth(from)} – {formatMonth(to)} · printed {new Date().toLocaleDateString('en-IN')}</p>
        </div>
        <div className="row no-print" style={{ flexWrap: 'wrap' }}>
          <a className="btn" href={`/api/v1/reports/export.csv?from=${from}&to=${to}`} download><Download size={15} />CSV</a>
          <button className="btn" onClick={() => window.print()}><Printer size={15} />Print / PDF</button>
        </div>
      </div>

      <section className="card">
        <div className="card-head" style={{ flexWrap: 'wrap', gap: 8 }}>
          <h3 className="card-title">Spending over time</h3>
          <div className="row no-print" style={{ flexWrap: 'wrap' }}>
            <div className="segmented" role="radiogroup" aria-label="Range">
              {RANGES.map((n) => (
                <button key={n} role="radio" aria-checked={span === n} onClick={() => setSpan(n)} style={{ width: 'auto', padding: '0 10px', fontSize: 13 }}>{n} mo</button>
              ))}
            </div>
            <MonthlySelector value={to} onChange={setTo} max={thisMonth} />
          </div>
        </div>
        <div className="card-pad">
          {!t ? (trend.error ? <ErrorState description={trend.error} onRetry={trend.reload} /> : <LoadingSkeleton rows={3} height={40} />) : (
            <>
              <div className="row" style={{ gap: 24, flexWrap: 'wrap', marginBottom: 12 }}>
                <div><div className="muted" style={{ fontSize: 12 }}>Total, {span} months</div><div className="num" style={{ fontSize: 20, fontWeight: 600 }}>{formatRupees(rangeTotal)}</div></div>
                <div><div className="muted" style={{ fontSize: 12 }}>Monthly average</div><div className="num" style={{ fontSize: 20, fontWeight: 600 }}>{formatRupees(avg)}</div></div>
              </div>
              <MonthBars highlight={month} onSelect={setMonth}
                data={t.months.map((m) => ({ month: m.month, segments: SOURCES.map((s) => ({ key: s, label: SOURCE_META[s].label, value: m.bySource[s], color: SOURCE_META[s].color })) }))} />
              <div className="legend-inline">
                {SOURCES.map((s) => <span key={s}><i className="legend-swatch" style={{ background: SOURCE_META[s].color }} />{SOURCE_META[s].label}</span>)}
              </div>
            </>
          )}
        </div>
      </section>

      {t && t.categories.length > 0 && cat && (
        <section className="card">
          <div className="card-head" style={{ flexWrap: 'wrap', gap: 8 }}>
            <h3 className="card-title">Category trend</h3>
            <select className="input no-print" style={{ width: 'auto' }} aria-label="Category" value={cat.id} onChange={(e) => setCategoryId(e.target.value)}>
              {t.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="card-pad">
            <p className="muted" style={{ marginTop: 0 }}>
              {cat.name} in {formatMonth(to)}: <strong className="num">{formatRupees(last)}</strong>
              {prev > 0 && <> · {last >= prev ? 'up' : 'down'} {pct(Math.abs(last - prev), prev)} from last month</>}
            </p>
            <MonthBars data={catBars} highlight={to} height={140} />
          </div>
        </section>
      )}

      <section className="card">
        <div className="card-head" style={{ flexWrap: 'wrap', gap: 8 }}>
          <h3 className="card-title">{formatMonth(month)}</h3>
          <div className="no-print"><MonthlySelector value={month} onChange={setMonth} max={thisMonth} /></div>
        </div>
        {!r ? <div className="card-pad">{report.error ? <ErrorState description={report.error} onRetry={report.reload} /> : <LoadingSkeleton rows={4} />}</div>
          : r.expenseCount === 0 ? <p className="card-pad muted" style={{ paddingTop: 12, paddingBottom: 16 }}>No confirmed expenses in {formatMonth(month)}.</p>
          : (
            <>
              <p className="card-pad muted" style={{ paddingTop: 12, marginBottom: 0 }}>
                {r.expenseCount} expenses · {formatRupees(r.total)}
                {prevMonth && prevMonth.total > 0 && <> · {r.total >= prevMonth.total ? 'up' : 'down'} {pct(Math.abs(r.total - prevMonth.total), prevMonth.total)} on {formatMonth(prevMonth.month)}</>}
              </p>
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Category</th><th className="num">Amount</th><th className="num">Share</th></tr></thead>
                  <tbody>
                    {r.byCategory.map((c, i) => (
                      <tr key={c.categoryId}>
                        <td><span className="row" style={{ gap: 8 }}><i className="legend-swatch" style={{ background: shade(i) }} />{c.name}</span></td>
                        <td className="num">{formatRupees(c.total)}</td>
                        <td className="num">{pct(c.total, r.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><td>Total</td><td className="num">{formatRupees(r.total)}</td><td className="num">100%</td></tr></tfoot>
                </table>
              </div>
              <div className="table-wrap" style={{ marginTop: 8 }}>
                <table className="data-table">
                  <thead><tr><th>Member</th><th className="num">Rent</th><th className="num">Total share</th><th className="num">Covered</th><th className="num">Still due</th></tr></thead>
                  <tbody>
                    {r.members.map((m) => (
                      <tr key={m.memberId}>
                        <td>{nameOf(m.memberId)}</td>
                        <td className="num">{formatRupees(m.rent)}</td>
                        <td className="num">{formatRupees(m.share)}</td>
                        <td className="num">{formatRupees(m.paid)}</td>
                        <td className="num">{formatRupees(m.share - m.paid)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><td>Flat</td><td className="num">{formatRupees(r.bySource.RENT)}</td><td className="num">{formatRupees(r.total)}</td><td className="num">{formatRupees(r.collected)}</td><td className="num">{formatRupees(r.outstanding)}</td></tr></tfoot>
                </table>
              </div>
              <p className="card-pad muted" style={{ fontSize: 12, paddingTop: 12, paddingBottom: 16 }}>
                “Covered” counts what each member paid for the flat plus payments applied oldest share first.
              </p>
            </>
          )}
      </section>
    </div>
  );
}
