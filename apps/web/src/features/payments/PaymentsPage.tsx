import { formatRupees } from '@flatmate/financial-engine';
import { PAYMENT_METHODS, type BalancesDto, type MemberDto, type PaymentDto, type PaymentMethod } from '@flatmate/shared';
import { ArrowRight, Check, CreditCard, HandCoins, Plus, Undo2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ReusableModal } from '../../components/Dialogs';
import { FormField } from '../../components/Inputs';
import { MemberAvatar } from '../../components/MemberAvatar';
import { MoneyInput, toPaise } from '../../components/MoneyInput';
import { MonthlySelector } from '../../components/MonthlySelector';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import { useApi } from '../../hooks/useApi';
import { useMembers } from '../../hooks/useReference';
import { api, errorMessage } from '../../services/api';
import { useAuth } from '../../store/authStore';
import { toast } from '../../store/toastStore';
import { formatDate, todayIso } from '../../utils/date';
import { currentYearMonth } from '../../utils/month';
import { newKey } from '../../utils/status';

const METHOD_LABEL: Record<PaymentMethod, string> = { UPI: 'UPI', CASH: 'Cash', BANK_TRANSFER: 'Bank transfer', CARD: 'Card', OTHER: 'Other' };
const STATUS: Record<PaymentDto['status'], { label: string; tone: string }> = {
  PENDING_VERIFICATION: { label: 'Awaiting confirmation', tone: 'warning' },
  VERIFIED: { label: 'Confirmed', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'error' },
};

interface Prefill { fromMemberId?: string; toMemberId?: string; amount?: number }

export default function PaymentsPage() {
  const [ym, setYm] = useState(currentYearMonth());
  const me = useAuth((s) => s.me)!;
  const isAdmin = me.member.role === 'ADMIN';
  const members = useMembers();
  const balances = useApi<BalancesDto>(`/balances?month=${ym}`);
  const payments = useApi<PaymentDto[]>(`/payments?month=${ym}`);
  const [record, setRecord] = useState<Prefill | null>(null);
  const [reversing, setReversing] = useState<PaymentDto | null>(null);
  const nameOf = (id: string) => members.data?.find((m) => m.id === id)?.displayName ?? 'Unknown';
  const reload = () => { balances.reload(); payments.reload(); };

  const decide = async (p: PaymentDto, decision: 'VERIFIED' | 'REJECTED') => {
    try {
      await api.post(`/payments/${p.id}/verify`, { decision });
      toast.success(decision === 'VERIFIED' ? `Confirmed ${formatRupees(p.amount)} from ${nameOf(p.fromMemberId)}` : 'Payment rejected');
      reload();
    } catch (e) { toast.error(errorMessage(e)); }
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div><h2 className="page-title">Payments</h2><p className="page-sub">Who owes whom, and every payment made between flatmates.</p></div>
        <div className="row">
          <MonthlySelector value={ym} onChange={setYm} />
          <button className="btn btn-primary" disabled={!members.data} onClick={() => setRecord({})}><Plus size={16} />Record payment</button>
        </div>
      </div>

      <div className="grid grid-2-1">
        <section className="card">
          <div className="card-head"><h3 className="card-title">Balances</h3><span className="row-sub">All time, confirmed only</span></div>
          {balances.loading && !balances.data ? <div className="card-pad"><LoadingSkeleton rows={4} height={28} /></div>
            : balances.error ? <ErrorState description={balances.error} onRetry={balances.reload} />
            : (
              <ul className="list">
                {balances.data!.members.map((b) => (
                  <li className="list-row" key={b.memberId}>
                    <MemberAvatar name={nameOf(b.memberId)} />
                    <div className="row-main">
                      <div className="row-title">{nameOf(b.memberId)}{b.memberId === me.member.id && <span className="muted"> (you)</span>}</div>
                      <div className="row-sub">This month: share {formatRupees(b.monthResponsibility)} · paid for flat {formatRupees(b.monthPaidForHousehold)}</div>
                    </div>
                    <div className="row-end">
                      <span className="num" style={{ fontWeight: 600, color: b.net < 0 ? 'var(--c-error)' : b.net > 0 ? 'var(--c-success)' : undefined }}>
                        {b.net === 0 ? 'Settled' : formatRupees(Math.abs(b.net))}
                      </span>
                      <span className="row-sub">{b.net < 0 ? 'owes' : b.net > 0 ? 'is owed' : ''}{b.pendingVerification > 0 ? ` · ${formatRupees(b.pendingVerification)} awaiting` : ''}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
        </section>

        <section className="card">
          <div className="card-head"><h3 className="card-title">Settle up</h3><HandCoins size={16} className="muted" /></div>
          {!balances.data ? <div className="card-pad"><LoadingSkeleton rows={2} /></div>
            : balances.data.settlements.length === 0 ? <EmptyState icon={Check} title="All square" description="Nobody owes anything right now." />
            : (
              <ul className="list">
                {balances.data.settlements.map((s) => {
                  const canRecord = isAdmin || s.fromMemberId === me.member.id;
                  return (
                    <li className="list-row" key={`${s.fromMemberId}-${s.toMemberId}`} style={{ flexWrap: 'wrap' }}>
                      <span className="row" style={{ flex: 1, minWidth: 0 }}>
                        <MemberAvatar name={nameOf(s.fromMemberId)} size={26} /><ArrowRight size={14} className="muted" /><MemberAvatar name={nameOf(s.toMemberId)} size={26} />
                        <span className="row-sub" style={{ marginLeft: 4 }}>{nameOf(s.fromMemberId).split(' ')[0]} → {nameOf(s.toMemberId).split(' ')[0]}</span>
                      </span>
                      <span className="num" style={{ fontWeight: 600 }}>{formatRupees(s.amount)}</span>
                      {canRecord && <button className="btn btn-sm" onClick={() => setRecord(s)}>Record</button>}
                    </li>
                  );
                })}
              </ul>
            )}
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h3 className="card-title">Payments in this month</h3></div>
        {payments.loading && !payments.data ? <div className="card-pad"><LoadingSkeleton rows={3} height={32} /></div>
          : payments.error ? <ErrorState description={payments.error} onRetry={payments.reload} />
          : !payments.data?.length ? <EmptyState icon={CreditCard} title="No payments this month" description="Record a payment when you pay a flatmate back." />
          : (
            <ul className="list">
              {payments.data.map((p) => {
                const canDecide = p.status === 'PENDING_VERIFICATION' && (isAdmin || p.toMemberId === me.member.id);
                const reversal = p.kind === 'REVERSAL';
                return (
                  <li className="list-row" key={p.id} style={{ flexWrap: 'wrap', opacity: p.reversedBy || p.status === 'REJECTED' ? 0.6 : 1 }}>
                    <span className="cat-icon" style={reversal ? { background: 'var(--c-error-soft)', color: 'var(--c-error)' } : undefined}>{reversal ? <Undo2 size={16} /> : <CreditCard size={16} />}</span>
                    <div className="row-main">
                      <div className="row-title">{reversal ? 'Reversal: ' : ''}{nameOf(p.fromMemberId)} → {nameOf(p.toMemberId)}</div>
                      <div className="row-sub">{formatDate(p.paidOn)} · {METHOD_LABEL[p.method]}{p.reference ? ` · ${p.reference}` : ''}{p.notes ? ` · ${p.notes}` : ''}</div>
                    </div>
                    <div className="row-end">
                      <span className="num" style={{ fontWeight: 600, textDecoration: p.reversedBy ? 'line-through' : undefined }}>{formatRupees(p.amount)}</span>
                      {p.reversedBy ? <span className="badge badge-neutral">Reversed</span> : !reversal && <span className={`badge badge-${STATUS[p.status].tone}`}>{STATUS[p.status].label}</span>}
                    </div>
                    {(canDecide || (isAdmin && p.status === 'VERIFIED' && !reversal && !p.reversedBy)) && (
                      <div className="row" style={{ flexBasis: '100%', justifyContent: 'flex-end' }}>
                        {canDecide && <>
                          <button className="btn btn-sm" onClick={() => void decide(p, 'REJECTED')}><X size={14} />Reject</button>
                          <button className="btn btn-sm btn-primary" onClick={() => void decide(p, 'VERIFIED')}><Check size={14} />Confirm received</button>
                        </>}
                        {isAdmin && p.status === 'VERIFIED' && !reversal && !p.reversedBy && <button className="btn btn-sm" onClick={() => setReversing(p)}><Undo2 size={14} />Reverse</button>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
      </section>

      {record && members.data && <RecordPaymentDialog prefill={record} members={members.data} onClose={() => setRecord(null)} onDone={reload} />}
      {reversing && <ReverseDialog payment={reversing} nameOf={nameOf} onClose={() => setReversing(null)} onDone={reload} />}
    </div>
  );
}

function RecordPaymentDialog({ prefill, members, onClose, onDone }: { prefill: Prefill; members: MemberDto[]; onClose: () => void; onDone: () => void }) {
  const me = useAuth((s) => s.me)!;
  const isAdmin = me.member.role === 'ADMIN';
  const active = members.filter((m) => m.active);
  // One key per dialog: double-taps and retries can never create two payments.
  const key = useMemo(newKey, []);
  const [from, setFrom] = useState(prefill.fromMemberId ?? me.member.id);
  const [to, setTo] = useState(prefill.toMemberId ?? active.find((m) => m.id !== (prefill.fromMemberId ?? me.member.id))?.id ?? '');
  const [amount, setAmount] = useState(prefill.amount ? (prefill.amount / 100).toFixed(2) : '');
  const [paidOn, setPaidOn] = useState(todayIso());
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const paise = toPaise(amount);
  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const r = await api.submit<PaymentDto>('/payments', { idempotencyKey: key, fromMemberId: from, toMemberId: to, amount: paise, paidOn, method, reference: reference || undefined, notes: notes || undefined }, `Payment ${formatRupees(paise ?? 0)}`);
      if (r.queued) { toast.success('Saved on this device. It will be sent when the host is reachable.'); onDone(); onClose(); return; }
      const p = r.data;
      toast.success(p.status === 'VERIFIED' ? 'Payment recorded and confirmed' : 'Payment recorded. Waiting for the receiver to confirm.');
      if (p.possibleDuplicateOf) toast.error('A payment with the same details already exists. Check it is not a duplicate.');
      onDone(); onClose();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <ReusableModal open onOpenChange={(o) => !o && onClose()} title="Record payment" description="Payments can’t be edited later. An admin can reverse a mistake."
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !paise || !to || from === to} onClick={() => void submit()}>Record {paise ? formatRupees(paise) : ''}</button></>}>
      <div className="form" style={{ marginTop: 16 }}>
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="form-row">
          <FormField label="From">{(p) => (
            <select {...p} className="input" value={from} disabled={!isAdmin} onChange={(e) => setFrom(e.target.value)}>
              {active.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
            </select>)}</FormField>
          <FormField label="To" error={from === to ? 'Choose someone else' : undefined}>{(p) => (
            <select {...p} className="input" value={to} onChange={(e) => setTo(e.target.value)}>
              {active.filter((m) => m.id !== from).map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
            </select>)}</FormField>
        </div>
        <div className="form-row">
          <FormField label="Amount (₹)" error={amount && !paise ? 'Enter a valid amount' : undefined}>{(p) => <MoneyInput {...p} value={amount} onChange={setAmount} />}</FormField>
          <FormField label="Paid on">{(p) => <input {...p} className="input" type="date" value={paidOn} max={todayIso()} onChange={(e) => setPaidOn(e.target.value)} />}</FormField>
        </div>
        <div className="form-row">
          <FormField label="Method">{(p) => (
            <select {...p} className="input" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
            </select>)}</FormField>
          <FormField label="Reference (optional)" hint="UPI / transaction ID">{(p) => <input {...p} className="input" value={reference} onChange={(e) => setReference(e.target.value)} />}</FormField>
        </div>
        <FormField label="Note (optional)">{(p) => <input {...p} className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />}</FormField>
      </div>
    </ReusableModal>
  );
}

function ReverseDialog({ payment, nameOf, onClose, onDone }: { payment: PaymentDto; nameOf: (id: string) => string; onClose: () => void; onDone: () => void }) {
  const key = useMemo(newKey, []);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try { await api.post(`/payments/${payment.id}/reverse`, { idempotencyKey: key, reason }); toast.success('Payment reversed. Both entries stay in history.'); onDone(); onClose(); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <ReusableModal open onOpenChange={(o) => !o && onClose()} title={`Reverse ${formatRupees(payment.amount)}?`}
      description={`${nameOf(payment.fromMemberId)} → ${nameOf(payment.toMemberId)} on ${formatDate(payment.paidOn)}. A reversal entry cancels it; the original stays visible.`}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-danger" disabled={busy || !reason.trim()} onClick={() => void submit()}>Reverse payment</button></>}>
      <div className="form" style={{ marginTop: 16 }}>
        <FormField label="Reason">{(p) => <input {...p} className="input" placeholder="e.g. UPI payment failed" value={reason} onChange={(e) => setReason(e.target.value)} />}</FormField>
      </div>
    </ReusableModal>
  );
}
