import { formatRupees } from '@flatmate/financial-engine';
import type { BalancesDto, ExpenseDto, MonthlyReportDto, TrendReportDto } from '@flatmate/shared';
import { BedDouble, CalendarDays, ChartNoAxesCombined, CircleAlert, Plus, Receipt, Users, Wallet } from 'lucide-react';
import { useState } from 'react';
import { CoreHero } from './CoreHero';
import { WaitingPayments } from '../../components/WaitingPayments';
import { ChampionArena } from '../../components/champions/ChampionArena';
import { useThemeStore } from '../../theme/themeStore';
import { Link } from 'react-router-dom';
import { ExpenseCategoryIcon } from '../../components/ExpenseCategoryIcon';
import { MemberAvatar } from '../../components/MemberAvatar';
import { MonthBars, SOURCE_META, SOURCES, shade } from '../../components/MonthBars';
import { MonthlySelector } from '../../components/MonthlySelector';
import { PaymentStatusBadge } from '../../components/PaymentStatusBadge';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import { SummaryCard } from '../../components/SummaryCard';
import { useApi } from '../../hooks/useApi';
import { useCategories, useMembers } from '../../hooks/useReference';
import { useRoomsByMember } from '../../hooks/useRoomsByMember';
import { useAuth } from '../../store/authStore';
import { todayIso } from '../../utils/date';
import { currentYearMonth, formatMonth, shiftMonth } from '../../utils/month';
import { shareStatus } from '../../utils/status';
import type { CategoryIcon } from '@flatmate/shared';

const RECENT = 6;
const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part * 100) / whole));

export default function DashboardPage() {
  const me = useAuth((s) => s.me)!;
  const meId = me.member.id;
  const firstName = me.member.displayName.split(' ')[0] ?? '';
  const thisMonth = currentYearMonth();
  const today = todayIso();
  const [month, setMonth] = useState(thisMonth);
  const [view, setView] = useState<'household' | 'personal'>('household');

  const report = useApi<MonthlyReportDto>(`/reports/monthly?month=${month}`);
  const trend = useApi<TrendReportDto>(`/reports/trend?from=${shiftMonth(month, -5)}&to=${month}`);
  const expenses = useApi<ExpenseDto[]>(`/expenses?month=${month}`);
  const members = useMembers();
  const categories = useCategories();
  const roomOf = useRoomsByMember(today);
  const skin = useThemeStore((s) => s.skin);
  const balances = useApi<BalancesDto>(`/balances?month=${month}`);

  const r = report.data;
  const mine = r?.members.find((m) => m.memberId === meId) ?? { share: 0, paid: 0, rent: 0 };
  const nameOf = (id: string) => members.data?.find((m) => m.id === id)?.displayName ?? 'Former member';
  const catOf = (id: string) => categories.data?.find((c) => c.id === id);
  const recent = (expenses.data ?? []).filter((e) => e.status === 'CONFIRMED').slice(0, RECENT);

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h2 className="page-title">{greeting()}, {firstName}</h2>
          <p className="page-sub">Here’s where {me.flat.name} stands{month === thisMonth ? ' this month' : ''}.</p>
        </div>
        <div className="row wrap">
          <div className="segmented segmented-lg" role="radiogroup" aria-label="Dashboard view">
            {(['household', 'personal'] as const).map((v) => (
              <button key={v} role="radio" aria-checked={view === v} onClick={() => setView(v)}>
                {v === 'household' ? 'Household' : 'Personal'}
              </button>
            ))}
          </div>
          <MonthlySelector value={month} onChange={setMonth} max={thisMonth} />
        </div>
      </div>

      <WaitingPayments waiting={balances.data?.waiting ?? []} meId={meId} nameOf={nameOf} onChanged={() => { balances.reload(); report.reload(); expenses.reload(); }} />

      {r && (
        <section className={`hero${skin === 'doomsday' ? ' hero-core' : ''}`} aria-label="This month at a glance">
          <div className="hero-main">
          <div className="hero-label">Household spending · {formatMonth(month)}</div>
          <div className="hero-value">{formatRupees(r.total)}</div>
          <div className="hero-sub">{r.expenseCount} confirmed expense{r.expenseCount === 1 ? '' : 's'} · {pct(r.collected, r.total)}% collected</div>
          <div className="hero-grid">
            <div><div className="hero-label">My share</div><div className="hero-value">{formatRupees(mine.share)}</div></div>
            <div><div className="hero-label">Paid</div><div className="hero-value">{formatRupees(mine.paid)}</div></div>
            <div><div className="hero-label">Outstanding</div><div className="hero-value">{formatRupees(mine.share - mine.paid)}</div></div>
          </div>
          </div>
          {skin === 'doomsday' && balances.data && members.data && <CoreHero balances={balances.data} members={members.data} meId={meId} />}
        </section>
      )}

      {skin === 'doomsday' && balances.data && members.data && (
        <ChampionArena live={balances.data.members.map((b) => ({
          id: b.memberId,
          name: (members.data!.find((m) => m.id === b.memberId)?.displayName ?? 'Former member').split(' ')[0]!,
          owes: b.net < 0 ? -b.net : 0,
        }))} />
      )}

      {report.error && !r ? <div className="card"><ErrorState description={report.error} onRetry={report.reload} /></div>
        : !r ? <div className="grid grid-4">{[0, 1, 2, 3].map((i) => <div className="card card-pad" key={i}><LoadingSkeleton rows={2} /></div>)}</div>
        : (
          <div className="grid grid-4">
            {view === 'household' ? (
              <>
                <SummaryCard label="Total expenditure" value={formatRupees(r.total)} hint={`${r.expenseCount} confirmed expense${r.expenseCount === 1 ? '' : 's'}`} icon={Wallet} />
                <SummaryCard label="Room rent" value={formatRupees(r.bySource.RENT)} hint={r.bySource.RENT ? 'Across all rooms' : 'Not generated yet'} icon={BedDouble} />
                <SummaryCard label="Collected" value={formatRupees(r.collected)} hint={`${pct(r.collected, r.total)}% of shares`} icon={Receipt} />
                <SummaryCard label="Pending" value={formatRupees(r.outstanding)} hint={`${r.overdueShares} overdue share${r.overdueShares === 1 ? '' : 's'}`} icon={CircleAlert} />
              </>
            ) : (
              <>
                <SummaryCard label="My responsibility" value={formatRupees(mine.share)} hint="Rent + bills + extras" icon={Wallet} />
                <SummaryCard label="My rent" value={formatRupees(mine.rent)} hint={roomOf.get(meId) ?? 'No room assigned'} icon={BedDouble} />
                <SummaryCard label="I’ve covered" value={formatRupees(mine.paid)} hint={`${pct(mine.paid, mine.share)}% of my shares`} icon={Receipt} />
                <SummaryCard label="I still owe" value={formatRupees(mine.share - mine.paid)} hint={<Link to="/payments">View balances</Link>} icon={CircleAlert} />
              </>
            )}
          </div>
        )}

      <div className="grid grid-2-1">
        <section className="card">
          <div className="card-head">
            <h3 className="card-title">Monthly expenditure</h3>
            <Link to="/reports" className="btn btn-sm btn-ghost"><ChartNoAxesCombined size={14} />Reports</Link>
          </div>
          <div className="card-pad">
            {trend.data ? (
              <>
                <MonthBars highlight={month} onSelect={setMonth}
                  data={trend.data.months.map((m) => ({ month: m.month, segments: SOURCES.map((s) => ({ key: s, label: SOURCE_META[s].label, value: m.bySource[s], color: SOURCE_META[s].color })) }))} />
                <div className="legend-inline">
                  {SOURCES.map((s) => <span key={s}><i className="legend-swatch" style={{ background: SOURCE_META[s].color }} />{SOURCE_META[s].label}</span>)}
                </div>
              </>
            ) : trend.error ? <ErrorState description={trend.error} onRetry={trend.reload} /> : <LoadingSkeleton rows={3} height={40} />}
          </div>
        </section>

        <section className="card">
          <div className="card-head"><h3 className="card-title">By category</h3></div>
          <div className="card-pad">
            {!r ? <LoadingSkeleton rows={4} /> : r.byCategory.length === 0 ? <p className="muted">Nothing confirmed this month yet.</p> : (
              <>
                <div className="breakdown" aria-hidden>
                  {r.byCategory.map((c, i) => <div key={c.categoryId} style={{ flex: c.total, background: shade(i) }} />)}
                </div>
                {r.byCategory.map((c, i) => (
                  <div className="legend-row" key={c.categoryId}>
                    <span className="legend-swatch" style={{ background: shade(i) }} />
                    <span className="flex-1">{c.name}</span>
                    <span className="muted num text-xs">{pct(c.total, r.total)}%</span>
                    <span className="num">{formatRupees(c.total)}</span>
                  </div>
                ))}
              </>
            )}
          </div>
        </section>
      </div>

      <div className="grid grid-2-1">
        <section className="card">
          <div className="card-head">
            <h3 className="card-title">Recent expenses</h3>
            <Link to="/extra" className="btn btn-sm btn-primary"><Plus size={14} />Add expense</Link>
          </div>
          {expenses.loading && !expenses.data ? <div className="card-pad"><LoadingSkeleton rows={3} /></div>
            : recent.length === 0 ? <EmptyState icon={CalendarDays} title="No expenses this month" description="Bills, rent and extras you add show up here." />
            : (
              <ul className="list">
                {recent.map((e) => {
                  const share = e.shares.find((x) => x.memberId === meId);
                  const cat = catOf(e.categoryId);
                  const payers = e.payers.map((p) => nameOf(p.memberId).split(' ')[0]).join(', ');
                  return (
                    <li className="list-row" key={e.id}>
                      <ExpenseCategoryIcon icon={(cat?.icon ?? 'receipt') as CategoryIcon} label={cat?.name ?? 'Expense'} />
                      <div className="row-main">
                        <div className="row-title">{e.title}</div>
                        <div className="row-sub">{payers ? `${payers} paid` : 'Not paid yet'} · {e.shares.length} of {members.data?.filter((m) => m.active).length ?? e.shares.length} members</div>
                      </div>
                      <div className="row-end">
                        <span className="num fw-500">{formatRupees(e.total)}</span>
                        {share ? <PaymentStatusBadge status={shareStatus(share.amount, share.paid, e.dueDate, today)} />
                          : <span className="badge badge-neutral">Not included</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
        </section>

        <section className="card">
          <div className="card-head"><h3 className="card-title">Members</h3><Users size={16} className="muted" aria-hidden /></div>
          {!r ? <div className="card-pad"><LoadingSkeleton rows={3} /></div>
            : r.members.length === 0 ? <p className="card-pad muted pad-list">No shares this month yet.</p>
            : (
              <ul className="list">
                {[...r.members].sort((a, b) => (b.share - b.paid) - (a.share - a.paid)).map((m) => {
                  const p = m.share === 0 ? 100 : pct(m.paid, m.share);
                  return (
                    <li className="list-row wrap" key={m.memberId}>
                      <MemberAvatar name={nameOf(m.memberId)} />
                      <div className="row-main">
                        <Link to={`/members/${m.memberId}`} className="row-title">{nameOf(m.memberId)}{m.memberId === meId && <span className="muted"> (you)</span>}</Link>
                        <div className="row-sub">{roomOf.get(m.memberId) ?? 'No room'}</div>
                      </div>
                      <div className="row-end">
                        <span className="num fw-500">{formatRupees(m.share - m.paid)}</span>
                        <span className="row-sub">due of {formatRupees(m.share)}</span>
                      </div>
                      <div className="progress progress-full" role="progressbar" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} aria-label={`${nameOf(m.memberId)} ${p}% covered`}><div style={{ width: `${p}%` }} /></div>
                    </li>
                  );
                })}
              </ul>
            )}
        </section>
      </div>
    </div>
  );
}

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
