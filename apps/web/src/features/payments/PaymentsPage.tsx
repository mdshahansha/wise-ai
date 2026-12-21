import { formatRupees } from '@flatmate/financial-engine';
import { PAYMENT_METHODS, type BalancesDto, type MemberDto, type PaymentDto, type PaymentMethod } from '@flatmate/shared';
import { CreditCard, Plus, Undo2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PaymentDialog } from './PaymentDialog';
import { ReusableModal } from '../../components/Dialogs';
import { FormField } from '../../components/Inputs';
import { MemberAvatar } from '../../components/MemberAvatar';
import { MoneyInput, toPaise } from '../../components/MoneyInput';
import { MonthlySelector } from '../../components/MonthlySelector';
import { EmptyState, ErrorState, LoadingSkeleton } from '../../components/States';
import { ReceivedButtons, WaitingPayments } from '../../components/WaitingPayments';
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
  PENDING_VERIFICATION: { label: 'Waiting for approval', tone: 'warning' },
  VERIFIED: { label: 'Confirmed', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'error' },
};

export default function PaymentsPage() {
  const [ym, setYm] = useState(currentYearMonth());
  const me = useAuth((s) => s.me)!;
  const isAdmin = me.member.role === 'ADMIN';
  const members = useMembers();
  const balances = useApi<BalancesDto>(`/balances?month=${ym}`);
  const payments = useApi<PaymentDto[]>(`/payments?month=${ym}`);
  // A device alert opens /payments?payment=<id>.
  const [search, setSearch] = useSearchParams();
  const opened = search.get('payment');
  const [recording, setRecording] = useState(false);
  const [reversing, setReversing] = useState<PaymentDto | null>(null);
  const nameOf = (id: string) => members.data?.find((m) => m.id === id)?.displayName ?? 'Unknown';
  const reload = () => { balances.reload(); payments.reload(); };

  return (
    <div className="stack">
      <div className="page-head">
        <div><h2 className="page-title">Payments</h2><p className="page-sub">Each flatmate’s balance, and every payment made between flatmates.</p></div>
        <div className="row">
          <MonthlySelector value={ym} onChange={setYm} />
          <button className="btn btn-primary" disabled={!members.data} onClick={() => setRecording(true)}><Plus size={16} />Record payment</button>
        </div>
      </div>

      <WaitingPayments waiting={balances.data?.waiting ?? []} meId={me.member.id} nameOf={nameOf} onChanged={reload} />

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
                      {b.net === 0 ? 'Even' : formatRupees(Math.abs(b.net))}
                    </span>
                    <span className="row-sub">{b.net < 0 ? 'owes' : b.net > 0 ? 'is owed' : ''}{b.pendingVerification > 0 ? ` · ${formatRupees(b.pendingVerification)} awaiting` : ''}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
      </section>

      <section className="card">
        <div className="card-head"><h3 className="card-title">Payments in this month</h3></div>
        {payments.loading && !payments.data ? <div className="card-pad"><LoadingSkeleton rows={3} height={32} /></div>
          : payments.error ? <ErrorState description={payments.error} onRetry={payments.reload} />
          : !payments.data?.length ? <EmptyState icon={CreditCard} title="No payments this month" description="Record a payment when you pay a flatmate back." />
          : (
            <ul className="list">
              {payments.data.map((p) => {
                const canDecide = p.status === 'PENDING_VERIFICATION' && p.toMemberId === me.member.id;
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
                      {p.reversedBy ? <span className="badge badge-neutral">Reversed</span> : !reversal && <span className={`badge badge-${STATUS[p.status].tone}`}>{p.cancelled ? 'Cancelled' : STATUS[p.status].label}</span>}
                    </div>
                    {(canDecide || (isAdmin && p.status === 'VERIFIED' && !reversal && !p.reversedBy)) && (
                      <div className="row" style={{ flexBasis: '100%', justifyContent: 'flex-end' }}>
                        {canDecide && <ReceivedButtons payment={p} from={nameOf(p.fromMemberId)} onDone={reload} />}
                        {isAdmin && p.status === 'VERIFIED' && !reversal && !p.reversedBy && <button className="btn btn-sm" onClick={() => setReversing(p)}><Undo2 size={14} />Reverse</button>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
      </section>

      {opened && <PaymentDialog key={opened} id={opened} meId={me.member.id} nameOf={nameOf} onClose={() => setSearch({}, { replace: true })} onChanged={reload} />}
      {recording && members.data && <RecordPaymentDialog members={members.data} onClose={() => setRecording(false)} onDone={reload} />}
      {reversing && <ReverseDialog payment={reversing} nameOf={nameOf} onClose={() => setReversing(null)} onDone={reload} />}
    </div>
  );
}

function RecordPaymentDialog({ members, onClose, onDone }: { members: MemberDto[]; onClose: () => void; onDone: () => void }) {
  const me = useAuth((s) => s.me)!;
  const isAdmin = me.member.role === 'ADMIN';
  const active = members.filter((m) => m.active);
  // One key per dialog: double-taps and retries can never create two payments.
  const key = useMemo(newKey, []);
  const [from, setFrom] = useState(me.member.id);
  // A member records money they paid or received; an admin can also record it for two other people.
  const fromMe = from === me.member.id;
  const changeFrom = (id: string) => { setFrom(id); if (!isAdmin || id === to) setTo(id === me.member.id ? active.find((m) => m.id !== id)?.id ?? '' : me.member.id); };
  const [to, setTo] = useState(active.find((m) => m.id !== me.member.id)?.id ?? '');
  const [amount, setAmount] = useState('');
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
      toast.success(p.status === 'VERIFIED' ? 'Payment recorded and confirmed' : `Payment recorded. Waiting for ${members.find((m) => m.id === to)?.displayName ?? 'the receiver'} to approve it.`);
      if (p.possibleDuplicateOf) toast.error('A payment with the same details already exists. Check it is not a duplicate.');
      onDone(); onClose();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <ReusableModal open onOpenChange={(o) => !o && onClose()} title="Record payment" description={to === me.member.id ? 'You received this money, so it is confirmed at once. Payments can’t be edited later.' : 'Balances change once the receiver taps Received. Payments can’t be edited later. An admin can reverse a mistake.'}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !paise || !to || from === to} onClick={() => void submit()}>Record {paise ? formatRupees(paise) : ''}</button></>}>
      <div className="form mt-4">
        {error && <div className="form-error" role="alert">{error}</div>}
        <div className="form-row">
          <FormField label="From">{(p) => (
            <select {...p} className="input" value={from} onChange={(e) => changeFrom(e.target.value)}>
              {active.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
            </select>)}</FormField>
          <FormField label="To" error={from === to ? 'Choose someone else' : undefined}>{(p) => (
            <select {...p} className="input" value={to} onChange={(e) => setTo(e.target.value)}>
              {active.filter((m) => m.id !== from && (isAdmin || fromMe || m.id === me.member.id)).map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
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
      <div className="form mt-4">
        <FormField label="Reason">{(p) => <input {...p} className="input" placeholder="e.g. UPI payment failed" value={reason} onChange={(e) => setReason(e.target.value)} />}</FormField>
      </div>
    </ReusableModal>
  );
}
