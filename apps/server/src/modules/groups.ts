import type { FastifyInstance } from 'fastify';
import { computeNetBalances, computeShares, formatRupees, paise, validatePayers } from '@flatmate/financial-engine';
import {
  createGroupRequest, createPaymentRequest, groupExpenseRequest, updateGroupExpenseRequest, updateGroupRequest, verifyPaymentRequest,
  type GroupActivityDto, type GroupCategory, type GroupDto, type GroupExpenseDto, type GroupReportDto, type PaymentDto, type PaymentMethod,
} from '@flatmate/shared';
import { z } from 'zod';
import { all, get, run, tx, type DB } from '../database/db';
import { AppError } from '../errors';
import { notFound, recordChange, requireActor, versionConflict, type Actor } from '../core/context';
import { notify } from '../core/notify';
import { newId, nowIso } from '../utils';
import { csvCell } from './reports';

/**
 * Groups for trips, movies and dinners. Their money is kept in separate tables and never offset
 * against the flat's. Every route starts with `loadGroup`, which only finds groups the signed-in
 * member belongs to: anyone else, flat admins included, gets "not found". Inside a group its owner
 * manages it; being a flat admin gives nothing extra.
 */

interface GroupRow { id: string; flat_id: string; name: string; kind: GroupDto['kind']; owner_member_id: string; status: 'OPEN' | 'CLOSED'; created_at: string; closed_at: string | null; version: number }
interface PayRow {
  id: string; group_id: string; from_member_id: string; to_member_id: string; amount_paise: number; paid_on: string; method: PaymentMethod;
  reference: string | null; notes: string | null; status: PaymentDto['status']; created_by: string; created_at: string; verified_by: string | null; verified_at: string | null;
}

const isCancelled = (p: PayRow) => p.status === 'REJECTED' && p.verified_by !== p.to_member_id;
const memberIds = (db: DB, groupId: string) =>
  all<{ member_id: string }>(db, 'SELECT member_id FROM group_members WHERE group_id = ? ORDER BY joined_at, rowid', groupId).map((r) => r.member_id);

/** The only way into a group. Not a member (whatever their flat role): the group does not exist for them. */
function loadGroup(db: DB, actor: Actor, id: string): GroupRow {
  const g = get<GroupRow>(db, `SELECT g.* FROM groups g JOIN group_members gm ON gm.group_id = g.id AND gm.member_id = ? WHERE g.id = ? AND g.flat_id = ?`,
    actor.memberId, id, actor.flatId);
  if (!g) throw notFound('Group');
  return g;
}
const requireOpen = (g: GroupRow) => { if (g.status === 'CLOSED') throw new AppError('CONFLICT', 'This group is closed. It can be read but not changed.', 409); };
const requireOwner = (g: GroupRow, actor: Actor) => { if (g.owner_member_id !== actor.memberId) throw new AppError('FORBIDDEN', 'Only the person who manages this group can do that', 403); };
function requireInGroup(db: DB, groupId: string, ids: Iterable<string>) {
  const set = new Set(memberIds(db, groupId));
  for (const id of ids) if (!set.has(id)) throw new AppError('VALIDATION', 'Everyone involved must be in this group', 400);
}

/** Change-feed entries go only to the group's members, so nobody else's device learns the group exists. */
function changed(db: DB, groupId: string, entity: string, recordId: string, version: number, extra: string[] = []) {
  for (const m of new Set([...memberIds(db, groupId), ...extra])) recordChange(db, entity, recordId, version, 'UPSERT', m);
}
function activity(db: DB, groupId: string, actor: Actor | null, action: string, entityId: string | null, detail?: unknown) {
  run(db, 'INSERT INTO group_activity (id, group_id, actor_member_id, action, entity_id, detail, at) VALUES (?,?,?,?,?,?,?)',
    newId(), groupId, actor?.memberId ?? null, action, entityId, detail === undefined ? null : JSON.stringify(detail), nowIso());
}

function nets(db: DB, groupId: string): Map<string, number> {
  const ids = memberIds(db, groupId);
  const expenses = all<{ id: string }>(db, "SELECT id FROM group_expenses WHERE group_id = ? AND status = 'CONFIRMED'", groupId).map((e) => ({
    shares: all<{ memberId: string; amount: number }>(db, 'SELECT member_id AS memberId, share_paise AS amount FROM group_expense_shares WHERE expense_id = ?', e.id) as never,
    payers: all<{ memberId: string; amount: number }>(db, 'SELECT member_id AS memberId, paid_paise AS amount FROM group_expense_payers WHERE expense_id = ?', e.id) as never,
  }));
  const payments = all<{ fromMemberId: string; toMemberId: string; amount: number }>(db,
    "SELECT from_member_id AS fromMemberId, to_member_id AS toMemberId, amount_paise AS amount FROM group_payments WHERE group_id = ? AND status = 'VERIFIED'", groupId)
    .map((p) => ({ ...p, kind: 'PAYMENT' as const }));
  return computeNetBalances(ids, expenses, payments);
}

function groupDto(db: DB, g: GroupRow): GroupDto {
  const net = nets(db, g.id);
  const pending = all<PayRow>(db, "SELECT * FROM group_payments WHERE group_id = ? AND status = 'PENDING_VERIFICATION' ORDER BY created_at", g.id);
  const totals = get<{ total: number; n: number }>(db, "SELECT COALESCE(SUM(total_paise), 0) AS total, COUNT(*) AS n FROM group_expenses WHERE group_id = ? AND status = 'CONFIRMED'", g.id)!;
  return {
    id: g.id, name: g.name, kind: g.kind, status: g.status, ownerId: g.owner_member_id, createdAt: g.created_at, closedAt: g.closed_at, version: g.version,
    members: all<{ member_id: string; joined_at: string }>(db, 'SELECT member_id, joined_at FROM group_members WHERE group_id = ? ORDER BY joined_at, rowid', g.id).map((m) => ({
      memberId: m.member_id, joinedAt: m.joined_at, net: net.get(m.member_id) ?? 0,
      pendingVerification: pending.filter((p) => p.from_member_id === m.member_id).reduce((a, p) => a + p.amount_paise, 0),
    })),
    total: totals.total, expenseCount: totals.n,
    waiting: pending.map((p) => ({ id: p.id, fromMemberId: p.from_member_id, toMemberId: p.to_member_id, createdBy: p.created_by, amount: p.amount_paise, paidOn: p.paid_on })),
  };
}

function expenseDto(db: DB, id: string): GroupExpenseDto {
  const e = get<{ id: string; group_id: string; category: GroupCategory; title: string; notes: string | null; total_paise: number; expense_date: string; allocation_method: string; status: 'CONFIRMED' | 'VOID'; created_by: string; created_at: string; version: number }>(db,
    'SELECT * FROM group_expenses WHERE id = ?', id)!;
  return {
    id: e.id, groupId: e.group_id, categoryId: e.category, title: e.title, description: e.notes, total: e.total_paise, expenseDate: e.expense_date,
    allocationMethod: e.allocation_method, status: e.status, createdBy: e.created_by, createdAt: e.created_at, version: e.version,
    shares: all(db, 'SELECT member_id AS memberId, share_paise AS amount FROM group_expense_shares WHERE expense_id = ? ORDER BY rowid', id),
    payers: all(db, 'SELECT member_id AS memberId, paid_paise AS amount FROM group_expense_payers WHERE expense_id = ? ORDER BY rowid', id),
  };
}

const paymentDto = (p: PayRow): PaymentDto => ({
  id: p.id, fromMemberId: p.from_member_id, toMemberId: p.to_member_id, amount: p.amount_paise, paidOn: p.paid_on, method: p.method, reference: p.reference,
  notes: p.notes, kind: 'PAYMENT', reversesPaymentId: null, reversedBy: null, status: p.status, createdBy: p.created_by, createdAt: p.created_at,
  verifiedBy: p.verified_by, verifiedAt: p.verified_at, allocated: 0, cancelled: isCancelled(p),
});
function loadPayment(db: DB, g: GroupRow, id: string): PayRow {
  const p = get<PayRow>(db, 'SELECT * FROM group_payments WHERE id = ? AND group_id = ?', id, g.id);
  if (!p) throw notFound('Payment');
  return p;
}

function report(db: DB, g: GroupRow): GroupReportDto {
  const net = nets(db, g.id);
  const byCategory = all<{ categoryId: GroupCategory; total: number }>(db,
    "SELECT category AS categoryId, SUM(total_paise) AS total FROM group_expenses WHERE group_id = ? AND status = 'CONFIRMED' GROUP BY category ORDER BY total DESC", g.id);
  const sum = (sql: string) => new Map(all<{ m: string; v: number }>(db, sql, g.id).map((r) => [r.m, r.v]));
  const share = sum("SELECT s.member_id AS m, SUM(s.share_paise) AS v FROM group_expense_shares s JOIN group_expenses e ON e.id = s.expense_id WHERE e.group_id = ? AND e.status = 'CONFIRMED' GROUP BY s.member_id");
  const paid = sum("SELECT p.member_id AS m, SUM(p.paid_paise) AS v FROM group_expense_payers p JOIN group_expenses e ON e.id = p.expense_id WHERE e.group_id = ? AND e.status = 'CONFIRMED' GROUP BY p.member_id");
  return {
    total: byCategory.reduce((a, c) => a + c.total, 0), byCategory,
    members: memberIds(db, g.id).map((m) => ({ memberId: m, share: share.get(m) ?? 0, paidForGroup: paid.get(m) ?? 0, net: net.get(m) ?? 0 })),
  };
}

/** A flatmate leaving the flat stops managing their groups: the longest-standing remaining member takes over. */
export function handOverGroups(db: DB, leavingMemberId: string): void {
  for (const g of all<GroupRow>(db, "SELECT * FROM groups WHERE owner_member_id = ? AND status = 'OPEN'", leavingMemberId)) {
    const next = get<{ member_id: string }>(db, `SELECT gm.member_id FROM group_members gm JOIN members m ON m.id = gm.member_id
        WHERE gm.group_id = ? AND gm.member_id != ? AND m.active = 1 ORDER BY gm.joined_at, gm.rowid LIMIT 1`, g.id, leavingMemberId);
    if (!next) continue;
    run(db, 'UPDATE groups SET owner_member_id = ?, version = version + 1 WHERE id = ?', next.member_id, g.id);
    activity(db, g.id, null, 'owner_changed', next.member_id, { from: leavingMemberId, to: next.member_id });
    changed(db, g.id, 'group', g.id, g.version + 1);
  }
}

const CATEGORY_LABEL: Record<GroupCategory, string> = { FOOD: 'Food & drinks', TRAVEL: 'Travel', STAY: 'Stay', TICKETS: 'Tickets', SHOPPING: 'Shopping', OTHER: 'Other' };

export function registerGroupRoutes(app: FastifyInstance, db: DB): void {
  // Membership is checked before anything else on every route inside a group, so outsiders always get
  // "not found" and never learn more from a validation error.
  app.addHook('preHandler', async (req) => {
    if (req.routeOptions.url?.startsWith('/api/v1/groups/:id')) loadGroup(db, requireActor(req), (req.params as { id: string }).id);
  });

  const isActiveFlatmate = (actor: Actor, id: string) => !!get(db, 'SELECT 1 AS x FROM members WHERE id = ? AND flat_id = ? AND active = 1', id, actor.flatId);

  app.get('/api/v1/groups', async (req) => {
    const actor = requireActor(req);
    return all<GroupRow>(db, `SELECT g.* FROM groups g JOIN group_members gm ON gm.group_id = g.id AND gm.member_id = ? WHERE g.flat_id = ?
        ORDER BY g.status, g.created_at DESC`, actor.memberId, actor.flatId).map((g) => groupDto(db, g));
  });

  app.post('/api/v1/groups', async (req, reply) => {
    const actor = requireActor(req);
    const b = createGroupRequest.parse(req.body);
    const ids = [actor.memberId, ...new Set(b.memberIds.filter((m) => m !== actor.memberId))];
    // Only flatmates can be added: no outsiders and no guest links.
    for (const m of ids) if (!isActiveFlatmate(actor, m)) throw new AppError('VALIDATION', 'Only current flatmates can be added to a group', 400);
    const id = newId();
    tx(db, () => {
      const now = nowIso();
      run(db, 'INSERT INTO groups (id, flat_id, name, kind, owner_member_id, created_by, created_at) VALUES (?,?,?,?,?,?,?)', id, actor.flatId, b.name, b.kind, actor.memberId, actor.memberId, now);
      ids.forEach((m, i) => run(db, 'INSERT INTO group_members (group_id, member_id, joined_at) VALUES (?,?,?)', id, m, new Date(Date.parse(now) + i).toISOString()));
      activity(db, id, actor, 'create', id, { name: b.name, kind: b.kind, members: ids });
      changed(db, id, 'group', id, 1);
    });
    return reply.status(201).send(groupDto(db, loadGroup(db, actor, id)));
  });

  app.get('/api/v1/groups/:id', async (req) => groupDto(db, loadGroup(db, requireActor(req), (req.params as { id: string }).id)));

  app.patch('/api/v1/groups/:id', async (req) => {
    const actor = requireActor(req);
    const b = updateGroupRequest.parse(req.body);
    const g = tx(db, () => {
      const g = loadGroup(db, actor, (req.params as { id: string }).id);
      requireOwner(g, actor); requireOpen(g);
      if (g.version !== b.version) throw versionConflict('group', g.version);
      run(db, 'UPDATE groups SET name = ?, kind = ?, version = version + 1 WHERE id = ?', b.name ?? g.name, b.kind ?? g.kind, g.id);
      activity(db, g.id, actor, 'rename', g.id, { name: b.name, kind: b.kind });
      changed(db, g.id, 'group', g.id, g.version + 1);
      return g;
    });
    return groupDto(db, loadGroup(db, actor, g.id));
  });

  app.post('/api/v1/groups/:id/members', async (req) => {
    const actor = requireActor(req);
    const { memberId } = z.object({ memberId: z.string().uuid() }).parse(req.body);
    const g = tx(db, () => {
      const g = loadGroup(db, actor, (req.params as { id: string }).id);
      requireOwner(g, actor); requireOpen(g);
      if (!isActiveFlatmate(actor, memberId)) throw new AppError('VALIDATION', 'Only current flatmates can be added to a group', 400);
      if (get(db, 'SELECT 1 AS x FROM group_members WHERE group_id = ? AND member_id = ?', g.id, memberId)) throw new AppError('CONFLICT', 'Already in this group', 409);
      run(db, 'INSERT INTO group_members (group_id, member_id, joined_at) VALUES (?,?,?)', g.id, memberId, nowIso());
      activity(db, g.id, actor, 'add_member', memberId);
      changed(db, g.id, 'group', g.id, g.version);
      return g;
    });
    return groupDto(db, loadGroup(db, actor, g.id));
  });

  app.delete('/api/v1/groups/:id/members/:memberId', async (req) => {
    const actor = requireActor(req);
    const { id, memberId } = req.params as { id: string; memberId: string };
    tx(db, () => {
      const g = loadGroup(db, actor, id);
      requireOwner(g, actor); requireOpen(g);
      if (memberId === g.owner_member_id) throw new AppError('VALIDATION', 'The person managing the group cannot be removed', 400);
      if (!get(db, 'SELECT 1 AS x FROM group_members WHERE group_id = ? AND member_id = ?', g.id, memberId)) throw notFound('Member');
      const involved = get(db, `SELECT 1 AS x FROM group_expenses e WHERE e.group_id = ? AND (e.created_by = ?
            OR EXISTS (SELECT 1 FROM group_expense_shares s WHERE s.expense_id = e.id AND s.member_id = ?)
            OR EXISTS (SELECT 1 FROM group_expense_payers p WHERE p.expense_id = e.id AND p.member_id = ?))
          UNION SELECT 1 FROM group_payments WHERE group_id = ? AND (from_member_id = ? OR to_member_id = ? OR created_by = ?) LIMIT 1`,
        g.id, memberId, memberId, memberId, g.id, memberId, memberId, memberId);
      if (involved) throw new AppError('CONFLICT', 'They already have expenses or payments in this group, so they stay', 409);
      // They hear about it once more, so their device drops the group.
      changed(db, g.id, 'group', g.id, g.version, [memberId]);
      run(db, 'DELETE FROM group_members WHERE group_id = ? AND member_id = ?', g.id, memberId);
      activity(db, g.id, actor, 'remove_member', memberId);
    });
    return groupDto(db, loadGroup(db, actor, id));
  });

  app.post('/api/v1/groups/:id/close', async (req) => {
    const actor = requireActor(req);
    const g = tx(db, () => {
      const g = loadGroup(db, actor, (req.params as { id: string }).id);
      requireOwner(g, actor); requireOpen(g);
      if ([...nets(db, g.id).values()].some((v) => v !== 0)) throw new AppError('CONFLICT', 'Everyone must be settled before the group can close', 409);
      if (get(db, "SELECT 1 AS x FROM group_payments WHERE group_id = ? AND status = 'PENDING_VERIFICATION'", g.id)) throw new AppError('CONFLICT', 'Some payments are still waiting for approval', 409);
      run(db, "UPDATE groups SET status = 'CLOSED', closed_at = ?, version = version + 1 WHERE id = ?", nowIso(), g.id);
      activity(db, g.id, actor, 'close', g.id);
      changed(db, g.id, 'group', g.id, g.version + 1);
      return g;
    });
    return groupDto(db, loadGroup(db, actor, g.id));
  });

  // ---- Expenses ----
  app.get('/api/v1/groups/:id/expenses', async (req) => {
    const g = loadGroup(db, requireActor(req), (req.params as { id: string }).id);
    const { includeVoid } = z.object({ includeVoid: z.coerce.boolean().optional() }).parse(req.query);
    return all<{ id: string }>(db, `SELECT id FROM group_expenses WHERE group_id = ? ${includeVoid ? '' : "AND status != 'VOID'"} ORDER BY expense_date DESC, created_at DESC`, g.id)
      .map((e) => expenseDto(db, e.id));
  });

  const writeSplit = (expenseId: string, shares: { memberId: string; amount: number }[], payers: { memberId: string; amount: number }[]) => {
    run(db, 'DELETE FROM group_expense_shares WHERE expense_id = ?', expenseId);
    run(db, 'DELETE FROM group_expense_payers WHERE expense_id = ?', expenseId);
    for (const s of shares) run(db, 'INSERT INTO group_expense_shares (expense_id, member_id, share_paise) VALUES (?,?,?)', expenseId, s.memberId, s.amount);
    for (const p of payers) run(db, 'INSERT INTO group_expense_payers (expense_id, member_id, paid_paise) VALUES (?,?,?)', expenseId, p.memberId, p.amount);
  };

  app.post('/api/v1/groups/:id/expenses', async (req, reply) => {
    const actor = requireActor(req);
    const b = groupExpenseRequest.parse(req.body);
    const total = paise(b.total);
    const shares = computeShares(total, b.split);
    const payers = validatePayers(total, b.payers);
    const id = tx(db, () => {
      const g = loadGroup(db, actor, (req.params as { id: string }).id);
      requireOpen(g);
      if (b.idempotencyKey) {
        const seen = get<{ id: string; group_id: string; created_by: string }>(db, 'SELECT id, group_id, created_by FROM group_expenses WHERE idempotency_key = ?', b.idempotencyKey);
        if (seen) { if (seen.group_id !== g.id || seen.created_by !== actor.memberId) throw new AppError('CONFLICT', 'Idempotency key already used', 409); return seen.id; }
      }
      requireInGroup(db, g.id, [...shares, ...payers].map((s) => s.memberId));
      const id = newId(); const now = nowIso();
      run(db, `INSERT INTO group_expenses (id, group_id, category, title, notes, total_paise, expense_date, allocation_method, allocation_input, status, idempotency_key, created_by, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, g.id, b.categoryId, b.title, b.description ?? null, total, b.expenseDate, b.split.method, JSON.stringify(b.split), 'CONFIRMED', b.idempotencyKey ?? null, actor.memberId, now, now);
      writeSplit(id, shares, payers);
      activity(db, g.id, actor, 'add_expense', id, { title: b.title, total });
      changed(db, g.id, 'group_expense', id, 1);
      return id;
    });
    return reply.status(201).send(expenseDto(db, id));
  });

  /** The person who added an expense, or whoever manages the group, can change or void it. */
  const loadEditable = (actor: Actor, gid: string, eid: string) => {
    const g = loadGroup(db, actor, gid);
    requireOpen(g);
    const e = get<{ id: string; created_by: string; status: string; version: number }>(db, 'SELECT id, created_by, status, version FROM group_expenses WHERE id = ? AND group_id = ?', eid, g.id);
    if (!e) throw notFound('Expense');
    if (e.created_by !== actor.memberId && g.owner_member_id !== actor.memberId) throw new AppError('FORBIDDEN', 'Only whoever added this, or manages the group, can change it', 403);
    if (e.status === 'VOID') throw new AppError('VALIDATION', 'This expense was voided', 400);
    return { g, e };
  };

  app.put('/api/v1/groups/:id/expenses/:eid', async (req) => {
    const actor = requireActor(req);
    const { id, eid } = req.params as { id: string; eid: string };
    const b = updateGroupExpenseRequest.parse(req.body);
    const total = paise(b.total);
    const shares = computeShares(total, b.split);
    const payers = validatePayers(total, b.payers);
    tx(db, () => {
      const { g, e } = loadEditable(actor, id, eid);
      if (e.version !== b.version) throw versionConflict('expense', e.version);
      requireInGroup(db, g.id, [...shares, ...payers].map((s) => s.memberId));
      run(db, `UPDATE group_expenses SET category = ?, title = ?, notes = ?, total_paise = ?, expense_date = ?, allocation_method = ?, allocation_input = ?, version = version + 1, updated_at = ? WHERE id = ?`,
        b.categoryId, b.title, b.description ?? null, total, b.expenseDate, b.split.method, JSON.stringify(b.split), nowIso(), eid);
      writeSplit(eid, shares, payers);
      activity(db, g.id, actor, 'edit_expense', eid, { title: b.title, total });
      changed(db, g.id, 'group_expense', eid, e.version + 1);
    });
    return expenseDto(db, eid);
  });

  app.post('/api/v1/groups/:id/expenses/:eid/void', async (req) => {
    const actor = requireActor(req);
    const { id, eid } = req.params as { id: string; eid: string };
    const { version, reason } = z.object({ version: z.number().int().positive(), reason: z.string().trim().min(1).max(300) }).parse(req.body);
    tx(db, () => {
      const { g, e } = loadEditable(actor, id, eid);
      if (e.version !== version) throw versionConflict('expense', e.version);
      run(db, "UPDATE group_expenses SET status = 'VOID', version = version + 1, updated_at = ? WHERE id = ?", nowIso(), eid);
      activity(db, g.id, actor, 'void_expense', eid, { reason });
      changed(db, g.id, 'group_expense', eid, e.version + 1);
    });
    return expenseDto(db, eid);
  });

  // ---- Payments: the same approval flow as the flat's ----
  app.get('/api/v1/groups/:id/payments', async (req) => {
    const g = loadGroup(db, requireActor(req), (req.params as { id: string }).id);
    return all<PayRow>(db, 'SELECT * FROM group_payments WHERE group_id = ? ORDER BY paid_on DESC, created_at DESC', g.id).map(paymentDto);
  });

  app.get('/api/v1/groups/:id/payments/:pid', async (req) => {
    const { id, pid } = req.params as { id: string; pid: string };
    return paymentDto(loadPayment(db, loadGroup(db, requireActor(req), id), pid));
  });

  app.post('/api/v1/groups/:id/payments', async (req, reply) => {
    const actor = requireActor(req);
    const b = createPaymentRequest.parse(req.body);
    const out = tx(db, () => {
      const g = loadGroup(db, actor, (req.params as { id: string }).id);
      const seen = get<PayRow>(db, 'SELECT * FROM group_payments WHERE idempotency_key = ?', b.idempotencyKey);
      if (seen) { if (seen.group_id !== g.id || seen.created_by !== actor.memberId) throw new AppError('CONFLICT', 'Idempotency key already used', 409); return { status: 200, dto: paymentDto(seen) }; }
      requireOpen(g);
      requireInGroup(db, g.id, [b.fromMemberId, b.toMemberId]);
      if (actor.memberId !== b.fromMemberId && actor.memberId !== b.toMemberId && actor.memberId !== g.owner_member_id) {
        throw new AppError('FORBIDDEN', 'You can only record payments you made or received', 403);
      }
      const verified = actor.memberId === b.toMemberId;
      if (!verified && !isActiveFlatmate(actor, b.toMemberId)) throw new AppError('VALIDATION', 'They have left the flat and cannot approve this', 400);
      const id = newId(); const now = nowIso();
      run(db, `INSERT INTO group_payments (id, group_id, from_member_id, to_member_id, amount_paise, paid_on, method, reference, notes, status, idempotency_key, created_by, created_at, verified_by, verified_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, g.id, b.fromMemberId, b.toMemberId, b.amount, b.paidOn, b.method, b.reference ?? null, b.notes ?? null,
        verified ? 'VERIFIED' : 'PENDING_VERIFICATION', b.idempotencyKey, actor.memberId, now, verified ? actor.memberId : null, verified ? now : null);
      if (!verified) notify(db, b.toMemberId, 'PAYMENT_REQUEST', { groupPayment: id });
      activity(db, g.id, actor, 'record_payment', id, { amount: b.amount, from: b.fromMemberId, to: b.toMemberId });
      changed(db, g.id, 'group_payment', id, 1);
      return { status: 201, dto: paymentDto(get<PayRow>(db, 'SELECT * FROM group_payments WHERE id = ?', id)!) };
    });
    return reply.status(out.status).send(out.dto);
  });

  const closeRequest = (p: PayRow) => {
    const r = run(db, "UPDATE notifications SET read_at = ? WHERE group_payment_id = ? AND kind = 'PAYMENT_REQUEST' AND read_at IS NULL", nowIso(), p.id);
    if (r.changes) recordChange(db, 'notification', p.id, 2, 'UPSERT', p.to_member_id);
  };

  app.post('/api/v1/groups/:id/payments/:pid/verify', async (req) => {
    const actor = requireActor(req);
    const { id, pid } = req.params as { id: string; pid: string };
    const { decision } = verifyPaymentRequest.parse(req.body);
    const dto = tx(db, () => {
      const g = loadGroup(db, actor, id);
      const p = loadPayment(db, g, pid);
      if (actor.memberId !== p.to_member_id) throw new AppError('FORBIDDEN', 'Only the person who received the money can approve this', 403);
      if (p.status === decision && !isCancelled(p)) return paymentDto(p);
      if (p.status !== 'PENDING_VERIFICATION') throw new AppError('CONFLICT', 'This payment was already reviewed', 409);
      run(db, 'UPDATE group_payments SET status = ?, verified_by = ?, verified_at = ? WHERE id = ?', decision, actor.memberId, nowIso(), pid);
      closeRequest(p);
      for (const m of new Set([p.from_member_id, p.created_by])) if (m !== actor.memberId) notify(db, m, decision === 'VERIFIED' ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED', { groupPayment: pid });
      activity(db, g.id, actor, decision === 'VERIFIED' ? 'approve_payment' : 'reject_payment', pid);
      changed(db, g.id, 'group_payment', pid, 2);
      return paymentDto(loadPayment(db, g, pid));
    });
    return dto;
  });

  app.post('/api/v1/groups/:id/payments/:pid/cancel', async (req) => {
    const actor = requireActor(req);
    const { id, pid } = req.params as { id: string; pid: string };
    return tx(db, () => {
      const g = loadGroup(db, actor, id);
      const p = loadPayment(db, g, pid);
      if (actor.memberId === p.to_member_id || (actor.memberId !== p.created_by && actor.memberId !== p.from_member_id)) {
        throw new AppError('FORBIDDEN', 'Only the person who recorded or made this payment can cancel it', 403);
      }
      if (isCancelled(p)) return paymentDto(p);
      if (p.status !== 'PENDING_VERIFICATION') throw new AppError('CONFLICT', 'This payment was already reviewed', 409);
      run(db, "UPDATE group_payments SET status = 'REJECTED', verified_by = ?, verified_at = ? WHERE id = ?", actor.memberId, nowIso(), pid);
      closeRequest(p);
      activity(db, g.id, actor, 'cancel_payment', pid);
      changed(db, g.id, 'group_payment', pid, 2);
      return paymentDto(loadPayment(db, g, pid));
    });
  });

  // ---- Reports, export and activity: this group's own, never mixed with the flat's ----
  app.get('/api/v1/groups/:id/report', async (req) => report(db, loadGroup(db, requireActor(req), (req.params as { id: string }).id)));

  app.get('/api/v1/groups/:id/export.csv', async (req, reply) => {
    const g = loadGroup(db, requireActor(req), (req.params as { id: string }).id);
    const names = new Map(all<{ id: string; name: string }>(db, 'SELECT m.id, m.display_name AS name FROM members m JOIN group_members gm ON gm.member_id = m.id WHERE gm.group_id = ? ORDER BY gm.joined_at', g.id).map((m) => [m.id, m.name]));
    const head = ['Date', 'Title', 'Category', 'Status', 'Total (INR)', 'Paid by', ...[...names.values()].map((n) => `${n} share`)];
    const rows = all<{ id: string }>(db, 'SELECT id FROM group_expenses WHERE group_id = ? ORDER BY expense_date, created_at', g.id).map((x) => {
      const e = expenseDto(db, x.id);
      const share = new Map(e.shares.map((s) => [s.memberId, s.amount]));
      return [e.expenseDate, e.title, CATEGORY_LABEL[e.categoryId], e.status, (e.total / 100).toFixed(2),
        e.payers.map((p) => `${names.get(p.memberId) ?? 'Former member'} ${formatRupees(p.amount)}`).join('; '),
        ...[...names.keys()].map((m) => (share.has(m) ? (share.get(m)! / 100).toFixed(2) : ''))];
    });
    const file = g.name.replace(/[^a-zA-Z0-9-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'group';
    return reply.header('Content-Type', 'text/csv; charset=utf-8').header('Content-Disposition', `attachment; filename="flatmate-group-${file}.csv"`)
      .send('﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n');
  });

  app.get('/api/v1/groups/:id/activity', async (req): Promise<GroupActivityDto[]> => {
    const g = loadGroup(db, requireActor(req), (req.params as { id: string }).id);
    return all<GroupActivityDto>(db, 'SELECT id, actor_member_id AS actorMemberId, action, entity_id AS entityId, at FROM group_activity WHERE group_id = ? ORDER BY at DESC, rowid DESC LIMIT 200', g.id);
  });
}
