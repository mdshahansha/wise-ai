import { formatRupees } from '@flatmate/financial-engine';
import type { BalancesDto, ExpenseDto, MemberDto, PaymentDto, RoomDto } from '@flatmate/shared';
import { ArrowLeft, BedDouble, CircleAlert, CreditCard, Receipt, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MemberAvatar } from '../../components/MemberAvatar';
import { MonthlySelector } from '../../components/MonthlySelector';
import { PaymentStatusBadge } from '../../components/PaymentStatusBadge';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import { SummaryCard } from '../../components/SummaryCard';
import { useApi } from '../../hooks/useApi';
import { formatDate, todayIso } from '../../utils/date';
import { currentYearMonth } from '../../utils/month';
import { shareStatus } from '../../utils/status';

export default function MemberDetailPage() {
  const { id = '' } = useParams();
  const [ym, setYm] = useState(currentYearMonth());
  const member = useApi<MemberDto>(`/members/${id}`);
  const members = useApi<MemberDto[]>('/members');
  const rooms = useApi<RoomDto[]>('/rooms');
  const balances = useApi<BalancesDto>(`/balances?month=${ym}`);
  const expenses = useApi<ExpenseDto[]>(`/expenses?month=${ym}`);
  const payments = useApi<PaymentDto[]>(`/payments?memberId=${id}`);
  const rent = useApi<{ memberId: string; roomName: string; amount: number }[]>(`/periods/${ym}/rent`);
  const today = todayIso();
  if (member.error) return <div className="card"><ErrorState description={member.error} onRetry={member.reload} /></div>;
  if (!member.data) return <div className="card card-pad"><LoadingSkeleton rows={4} height={28} /></div>;
  const m = member.data;
  const nameOf = (mid: string) => members.data?.find((x) => x.id === mid)?.displayName ?? 'Unknown';
  const bal = balances.data?.members.find((b) => b.memberId === id);
  const room = rooms.data?.find((r) => r.assignments.some((a) => a.memberId === id && a.startDate <= today && (a.endDate === null || a.endDate >= today)));
  const myRent = (rent.data ?? []).filter((r) => r.memberId === id).reduce((a, r) => a + r.amount, 0);
  const mine = (expenses.data ?? []).map((e) => ({ e, s: e.shares.find((s) => s.memberId === id) })).filter((x) => x.s);
  const paidMonth = mine.reduce((a, x) => a + x.s!.paid, 0);

  return (
    <div className="stack">
      <Link to="/members" className="row muted" style={{ fontSize: 13 }}><ArrowLeft size={14} />All members</Link>
      <div className="page-head">
        <div className="row" style={{ gap: 14 }}>
          <MemberAvatar name={m.displayName} size={52} />
          <div><h2 className="page-title">{m.displayName}</h2><p className="page-sub">@{m.username} · {m.role === 'ADMIN' ? 'Admin' : 'Member'} · {room ? room.name : 'No room'}{!m.active ? ' · inactive' : ''}</p></div>
        </div>
        <MonthlySelector value={ym} onChange={setYm} />
      </div>
      <div className="grid grid-4">
        <SummaryCard label="Room rent" value={formatRupees(myRent)} hint={rent.data?.length ? room?.name ?? '' : 'Not generated yet'} icon={BedDouble} />
        <SummaryCard label="Responsibility" value={formatRupees(bal?.monthResponsibility ?? 0)} hint="All shares this month" icon={Wallet} />
        <SummaryCard label="Paid this month" value={formatRupees(paidMonth)} icon={Receipt} />
        <SummaryCard label={bal && bal.net > 0 ? 'Is owed' : 'Outstanding'} value={formatRupees(Math.abs(bal?.net ?? 0))} hint="All time" icon={CircleAlert} />
      </div>
      <div className="grid grid-2-1">
        <section className="card">
          <div className="card-head"><h3 className="card-title">Expenses this month</h3></div>
          {expenses.loading && !expenses.data ? <div className="card-pad"><LoadingSkeleton rows={3} /></div>
            : mine.length === 0 ? <EmptyState icon={Receipt} title="No shares this month" />
            : (
              <ul className="list">
                {mine.map(({ e, s }) => (
                  <li className="list-row" key={e.id}>
                    <div className="row-main"><div className="row-title">{e.title}</div><div className="row-sub">{formatDate(e.expenseDate)} · total {formatRupees(e.total)}</div></div>
                    <div className="row-end"><span className="num" style={{ fontWeight: 500 }}>{formatRupees(s!.amount)}</span><PaymentStatusBadge status={shareStatus(s!.amount, s!.paid, e.dueDate, today)} /></div>
                  </li>
                ))}
              </ul>
            )}
        </section>
        <section className="card">
          <div className="card-head"><h3 className="card-title">Payment history</h3></div>
          {payments.loading && !payments.data ? <div className="card-pad"><LoadingSkeleton rows={3} /></div>
            : !payments.data?.length ? <EmptyState icon={CreditCard} title="No payments yet" />
            : (
              <ul className="list">
                {payments.data.slice(0, 12).map((p) => (
                  <li className="list-row" key={p.id}>
                    <div className="row-main">
                      <div className="row-title">{p.kind === 'REVERSAL' ? 'Reversal · ' : ''}{p.fromMemberId === id ? `To ${nameOf(p.toMemberId)}` : `From ${nameOf(p.fromMemberId)}`}</div>
                      <div className="row-sub">{formatDate(p.paidOn)}{p.status === 'PENDING_VERIFICATION' ? ' · awaiting' : p.status === 'REJECTED' ? ' · rejected' : p.reversedBy ? ' · reversed' : ''}</div>
                    </div>
                    <span className="num" style={{ fontWeight: 500 }}>{formatRupees(p.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </div>
    </div>
  );
}
