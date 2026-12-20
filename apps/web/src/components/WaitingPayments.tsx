import { formatRupees } from '@flatmate/financial-engine';
import type { WaitingPaymentDto } from '@flatmate/shared';
import { Check, Clock, X } from 'lucide-react';
import { useState } from 'react';
import { api, errorMessage } from '../services/api';
import { toast } from '../store/toastStore';
import { formatDate } from '../utils/date';

/** Received / Not received. Only ever shown to the person the money was sent to. */
export function ReceivedButtons({ payment, from, onDone, basePath = '/payments' }: {
  payment: { id: string; amount: number }; from: string; onDone: () => void; basePath?: string;
}) {
  const [busy, setBusy] = useState(false);
  const answer = async (decision: 'VERIFIED' | 'REJECTED') => {
    setBusy(true);
    try {
      await api.post(`${basePath}/${payment.id}/verify`, { decision });
      toast.success(decision === 'VERIFIED' ? `Confirmed ${formatRupees(payment.amount)} from ${from}` : `Told ${from} the money has not arrived`);
    } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); onDone(); }
  };
  return (
    <span className="row">
      <button className="btn btn-sm" disabled={busy} onClick={() => void answer('REJECTED')}><X size={14} />Not received</button>
      <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => void answer('VERIFIED')}><Check size={14} />Received</button>
    </span>
  );
}

/** Payments that need this member: ones to approve, and their own that still wait for someone else. Renders nothing when there are none. */
export function WaitingPayments({ waiting, meId, nameOf, onChanged, basePath = '/payments' }: {
  waiting: WaitingPaymentDto[]; meId: string; nameOf: (id: string) => string; onChanged: () => void; basePath?: string;
}) {
  const [busy, setBusy] = useState(false);
  const mine = waiting.filter((p) => [p.toMemberId, p.fromMemberId, p.createdBy].includes(meId));
  if (mine.length === 0) return null;
  const cancel = async (p: WaitingPaymentDto) => {
    setBusy(true);
    try { await api.post(`${basePath}/${p.id}/cancel`); toast.success('Payment cancelled'); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); onChanged(); }
  };
  return (
    <section className="card" aria-label="Payments waiting for approval">
      <div className="card-head"><h3 className="card-title">Waiting for approval</h3><span className="row-sub">Balances change once approved</span></div>
      <ul className="list">
        {mine.map((p) => {
          const toMe = p.toMemberId === meId;
          const from = nameOf(p.fromMemberId); const to = nameOf(p.toMemberId);
          return (
            <li className="list-row waiting-row" key={p.id}>
              <span className="cat-icon"><Clock size={16} /></span>
              <div className="row-main">
                <div className="row-title row-title-wrap">
                  {toMe ? `${from} says they paid you ${formatRupees(p.amount)}`
                    : p.fromMemberId === meId ? `${formatRupees(p.amount)} waiting for ${to}’s approval`
                      : `${formatRupees(p.amount)} from ${from}, waiting for ${to}’s approval`}
                </div>
                <div className="row-sub">Paid on {formatDate(p.paidOn)}</div>
              </div>
              {toMe ? <ReceivedButtons payment={p} from={from} onDone={onChanged} basePath={basePath} />
                : <button className="btn btn-sm" disabled={busy} onClick={() => void cancel(p)}>Cancel</button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
