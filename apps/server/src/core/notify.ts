import { run, type DB } from '../database/db';
import { newId, nowIso } from '../utils';
import { queuePush } from '../push/dispatch';
import { recordChange } from './context';

export type NotificationKind = 'PAYMENT_REQUEST' | 'PAYMENT_APPROVED' | 'PAYMENT_REJECTED';

/** Tell one member about a payment. Call inside the transaction that changes the payment. At most once per kind and payment. */
export function notify(db: DB, memberId: string, kind: NotificationKind, paymentId: string): void {
  const id = newId();
  const r = run(db, 'INSERT INTO notifications (id, member_id, kind, payment_id, created_at) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING', id, memberId, kind, paymentId, nowIso());
  if (!r.changes) return;
  recordChange(db, 'notification', id, 1, 'UPSERT', memberId);
  queuePush(id);
}
