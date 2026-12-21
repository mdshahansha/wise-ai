import { run, type DB } from '../database/db';
import { newId, nowIso } from '../utils';
import { queuePush } from '../push/dispatch';
import { recordChange } from './context';

export type NotificationKind = 'PAYMENT_REQUEST' | 'PAYMENT_APPROVED' | 'PAYMENT_REJECTED';
/** A flat payment, or a payment inside a group. */
export type PaymentRef = { payment: string } | { groupPayment: string };

/** Tell one member about a payment. Call inside the transaction that changes the payment. At most once per kind and payment. */
export function notify(db: DB, memberId: string, kind: NotificationKind, ref: PaymentRef | string): void {
  const r0 = typeof ref === 'string' ? { payment: ref } : ref;
  const id = newId();
  const r = run(db, 'INSERT INTO notifications (id, member_id, kind, payment_id, group_payment_id, created_at) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING',
    id, memberId, kind, 'payment' in r0 ? r0.payment : null, 'groupPayment' in r0 ? r0.groupPayment : null, nowIso());
  if (!r.changes) return;
  recordChange(db, 'notification', id, 1, 'UPSERT', memberId);
  queuePush(id);
}
