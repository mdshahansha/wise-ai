import type { FastifyInstance } from 'fastify';
import { computeNetBalances, type LedgerExpense, type LedgerPayment } from '@flatmate/financial-engine';
import {
  createPaymentRequest, reversePaymentRequest, verifyPaymentRequest, yearMonth,
  type BalancesDto, type PaymentDto, type PaymentMethod,
} from '@flatmate/shared';
import { z } from 'zod';
import { all, get, run, tx, type DB } from '../database/db';
import { AppError } from '../errors';
import { audit, notFound, recordChange, requireActor, requireAdmin, type Actor } from '../core/context';
import { allocateOutstanding, COUNTING_PAYMENT } from '../core/ledger';
import { notify } from '../core/notify';
import { newId, nowIso } from '../utils';
import { activeMemberIds } from './members';

interface PaymentRow {
  id: string; flat_id: string; from_member_id: string; to_member_id: string; amount_paise: number; paid_on: string; method: PaymentMethod;
  reference: string | null; notes: string | null; kind: 'PAYMENT' | 'REVERSAL'; reverses_payment_id: string | null;
  status: PaymentDto['status']; created_by: string; created_at: string; verified_by: string | null; verified_at: string | null;
}

/** Only the receiver can reject, so a rejection by anyone else is the recorder or payer withdrawing it. */
export const isCancelled = (p: { status: string; to_member_id: string; verified_by: string | null }) => p.status === 'REJECTED' && p.verified_by !== p.to_member_id;

export function paymentDto(db: DB, id: string): PaymentDto {
  const r = get<PaymentRow>(db, 'SELECT * FROM payments WHERE id = ?', id);
  if (!r) throw notFound('Payment');
  return toDto(db, r);
}

function toDto(db: DB, r: PaymentRow): PaymentDto {
  const reversal = get<{ id: string }>(db, "SELECT id FROM payments WHERE reverses_payment_id = ? AND status = 'VERIFIED'", r.id);
  const alloc = get<{ s: number }>(db, `SELECT COALESCE(SUM(a.amount_paise),0) AS s FROM payment_allocations a
      JOIN expense_shares s ON s.id = a.expense_share_id JOIN expenses e ON e.id = s.expense_id WHERE a.payment_id = ? AND e.status = 'CONFIRMED'`, r.id)!;
  return {
    id: r.id, fromMemberId: r.from_member_id, toMemberId: r.to_member_id, amount: r.amount_paise, paidOn: r.paid_on, method: r.method,
    reference: r.reference, notes: r.notes, kind: r.kind, reversesPaymentId: r.reverses_payment_id, reversedBy: reversal?.id ?? null,
    status: r.status, createdBy: r.created_by, createdAt: r.created_at, verifiedBy: r.verified_by, verifiedAt: r.verified_at,
    allocated: reversal ? 0 : alloc.s, cancelled: isCancelled(r),
  };
}

function assertMember(db: DB, actor: Actor, id: string) {
  const m = get<{ flat_id: string; active: number }>(db, 'SELECT flat_id, active FROM members WHERE id = ?', id);
  if (!m || m.flat_id !== actor.flatId) throw new AppError('VALIDATION', 'Unknown member', 400);
}

/** Ledger inputs for the engine: confirmed expenses + counting payments. */
export function ledger(db: DB, flatId: string): { expenses: LedgerExpense[]; payments: LedgerPayment[] } {
  const shares = all<{ expense_id: string; member_id: string; share_paise: number }>(db, `SELECT s.expense_id, s.member_id, s.share_paise
      FROM expense_shares s JOIN expenses e ON e.id = s.expense_id JOIN accounting_periods p ON p.id = e.period_id
     WHERE p.flat_id = ? AND e.status = 'CONFIRMED'`, flatId);
  const payers = all<{ expense_id: string; member_id: string; paid_paise: number }>(db, `SELECT ep.expense_id, ep.member_id, ep.paid_paise
      FROM expense_payers ep JOIN expenses e ON e.id = ep.expense_id JOIN accounting_periods p ON p.id = e.period_id
     WHERE p.flat_id = ? AND e.status = 'CONFIRMED'`, flatId);
  const byExpense = new Map<string, LedgerExpense & { shares: { memberId: string; amount: number }[]; payers: { memberId: string; amount: number }[] }>();
  const ensure = (id: string) => byExpense.get(id) ?? byExpense.set(id, { shares: [], payers: [] }).get(id)!;
  for (const s of shares) ensure(s.expense_id).shares.push({ memberId: s.member_id, amount: s.share_paise as never });
  for (const p of payers) ensure(p.expense_id).payers.push({ memberId: p.member_id, amount: p.paid_paise as never });
  const payments = all<{ from_member_id: string; to_member_id: string; amount_paise: number }>(db,
    `SELECT p.from_member_id, p.to_member_id, p.amount_paise FROM payments p WHERE p.flat_id = ? AND ${COUNTING_PAYMENT}`, flatId)
    .map((p): LedgerPayment => ({ fromMemberId: p.from_member_id, toMemberId: p.to_member_id, amount: p.amount_paise, kind: 'PAYMENT' }));
  // Until someone has paid a bill, nobody is owed for it: it joins balances when the payer is recorded.
  return { expenses: [...byExpense.values()].filter((e) => e.payers.length > 0), payments };
}

export function balances(db: DB, flatId: string, month: string): BalancesDto {
  const memberIds = all<{ id: string }>(db, 'SELECT id FROM members WHERE flat_id = ? ORDER BY created_at, id', flatId).map((r) => r.id);
  const { expenses, payments } = ledger(db, flatId);
  const net = computeNetBalances(memberIds, expenses, payments);
  const monthly = (sql: string) => new Map(all<{ member_id: string; v: number }>(db, sql, flatId, month).map((r) => [r.member_id, r.v]));
  const resp = monthly(`SELECT s.member_id, SUM(s.share_paise) AS v FROM expense_shares s JOIN expenses e ON e.id = s.expense_id
      JOIN accounting_periods p ON p.id = e.period_id WHERE p.flat_id = ? AND p.year_month = ? AND e.status = 'CONFIRMED' GROUP BY s.member_id`);
  const paidFor = monthly(`SELECT ep.member_id, SUM(ep.paid_paise) AS v FROM expense_payers ep JOIN expenses e ON e.id = ep.expense_id
      JOIN accounting_periods p ON p.id = e.period_id WHERE p.flat_id = ? AND p.year_month = ? AND e.status = 'CONFIRMED' GROUP BY ep.member_id`);
  const pending = new Map(all<{ member_id: string; v: number }>(db, `SELECT from_member_id AS member_id, SUM(amount_paise) AS v FROM payments
      WHERE flat_id = ? AND status = 'PENDING_VERIFICATION' AND kind = 'PAYMENT' GROUP BY from_member_id`, flatId).map((r) => [r.member_id, r.v]));
  return {
    month,
    members: memberIds.map((id) => ({
      memberId: id, net: net.get(id) ?? 0, monthResponsibility: resp.get(id) ?? 0,
      monthPaidForHousehold: paidFor.get(id) ?? 0, pendingVerification: pending.get(id) ?? 0,
    })),
    waiting: all<PaymentRow>(db, "SELECT * FROM payments WHERE flat_id = ? AND status = 'PENDING_VERIFICATION' ORDER BY created_at", flatId)
      .map((p) => ({ id: p.id, fromMemberId: p.from_member_id, toMemberId: p.to_member_id, createdBy: p.created_by, amount: p.amount_paise, paidOn: p.paid_on })),
  };
}

/** An answered or withdrawn request no longer needs the receiver's attention. */
function closeRequest(db: DB, p: PaymentRow) {
  const r = run(db, "UPDATE notifications SET read_at = ? WHERE payment_id = ? AND kind = 'PAYMENT_REQUEST' AND read_at IS NULL", nowIso(), p.id);
  if (r.changes) recordChange(db, 'notification', p.id, 2, 'UPSERT', p.to_member_id);
}

export function registerPaymentRoutes(app: FastifyInstance, db: DB) {
  app.get('/api/v1/payments', async (req) => {
    const actor = requireActor(req);
    const q = z.object({ month: yearMonth.optional(), memberId: z.string().uuid().optional() }).parse(req.query);
    const where = ['flat_id = ?'];
    const params: string[] = [actor.flatId];
    if (q.month) { where.push("substr(paid_on, 1, 7) = ?"); params.push(q.month); }
    if (q.memberId) { where.push('(from_member_id = ? OR to_member_id = ?)'); params.push(q.memberId, q.memberId); }
    return all<PaymentRow>(db, `SELECT * FROM payments WHERE ${where.join(' AND ')} ORDER BY paid_on DESC, created_at DESC`, ...params).map((r) => toDto(db, r));
  });

  app.get('/api/v1/payments/:id', async (req) => {
    const actor = requireActor(req);
    const { id } = req.params as { id: string };
    if (!get(db, 'SELECT 1 AS x FROM payments WHERE id = ? AND flat_id = ?', id, actor.flatId)) throw notFound('Payment');
    return paymentDto(db, id);
  });

  app.post('/api/v1/payments', async (req, reply) => {
    const actor = requireActor(req);
    const body = createPaymentRequest.parse(req.body);
    // Idempotency: a retried submission returns the original payment instead of creating a second one.
    const existing = get<{ id: string; created_by: string }>(db, 'SELECT id, created_by FROM payments WHERE idempotency_key = ?', body.idempotencyKey);
    if (existing) {
      if (existing.created_by !== actor.memberId) throw new AppError('CONFLICT', 'Idempotency key already used', 409);
      return reply.status(200).send({ ...paymentDto(db, existing.id), duplicateRequest: true });
    }
    if (actor.role !== 'ADMIN' && body.fromMemberId !== actor.memberId && body.toMemberId !== actor.memberId) {
      throw new AppError('FORBIDDEN', 'You can only record payments you made or received', 403);
    }
    const id = newId();
    const dto = tx(db, () => {
      assertMember(db, actor, body.fromMemberId);
      assertMember(db, actor, body.toMemberId);
      // Only the receiver can say the money arrived, so everyone else's entry waits for them. Admins too.
      const verified = actor.memberId === body.toMemberId;
      const receiver = get<{ active: number; display_name: string }>(db, 'SELECT active, display_name FROM members WHERE id = ?', body.toMemberId)!;
      if (!verified && !receiver.active) {
        throw new AppError('VALIDATION', `${receiver.display_name} has left the flat and cannot approve this. An admin can make them active again first.`, 400);
      }
      const now = nowIso();
      run(db, `INSERT INTO payments (id, flat_id, from_member_id, to_member_id, amount_paise, paid_on, method, reference, notes, kind, status,
                 idempotency_key, created_by, created_at, verified_by, verified_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id, actor.flatId, body.fromMemberId, body.toMemberId, body.amount, body.paidOn, body.method, body.reference ?? null, body.notes ?? null,
        'PAYMENT', verified ? 'VERIFIED' : 'PENDING_VERIFICATION', body.idempotencyKey, actor.memberId, now,
        verified ? actor.memberId : null, verified ? now : null);
      if (verified) allocateOutstanding(db, body.fromMemberId);
      else notify(db, body.toMemberId, 'PAYMENT_REQUEST', id);
      const dup = get<{ id: string }>(db, `SELECT id FROM payments WHERE id != ? AND flat_id = ? AND kind = 'PAYMENT' AND status != 'REJECTED'
          AND from_member_id = ? AND to_member_id = ? AND amount_paise = ? AND paid_on = ? AND COALESCE(reference,'') = COALESCE(?, '')`,
        id, actor.flatId, body.fromMemberId, body.toMemberId, body.amount, body.paidOn, body.reference ?? null);
      const d = paymentDto(db, id);
      audit(db, actor, 'create', 'payment', id, undefined, d);
      recordChange(db, 'payment', id, 1);
      return { ...d, possibleDuplicateOf: dup?.id ?? null };
    });
    return reply.status(201).send(dto);
  });

  app.post('/api/v1/payments/:id/verify', async (req) => {
    const actor = requireActor(req);
    const { id } = req.params as { id: string };
    const { decision } = verifyPaymentRequest.parse(req.body);
    tx(db, () => {
      const p = get<PaymentRow>(db, 'SELECT * FROM payments WHERE id = ?', id);
      if (!p || p.flat_id !== actor.flatId) throw notFound('Payment');
      if (actor.memberId !== p.to_member_id) throw new AppError('FORBIDDEN', 'Only the person who received the money can approve this', 403);
      // A repeated tap with the same answer changes nothing and counts once.
      if (p.status === decision && !isCancelled(p)) return;
      if (p.status !== 'PENDING_VERIFICATION') throw new AppError('CONFLICT', 'This payment was already reviewed', 409);
      run(db, 'UPDATE payments SET status = ?, verified_by = ?, verified_at = ? WHERE id = ?', decision, actor.memberId, nowIso(), id);
      if (decision === 'VERIFIED') allocateOutstanding(db, p.from_member_id);
      audit(db, actor, decision === 'VERIFIED' ? 'verify' : 'reject', 'payment', id, { status: p.status }, { status: decision });
      recordChange(db, 'payment', id, 2);
      closeRequest(db, p);
      for (const m of new Set([p.from_member_id, p.created_by])) if (m !== actor.memberId) notify(db, m, decision === 'VERIFIED' ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED', id);
    });
    return paymentDto(db, id);
  });

  // Whoever recorded or made a payment can withdraw it until the receiver answers, so it never waits forever.
  app.post('/api/v1/payments/:id/cancel', async (req) => {
    const actor = requireActor(req);
    const { id } = req.params as { id: string };
    tx(db, () => {
      const p = get<PaymentRow>(db, 'SELECT * FROM payments WHERE id = ?', id);
      if (!p || p.flat_id !== actor.flatId) throw notFound('Payment');
      if (actor.memberId === p.to_member_id || (actor.memberId !== p.created_by && actor.memberId !== p.from_member_id)) {
        throw new AppError('FORBIDDEN', 'Only the person who recorded or made this payment can cancel it', 403);
      }
      if (isCancelled(p)) return;
      if (p.status !== 'PENDING_VERIFICATION') throw new AppError('CONFLICT', 'This payment was already reviewed', 409);
      run(db, "UPDATE payments SET status = 'REJECTED', verified_by = ?, verified_at = ? WHERE id = ?", actor.memberId, nowIso(), id);
      audit(db, actor, 'cancel', 'payment', id, { status: p.status }, { status: 'REJECTED', cancelled: true });
      recordChange(db, 'payment', id, 2);
      closeRequest(db, p);
    });
    return paymentDto(db, id);
  });

  // Corrections never edit a payment: an admin records a reversal entry instead.
  app.post('/api/v1/payments/:id/reverse', async (req, reply) => {
    const actor = requireAdmin(req);
    const { id } = req.params as { id: string };
    const body = reversePaymentRequest.parse(req.body);
    const existing = get<{ id: string }>(db, 'SELECT id FROM payments WHERE idempotency_key = ?', body.idempotencyKey);
    if (existing) return reply.status(200).send(paymentDto(db, existing.id));
    const rid = newId();
    tx(db, () => {
      const p = get<PaymentRow>(db, 'SELECT * FROM payments WHERE id = ?', id);
      if (!p || p.flat_id !== actor.flatId) throw notFound('Payment');
      if (p.kind !== 'PAYMENT' || p.status !== 'VERIFIED') throw new AppError('VALIDATION', 'Only verified payments can be reversed', 400);
      if (get(db, 'SELECT 1 AS x FROM payments WHERE reverses_payment_id = ?', id)) throw new AppError('CONFLICT', 'This payment was already reversed', 409);
      const now = nowIso();
      const before = paymentDto(db, id);
      run(db, `INSERT INTO payments (id, flat_id, from_member_id, to_member_id, amount_paise, paid_on, method, reference, notes, kind, reverses_payment_id,
                 status, idempotency_key, created_by, created_at, verified_by, verified_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        rid, actor.flatId, p.from_member_id, p.to_member_id, p.amount_paise, now.slice(0, 10), p.method, p.reference, body.reason,
        'REVERSAL', id, 'VERIFIED', body.idempotencyKey, actor.memberId, now, actor.memberId, now);
      // The reversed payment no longer covers anything: free its shares, then let the member's other payments cover them.
      run(db, 'DELETE FROM payment_allocations WHERE payment_id = ?', id);
      allocateOutstanding(db, p.from_member_id);
      audit(db, actor, 'reverse', 'payment', id, before, { reversalId: rid, reason: body.reason });
      recordChange(db, 'payment', rid, 1);
    });
    return reply.status(201).send(paymentDto(db, rid));
  });

  app.get('/api/v1/balances', async (req) => {
    const actor = requireActor(req);
    const { month } = z.object({ month: yearMonth }).parse(req.query);
    return balances(db, actor.flatId, month);
  });

  app.get('/api/v1/audit', async (req) => {
    const actor = requireAdmin(req);
    const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(500).default(100) }).parse(req.query);
    return all(db, `SELECT a.id, a.actor_member_id AS actorMemberId, a.action, a.entity, a.entity_id AS entityId, a.at
                      FROM audit_logs a LEFT JOIN members m ON m.id = a.actor_member_id
                     WHERE a.actor_member_id IS NULL OR m.flat_id = ? ORDER BY a.at DESC, a.rowid DESC LIMIT ?`, actor.flatId, limit);
  });

}
