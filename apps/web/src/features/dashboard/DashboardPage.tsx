import { formatRupees } from '@flatmate/financial-engine';
import { CalendarDays, CircleAlert, Info, Plus, Receipt, Users, Wallet, BedDouble } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExpenseCategoryIcon } from '../../components/ExpenseCategoryIcon';
import { MemberAvatar } from '../../components/MemberAvatar';
import { MonthlySelector } from '../../components/MonthlySelector';
import { PaymentStatusBadge } from '../../components/PaymentStatusBadge';
import { EmptyState } from '../../components/States';
import { SummaryCard } from '../../components/SummaryCard';
import { formatMonthShort } from '../../utils/month';
import { computeSample, CURRENT_USER_ID, SAMPLE_MEMBERS, SAMPLE_MONTHLY_TOTALS, statusFor } from './sampleData';
import { summarise } from './summarise';
import { useAuth } from '../../store/authStore';

const SAMPLE_MONTH = '2026-12';
const TODAY = '2026-12-05';

export default function DashboardPage() {
  const firstName = useAuth((s) => s.me?.member.displayName.split(' ')[0] ?? '');
  const [month, setMonth] = useState(SAMPLE_MONTH);
  const [view, setView] = useState<'household' | 'personal'>('household');
  const expenses = useMemo(() => (month === SAMPLE_MONTH ? computeSample() : []), [month]);
  const s = useMemo(() => summarise(expenses, CURRENT_USER_ID, TODAY), [expenses]);
  const maxMonthly = Math.max(...SAMPLE_MONTHLY_TOTALS.map((m) => m.total));

  return (
    <div className="stack">
      <div className="notice" role="note"><Info size={16} aria-hidden />Sample data preview. The dashboard switches to your flat’s real numbers in Phase 7 — Rooms, Expenses and Members already use live data.</div>

      <div className="page-head">
        <div>
          <h2 className="page-title">{greeting()}, {firstName}</h2>
          <p className="page-sub">Here’s where the flat stands this month.</p>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <div className="segmented" role="radiogroup" aria-label="Dashboard view">
            {(['household', 'personal'] as const).map((v) => (
              <button key={v} role="radio" aria-checked={view === v} onClick={() => setView(v)} style={{ width: 'auto', padding: '0 10px', fontSize: 13 }}>
                {v === 'household' ? 'Household' : 'Personal'}
              </button>
            ))}
          </div>
          <MonthlySelector value={month} onChange={setMonth} max={SAMPLE_MONTH} />
        </div>
      </div>

      {expenses.length === 0 ? (
        <div className="card"><EmptyState icon={CalendarDays} title="No expenses this month" description="Nothing has been recorded for this month yet." /></div>
      ) : (
        <>
          <div className="grid grid-4">
            {view === 'household' ? (
              <>
                <SummaryCard label="Total expenditure" value={formatRupees(s.total)} hint={`${expenses.length} expenses`} icon={Wallet} />
                <SummaryCard label="Room rent" value={formatRupees(s.rent)} hint="Across all rooms" icon={BedDouble} />
                <SummaryCard label="Collected" value={formatRupees(s.paid)} hint={`${Math.round((s.paid * 100) / s.total)}% of shares`} icon={Receipt} />
                <SummaryCard label="Pending" value={formatRupees(s.total - s.paid)} hint={`${s.overdueCount} overdue`} icon={CircleAlert} />
              </>
            ) : (
              <>
                <SummaryCard label="My responsibility" value={formatRupees(s.mine.share)} hint="Rent + shared + extras" icon={Wallet} />
                <SummaryCard label="My rent" value={formatRupees(s.mine.rent)} hint="Master Bedroom" icon={BedDouble} />
                <SummaryCard label="I’ve paid" value={formatRupees(s.mine.paid)} icon={Receipt} />
                <SummaryCard label="I still owe" value={formatRupees(s.mine.share - s.mine.paid)} icon={CircleAlert} />
              </>
            )}
          </div>

          <div className="grid grid-2-1">
            <section className="card">
              <div className="card-head">
                <h3 className="card-title">Monthly expenditure</h3>
                <span className="muted num" style={{ fontSize: 13 }}>Last 6 months</span>
              </div>
              <div className="card-pad">
                <div className="bars" role="img" aria-label={SAMPLE_MONTHLY_TOTALS.map((m) => `${formatMonthShort(m.ym)} ${formatRupees(m.total)}`).join(', ')}>
                  {SAMPLE_MONTHLY_TOTALS.map((m) => (
                    <div className="bar-col" key={m.ym} title={formatRupees(m.total)}>
                      <div className={`bar${m.ym === month ? ' current' : ''}`} style={{ height: `${(m.total / maxMonthly) * 100}%` }} />
                      <span className="bar-label">{formatMonthShort(m.ym)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-head"><h3 className="card-title">By category</h3></div>
              <div className="card-pad">
                <div className="breakdown" aria-hidden>
                  {s.byCategory.map((c, i) => <div key={c.category} style={{ flex: c.total, background: `color-mix(in srgb, var(--c-primary) ${100 - i * 14}%, var(--c-surface-2))` }} />)}
                </div>
                {s.byCategory.map((c, i) => (
                  <div className="legend-row" key={c.category}>
                    <span className="legend-swatch" style={{ background: `color-mix(in srgb, var(--c-primary) ${100 - i * 14}%, var(--c-surface-2))` }} />
                    <span style={{ flex: 1 }}>{c.category}</span>
                    <span className="num">{formatRupees(c.total)}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <div className="grid grid-2-1">
            <section className="card">
              <div className="card-head">
                <h3 className="card-title">Recent expenses</h3>
                <Link to="/extra" className="btn btn-sm btn-primary"><Plus size={14} />Add expense</Link>
              </div>
              <ul className="list">
                {[...expenses].reverse().map((e) => {
                  const myShare = e.shares.find((x) => x.memberId === CURRENT_USER_ID)?.amount ?? 0;
                  const payer = SAMPLE_MEMBERS.find((m) => m.id === e.paidBy)!;
                  return (
                    <li className="list-row" key={e.id}>
                      <ExpenseCategoryIcon icon={e.icon} label={e.category} />
                      <div className="row-main">
                        <div className="row-title">{e.title}</div>
                        <div className="row-sub">{payer.name.split(' ')[0]} paid · {e.shares.length} of {SAMPLE_MEMBERS.length} members</div>
                      </div>
                      <div className="row-end">
                        <span className="num" style={{ fontWeight: 500 }}>{formatRupees(e.total)}</span>
                        {myShare > 0
                          ? <PaymentStatusBadge status={statusFor(myShare, e.paidShares[CURRENT_USER_ID] ?? 0, e.dueDate, TODAY)} />
                          : <span className="badge badge-neutral">Not included</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="card">
              <div className="card-head"><h3 className="card-title">Members</h3><Users size={16} className="muted" aria-hidden /></div>
              <ul className="list">
                {s.members.map((m) => {
                  const member = SAMPLE_MEMBERS.find((x) => x.id === m.memberId)!;
                  const pct = m.share === 0 ? 100 : Math.round((m.paid * 100) / m.share);
                  return (
                    <li className="list-row" key={m.memberId} style={{ flexWrap: 'wrap' }}>
                      <MemberAvatar name={member.name} />
                      <div className="row-main">
                        <div className="row-title">{member.name}</div>
                        <div className="row-sub">{member.room}</div>
                      </div>
                      <div className="row-end">
                        <span className="num" style={{ fontWeight: 500 }}>{formatRupees(m.share - m.paid)}</span>
                        <span className="row-sub">due of {formatRupees(m.share)}</span>
                      </div>
                      <div className="progress" style={{ flexBasis: '100%' }} aria-label={`${pct}% paid`}><div style={{ width: `${pct}%` }} /></div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
