import type { FastifyInstance } from 'fastify';
import { computeShares, paise, validatePayers, type Share } from '@flatmate/financial-engine';
import {
  createCategoryRequest, createExpenseRequest, updateExpenseRequest, voidExpenseRequest, yearMonth,
  type CategoryDto, type ExpenseDto,
} from '@flatmate/shared';
import { z } from 'zod';
import { all, get, run, tx, type DB } from '../database/db';
import { AppError } from '../errors';
import { audit, notFound, recordChange, requireActor, requireAdmin, versionConflict, type Actor } from '../core/context';
import { openPeriodId, yearMonthOf } from '../core/periods';
import { newId, nowIso } from '../utils';
import { allocateOutstanding, releaseAllocations, sharePaid } from '../core/ledger';

interface ExpenseRow {
  id: string; year_month: string; period_status: string; category_id: string; source: ExpenseDto['source']; title: string;
  description: string | null; notes: string | null; total_paise: number; expense_date: string; billing_from: string | null;
  billing_to: string | null; due_date: string | null; allocation_method: string; status: ExpenseDto['status']; created_by: string;
  version: number; created_at: string; updated_at: string; flat_id: string;
}
const SELECT = `SELECT e.*, p.year_month, p.status AS period_status, p.flat_id FROM expenses e JOIN accounting_periods p ON p.id = e.period_id`;

export function expenseDto(db: DB, id: string): ExpenseDto {
  const r = get<ExpenseRow>(db, `${SELECT} WHERE e.id = ?`, id);
  if (!r) throw notFound('Expense');
  return toDto(db, r);
}

/** Confirmed and draft expenses of a flat for months from..to (inclusive), oldest first. VOID excluded. */
export function expensesInRange(db: DB, flatId: string, from: string, to: string): ExpenseDto[] {
  return all<ExpenseRow>(db, `${SELECT} WHERE p.flat_id = ? AND p.year_month BETWEEN ? AND ? AND e.status != 'VOID' ORDER BY e.expense_date, e.created_at`, flatId, from, to)
    .map((r) => toDto(db, r));
}

function toDto(db: DB, r: ExpenseRow): ExpenseDto {
  return {
    id: r.id, periodYm: r.year_month, categoryId: r.category_id, source: r.source, title: r.title, description: r.description,
    notes: r.notes, total: r.total_paise, expenseDate: r.expense_date, billingFrom: r.billing_from, billingTo: r.billing_to,
    dueDate: r.due_date, allocationMethod: r.allocation_method, status: r.status, createdBy: r.created_by, version: r.version,
    createdAt: r.created_at, updatedAt: r.updated_at,
    shares: all<{ id: string; member_id: string; share_paise: number }>(db, 'SELECT id, member_id, share_paise FROM expense_shares WHERE expense_id = ? ORDER BY rowid', r.id)
      .map((s) => ({ memberId: s.member_id, amount: s.share_paise, paid: r.status === 'CONFIRMED' ? sharePaid(db, s.id) : 0 })),
    payers: all<{ member_id: string; paid_paise: number }>(db, 'SELECT member_id, paid_paise FROM expense_payers WHERE expense_id = ? ORDER BY rowid', r.id)
      .map((s) => ({ memberId: s.member_id, amount: s.paid_paise })),
  };
}

function assertMembersInFlat(db: DB, flatId: string, ids: string[]) {
  for (const id of new Set(ids)) {
    const m = get<{ flat_id: string }>(db, 'SELECT flat_id FROM members WHERE id = ?', id);
    if (!m || m.flat_id !== flatId) throw new AppError('VALIDATION', `Unknown member ${id}`, 400);
  }
}

/** Rent and Rentomojo bills are generated ahead of payment, so they may have no payer yet. */
const isGenerated = (source: ExpenseDto['source']) => source === 'RENT' || source === 'RENTOMOJO';

/** Persist shares + payers (none = not paid yet). Engine guarantees exact totals; DB re-checks as a second line of defence. */
export function writeAllocation(db: DB, expenseId: string, total: number, shares: Share[], payers: Share[]) {
  const affected = releaseAllocations(db, expenseId);
  run(db, 'DELETE FROM expense_shares WHERE expense_id = ?', expenseId);
  run(db, 'DELETE FROM expense_payers WHERE expense_id = ?', expenseId);
  for (const s of shares) run(db, 'INSERT INTO expense_shares (id, expense_id, member_id, share_paise) VALUES (?,?,?,?)', newId(), expenseId, s.memberId, s.amount);
  for (const p of payers) run(db, 'INSERT INTO expense_payers (expense_id, member_id, paid_paise) VALUES (?,?,?)', expenseId, p.memberId, p.amount);
  const chk = get<{ s: number; p: number }>(db,
    `SELECT (SELECT COALESCE(SUM(share_paise),0) FROM expense_shares WHERE expense_id = ?) AS s,
            (SELECT COALESCE(SUM(paid_paise),0) FROM expense_payers WHERE expense_id = ?) AS p`, expenseId, expenseId)!;
  if (chk.s !== total || chk.p !== (payers.length ? total : 0)) throw new AppError('INTERNAL', 'Allocation integrity check failed', 500);
  for (const m of new Set([...affected, ...shares.map((s) => s.memberId)])) allocateOutstanding(db, m);
}

function snapshot(db: DB, actor: Actor, dto: ExpenseDto, reason: string | null) {
  run(db, 'INSERT INTO expense_revisions (id, expense_id, version, snapshot, changed_by, reason, created_at) VALUES (?,?,?,?,?,?,?)',
    newId(), dto.id, dto.version, JSON.stringify(dto), actor.memberId, reason, nowIso());
}

function canEdit(actor: Actor, e: ExpenseDto) {
  if (actor.role === 'ADMIN') return;
  if (e.source === 'EXTRA' && e.createdBy === actor.memberId) return;
  throw new AppError('FORBIDDEN', 'Only an admin or the creator of an extra expense can change it', 403);
}

function categoryFor(db: DB, flatId: string, categoryId: string, source: 'SHARED' | 'EXTRA') {
  const c = get<{ flat_id: string; kind: string; archived: number }>(db, 'SELECT flat_id, kind, archived FROM expense_categories WHERE id = ?', categoryId);
  if (!c || c.flat_id !== flatId || c.archived) throw new AppError('VALIDATION', 'Unknown category', 400);
  if (c.kind === 'RENT' || c.kind === 'RENTOMOJO') throw new AppError('VALIDATION', 'Rent and Rentomojo expenses are generated, not created manually', 400);
  if (source === 'EXTRA' && c.kind !== 'EXTRA') throw new AppError('VALIDATION', 'Pick an extra-expense category', 400);
}

export function registerExpenseRoutes(app: FastifyInstance, db: DB) {
  app.get('/api/v1/categories', async (req) => {
    const actor = requireActor(req);
    return all<{ id: string; name: string; icon: string; kind: CategoryDto['kind']; archived: number }>(db,
      'SELECT id, name, icon, kind, archived FROM expense_categories WHERE flat_id = ? ORDER BY rowid', actor.flatId)
      .map((c): CategoryDto => ({ id: c.id, name: c.name, icon: c.icon, kind: c.kind, archived: !!c.archived }));
  });

  app.post('/api/v1/categories', async (req, reply) => {
    const actor = requireAdmin(req);
    const body = createCategoryRequest.parse(req.body);
    const id = newId();
    tx(db, () => {
      if (get(db, 'SELECT 1 AS x FROM expense_categories WHERE flat_id = ? AND name = ?', actor.flatId, body.name)) {
        throw new AppError('DUPLICATE', 'A category with that name already exists', 409);
      }
      run(db, 'INSERT INTO expense_categories (id, flat_id, name, icon, kind, created_at) VALUES (?,?,?,?,?,?)', id, actor.flatId, body.name, body.icon, body.kind, nowIso());
      audit(db, actor, 'create', 'category', id, undefined, body);
      recordChange(db, 'category', id, 1);
    });
    return reply.status(201).send({ id, ...body, archived: false });
  });

  app.get('/api/v1/expenses', async (req) => {
    const actor = requireActor(req);
    const q = z.object({ month: yearMonth.optional(), source: z.enum(['RENT', 'SHARED', 'RENTOMOJO', 'EXTRA']).optional(), includeVoid: z.coerce.boolean().optional() }).parse(req.query);
    const where = ['p.flat_id = ?'];
    const params: string[] = [actor.flatId];
    if (q.month) { where.push('p.year_month = ?'); params.push(q.month); }
    if (q.source) { where.push('e.source = ?'); params.push(q.source); }
    if (!q.includeVoid) where.push("e.status != 'VOID'");
    return all<ExpenseRow>(db, `${SELECT} WHERE ${where.join(' AND ')} ORDER BY e.expense_date DESC, e.created_at DESC`, ...params).map((r) => toDto(db, r));
  });

  app.get('/api/v1/expenses/:id', async (req) => {
    const actor = requireActor(req);
    const e = expenseDto(db, (req.params as { id: string }).id);
    const flat = get<{ flat_id: string }>(db, 'SELECT p.flat_id FROM expenses e JOIN accounting_periods p ON p.id = e.period_id WHERE e.id = ?', e.id)!;
    if (flat.flat_id !== actor.flatId) throw notFound('Expense');
    return e;
  });

  app.get('/api/v1/expenses/:id/history', async (req) => {
    requireActor(req);
    const { id } = req.params as { id: string };
    return all<{ version: number; snapshot: string; changed_by: string; reason: string | null; created_at: string }>(db,
      'SELECT version, snapshot, changed_by, reason, created_at FROM expense_revisions WHERE expense_id = ? ORDER BY version', id)
      .map((r) => ({ version: r.version, snapshot: JSON.parse(r.snapshot) as ExpenseDto, changedBy: r.changed_by, reason: r.reason, at: r.created_at }));
  });

  app.post('/api/v1/expenses', async (req, reply) => {
    const actor = requireActor(req);
    const body = createExpenseRequest.parse(req.body);
    if (body.source === 'SHARED' && actor.role !== 'ADMIN') throw new AppError('FORBIDDEN', 'Only an admin can add household bills', 403);
    if (body.idempotencyKey) {
      // A replayed create returns the original expense instead of adding a duplicate.
      const existing = get<{ id: string; created_by: string }>(db, 'SELECT id, created_by FROM expenses WHERE idempotency_key = ?', body.idempotencyKey);
      if (existing) {
        if (existing.created_by !== actor.memberId) throw new AppError('CONFLICT', 'Idempotency key already used', 409);
        return reply.status(200).send(expenseDto(db, existing.id));
      }
    }
    const total = paise(body.total);
    const shares = computeShares(total, body.split);
    const payers = validatePayers(total, body.payers);
    const id = newId();
    tx(db, () => {
      categoryFor(db, actor.flatId, body.categoryId, body.source);
      assertMembersInFlat(db, actor.flatId, [...shares, ...payers].map((s) => s.memberId));
      const periodId = openPeriodId(db, actor.flatId, yearMonthOf(body.expenseDate));
      const now = nowIso();
      run(db, `INSERT INTO expenses (id, period_id, category_id, source, title, description, notes, total_paise, expense_date, billing_from, billing_to,
                 due_date, allocation_method, allocation_input, status, created_by, created_at, updated_at, idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id, periodId, body.categoryId, body.source, body.title, body.description ?? null, body.notes ?? null, total, body.expenseDate,
        body.billingFrom ?? null, body.billingTo ?? null, body.dueDate ?? null, body.split.method, JSON.stringify(body.split), 'CONFIRMED', actor.memberId, now, now, body.idempotencyKey ?? null);
      writeAllocation(db, id, total, shares, payers);
      const dto = expenseDto(db, id);
      audit(db, actor, 'create', 'expense', id, undefined, dto);
      recordChange(db, 'expense', id, 1);
    });
    return reply.status(201).send(expenseDto(db, id));
  });

  app.put('/api/v1/expenses/:id', async (req) => {
    const actor = requireActor(req);
    const { id } = req.params as { id: string };
    const body = updateExpenseRequest.parse(req.body);
    const total = paise(body.total);
    const shares = computeShares(total, body.split);
    tx(db, () => {
      const before = expenseDto(db, id);
      const row = get<{ flat_id: string; period_status: string }>(db, 'SELECT p.flat_id, p.status AS period_status FROM expenses e JOIN accounting_periods p ON p.id = e.period_id WHERE e.id = ?', id)!;
      if (row.flat_id !== actor.flatId) throw notFound('Expense');
      canEdit(actor, before);
      const generated = isGenerated(before.source);
      const payers = generated && body.payers.length === 0 ? [] : validatePayers(total, body.payers);
      if (before.status === 'VOID') throw new AppError('VALIDATION', 'This expense was voided', 400);
      if (before.version !== body.version) throw versionConflict('expense', before.version);
      if (row.period_status === 'CLOSED') throw new AppError('PERIOD_CLOSED', `${before.periodYm} is closed`, 409);
      // A generated bill stays in its month and category, and keeps the month it covers.
      if (generated && yearMonthOf(body.expenseDate) !== before.periodYm) throw new AppError('VALIDATION', `Keep the date in ${before.periodYm}. This bill belongs to that month.`, 400);
      if (!generated) categoryFor(db, actor.flatId, body.categoryId, before.source as 'SHARED' | 'EXTRA');
      assertMembersInFlat(db, actor.flatId, [...shares, ...payers].map((s) => s.memberId));
      snapshot(db, actor, before, body.reason ?? null);
      const periodId = openPeriodId(db, actor.flatId, yearMonthOf(body.expenseDate));
      // Recording who paid must not relabel how a generated bill was calculated.
      const amountOf = new Map(before.shares.map((s) => [s.memberId, s.amount]));
      const sameSplit = generated && shares.length === before.shares.length && shares.every((s) => amountOf.get(s.memberId) === s.amount);
      const method = sameSplit ? before.allocationMethod : body.split.method;
      const input = sameSplit ? get<{ v: string }>(db, 'SELECT allocation_input AS v FROM expenses WHERE id = ?', id)!.v : JSON.stringify(body.split);
      run(db, `UPDATE expenses SET period_id = ?, category_id = ?, title = ?, description = ?, notes = ?, total_paise = ?, expense_date = ?,
                 billing_from = ?, billing_to = ?, due_date = ?, allocation_method = ?, allocation_input = ?, version = version + 1, updated_at = ? WHERE id = ?`,
        periodId, generated ? before.categoryId : body.categoryId, body.title, body.description ?? null, body.notes ?? null, total, body.expenseDate,
        generated ? before.billingFrom : body.billingFrom ?? null, generated ? before.billingTo : body.billingTo ?? null, body.dueDate ?? null, method, input, nowIso(), id);
      writeAllocation(db, id, total, shares, payers);
      const after = expenseDto(db, id);
      audit(db, actor, 'update', 'expense', id, before, after);
      recordChange(db, 'expense', id, after.version);
    });
    return expenseDto(db, id);
  });

  // Soft delete. History is kept; balances ignore VOID expenses.
  app.post('/api/v1/expenses/:id/void', async (req) => {
    const actor = requireActor(req);
    const { id } = req.params as { id: string };
    const body = voidExpenseRequest.parse(req.body);
    tx(db, () => {
      const before = expenseDto(db, id);
      const row = get<{ flat_id: string; period_status: string }>(db, 'SELECT p.flat_id, p.status AS period_status FROM expenses e JOIN accounting_periods p ON p.id = e.period_id WHERE e.id = ?', id)!;
      if (row.flat_id !== actor.flatId) throw notFound('Expense');
      canEdit(actor, before);
      if (before.version !== body.version) throw versionConflict('expense', before.version);
      if (row.period_status === 'CLOSED') throw new AppError('PERIOD_CLOSED', `${before.periodYm} is closed`, 409);
      if (before.status === 'VOID') return;
      snapshot(db, actor, before, body.reason);
      run(db, "UPDATE expenses SET status = 'VOID', generation_key = NULL, version = version + 1, updated_at = ? WHERE id = ?", nowIso(), id);
      for (const m of releaseAllocations(db, id)) allocateOutstanding(db, m);
      // Voided rent no longer holds the month's per-member rent rows, so the month can be generated again.
      if (before.source === 'RENT') run(db, 'DELETE FROM member_period_rent WHERE expense_id = ?', id);
      audit(db, actor, 'void', 'expense', id, before, { reason: body.reason });
      recordChange(db, 'expense', id, before.version + 1);
    });
    return expenseDto(db, id);
  });
}
