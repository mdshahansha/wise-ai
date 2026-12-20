import type { FastifyInstance } from 'fastify';
import { allocateEqually, daysInMonth, nextMonth, overlapDays, paise, sum } from '@flatmate/financial-engine';
import {
  confirmRentomojoRequest, createRentomojoItemRequest, rentomojoPriceRequest, returnRentomojoItemRequest, updateRentomojoItemRequest, yearMonth,
  type RentomojoItemDto, type RentomojoMonthDto,
} from '@flatmate/shared';
import { z } from 'zod';
import { all, get, run, tx, type DB } from '../database/db';
import { AppError } from '../errors';
import { audit, notFound, recordChange, requireActor, requireAdmin, versionConflict, type Actor } from '../core/context';
import { allocateOutstanding } from '../core/ledger';
import { formatMonthName } from '../ai/months';
import { advanceDueDate, openPeriodId } from '../core/periods';
import { newId, nowIso } from '../utils';
import { activeMemberIds } from './members';
import { expenseDto, writeAllocation } from './expenses';

interface ItemRow {
  id: string; flat_id: string; name: string; category: RentomojoItemDto['category']; icon: string; description: string | null; deposit_paise: number;
  start_date: string; end_date: string | null; order_ref: string | null; room_id: string | null; notes: string | null; version: number;
}
const today = () => nowIso().slice(0, 10);

export function itemDto(db: DB, id: string): RentomojoItemDto {
  const r = get<ItemRow>(db, 'SELECT * FROM rentomojo_items WHERE id = ?', id);
  if (!r) throw notFound('Item');
  const priceHistory = all<{ monthly_rent_paise: number; effective_from: string }>(db,
    'SELECT monthly_rent_paise, effective_from FROM rentomojo_price_history WHERE item_id = ? ORDER BY effective_from DESC', id)
    .map((p) => ({ monthlyRent: p.monthly_rent_paise, effectiveFrom: p.effective_from }));
  const t = today();
  const current = priceHistory.find((p) => p.effectiveFrom <= t) ?? priceHistory[priceHistory.length - 1];
  return {
    id: r.id, name: r.name, category: r.category, icon: r.icon, description: r.description, deposit: r.deposit_paise, startDate: r.start_date,
    endDate: r.end_date, orderRef: r.order_ref, roomId: r.room_id, notes: r.notes, version: r.version,
    status: r.end_date !== null && r.end_date < t ? 'RETURNED' : 'ACTIVE',
    currentRent: current?.monthlyRent ?? 0, priceHistory,
    memberIds: all<{ member_id: string }>(db, 'SELECT member_id FROM rentomojo_item_members WHERE item_id = ? ORDER BY member_id', id).map((m) => m.member_id),
  };
}

function loadItem(db: DB, actor: Actor, id: string): ItemRow {
  const r = get<ItemRow>(db, 'SELECT * FROM rentomojo_items WHERE id = ?', id);
  if (!r || r.flat_id !== actor.flatId) throw notFound('Item');
  return r;
}

function setMembers(db: DB, actor: Actor, itemId: string, memberIds: string[]) {
  for (const m of memberIds) {
    const row = get<{ flat_id: string }>(db, 'SELECT flat_id FROM members WHERE id = ?', m);
    if (!row || row.flat_id !== actor.flatId) throw new AppError('VALIDATION', 'Unknown member', 400);
  }
  run(db, 'DELETE FROM rentomojo_item_members WHERE item_id = ?', itemId);
  for (const m of new Set(memberIds)) run(db, 'INSERT INTO rentomojo_item_members (item_id, member_id) VALUES (?,?)', itemId, m);
}

function checkRoom(db: DB, actor: Actor, roomId: string | null | undefined) {
  if (!roomId) return;
  const r = get<{ flat_id: string }>(db, 'SELECT flat_id FROM rooms WHERE id = ? AND deleted_at IS NULL', roomId);
  if (!r || r.flat_id !== actor.flatId) throw new AppError('VALIDATION', 'Unknown room', 400);
}

function billingMode(db: DB): 'FULL_MONTH' | 'PRO_RATA' {
  const s = get<{ value: string }>(db, "SELECT value FROM app_settings WHERE key = 'rentomojo_billing'");
  return s && JSON.parse(s.value) === 'PRO_RATA' ? 'PRO_RATA' : 'FULL_MONTH';
}

const keyFor = (flatId: string, ym: string) => `rmj:${flatId}:${ym}`;

function monthDto(db: DB, flatId: string, ym: string): RentomojoMonthDto {
  const e = get<{ id: string }>(db, 'SELECT id FROM expenses WHERE generation_key = ?', keyFor(flatId, ym));
  if (!e) return { month: ym, expense: null, lines: [] };
  return {
    month: ym,
    expense: expenseDto(db, e.id),
    lines: all<{ item_id: string; name: string; days_charged: number; amount_paise: number }>(db,
      `SELECT l.item_id, i.name, l.days_charged, l.amount_paise FROM rentomojo_charge_lines l JOIN rentomojo_items i ON i.id = l.item_id
        WHERE l.expense_id = ? ORDER BY i.name`, e.id).map((l) => ({ itemId: l.item_id, itemName: l.name, days: l.days_charged, amount: l.amount_paise })),
  };
}

/**
 * Build or rebuild the DRAFT Rentomojo expense for a month from active items.
 * Paid in advance like rent: the bill sits in month `ym` but covers the next month.
 * Price is the one effective on the later of the month start and the item start; frozen into charge lines.
 * A CONFIRMED month is never regenerated (idempotent).
 */
export function generateRentomojo(db: DB, actor: Actor, ym: string): RentomojoMonthDto {
  return tx(db, () => {
    const key = keyFor(actor.flatId, ym);
    const existing = get<{ id: string; status: string }>(db, 'SELECT id, status FROM expenses WHERE generation_key = ?', key);
    if (existing?.status === 'CONFIRMED') return monthDto(db, actor.flatId, ym);
    const periodId = openPeriodId(db, actor.flatId, ym);
    const covers = nextMonth(ym);
    const days = daysInMonth(covers);
    const first = `${covers}-01`;
    const last = `${covers}-${String(days).padStart(2, '0')}`;
    const mode = billingMode(db);
    const everyone = activeMemberIds(db, actor.flatId);
    const items = all<ItemRow>(db, `SELECT * FROM rentomojo_items WHERE flat_id = ? AND start_date <= ? AND (end_date IS NULL OR end_date >= ?) ORDER BY name, id`,
      actor.flatId, last, first);
    const lines: { itemId: string; days: number; amount: number }[] = [];
    const perMember = new Map<string, number>();
    for (const item of items) {
      const priceDate = item.start_date > first ? item.start_date : first;
      const price = get<{ monthly_rent_paise: number }>(db, `SELECT monthly_rent_paise FROM rentomojo_price_history WHERE item_id = ? AND effective_from <= ?
          ORDER BY effective_from DESC LIMIT 1`, item.id, priceDate);
      if (!price) continue;
      const d = overlapDays(covers, item.start_date, item.end_date);
      const amount = mode === 'FULL_MONTH' || d === days ? price.monthly_rent_paise
        : Number((BigInt(price.monthly_rent_paise) * BigInt(d)) / BigInt(days));
      if (amount === 0) continue;
      lines.push({ itemId: item.id, days: d, amount });
      const responsible = all<{ member_id: string }>(db, 'SELECT member_id FROM rentomojo_item_members WHERE item_id = ? ORDER BY member_id', item.id).map((r) => r.member_id);
      const who = responsible.length > 0 ? responsible : everyone;
      for (const [m, v] of allocateEqually(paise(amount), who)) perMember.set(m, (perMember.get(m) ?? 0) + v);
    }
    if (lines.length === 0) throw new AppError('VALIDATION', `No active Rentomojo items with a price in ${covers}`, 400);
    const total = sum(lines.map((l) => l.amount));
    const cat = get<{ id: string }>(db, "SELECT id FROM expense_categories WHERE flat_id = ? AND kind = 'RENTOMOJO' ORDER BY rowid LIMIT 1", actor.flatId);
    if (!cat) throw new AppError('VALIDATION', 'Rentomojo category is missing', 400);
    const now = nowIso();
    let id = existing?.id;
    if (id) {
      run(db, 'DELETE FROM rentomojo_charge_lines WHERE expense_id = ?', id);
      run(db, 'UPDATE expenses SET total_paise = ?, allocation_input = ?, version = version + 1, updated_at = ? WHERE id = ?', total, JSON.stringify({ lines, mode }), now, id);
    } else {
      id = newId();
      run(db, `INSERT INTO expenses (id, period_id, category_id, source, title, total_paise, expense_date, billing_from, billing_to, due_date,
                 allocation_method, allocation_input, status, generation_key, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id, periodId, cat.id, 'RENTOMOJO', `Rentomojo for ${formatMonthName(covers)}`, total, `${ym}-01`, first, last, advanceDueDate(db, covers), 'WEIGHTED', JSON.stringify({ lines, mode }), 'DRAFT', key, actor.memberId, now, now);
    }
    // No payer until someone has paid: chosen at confirmation or recorded later.
    const shares = [...perMember].map(([memberId, amount]) => ({ memberId, amount: paise(amount) }));
    writeAllocation(db, id, total, shares, []);
    for (const l of lines) run(db, 'INSERT INTO rentomojo_charge_lines (id, expense_id, item_id, days_charged, amount_paise) VALUES (?,?,?,?,?)', newId(), id, l.itemId, l.days, l.amount);
    audit(db, actor, existing ? 'regenerate_rentomojo' : 'generate_rentomojo', 'expense', id, undefined, { ym, covers, total, lines });
    recordChange(db, 'expense', id, expenseDto(db, id).version);
    return monthDto(db, actor.flatId, ym);
  });
}

export function registerRentomojoRoutes(app: FastifyInstance, db: DB) {
  app.get('/api/v1/rentomojo/items', async (req) => {
    const actor = requireActor(req);
    return all<{ id: string }>(db, 'SELECT id FROM rentomojo_items WHERE flat_id = ? ORDER BY (end_date IS NOT NULL), name', actor.flatId).map((r) => itemDto(db, r.id));
  });

  app.post('/api/v1/rentomojo/items', async (req, reply) => {
    const actor = requireAdmin(req);
    const b = createRentomojoItemRequest.parse(req.body);
    const id = newId();
    tx(db, () => {
      checkRoom(db, actor, b.roomId);
      const now = nowIso();
      run(db, `INSERT INTO rentomojo_items (id, flat_id, name, category, icon, description, deposit_paise, start_date, order_ref, room_id, notes, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, actor.flatId, b.name, b.category, b.icon, b.description ?? null, b.deposit, b.startDate, b.orderRef ?? null, b.roomId, b.notes ?? null, now, now);
      run(db, 'INSERT INTO rentomojo_price_history (id, item_id, monthly_rent_paise, effective_from, created_by, created_at) VALUES (?,?,?,?,?,?)', newId(), id, b.monthlyRent, b.startDate, actor.memberId, now);
      setMembers(db, actor, id, b.memberIds);
      audit(db, actor, 'create', 'rentomojo_item', id, undefined, b);
      recordChange(db, 'rentomojo_item', id, 1);
    });
    return reply.status(201).send(itemDto(db, id));
  });

  app.patch('/api/v1/rentomojo/items/:id', async (req) => {
    const actor = requireAdmin(req);
    const { id } = req.params as { id: string };
    const b = updateRentomojoItemRequest.parse(req.body);
    tx(db, () => {
      const r = loadItem(db, actor, id);
      if (r.version !== b.version) throw versionConflict('item', r.version);
      checkRoom(db, actor, b.roomId);
      const before = itemDto(db, id);
      run(db, `UPDATE rentomojo_items SET name = ?, icon = ?, description = ?, deposit_paise = ?, order_ref = ?, room_id = ?, notes = ?, version = version + 1, updated_at = ? WHERE id = ?`,
        b.name ?? r.name, b.icon ?? r.icon, b.description === undefined ? r.description : b.description, b.deposit ?? r.deposit_paise,
        b.orderRef === undefined ? r.order_ref : b.orderRef, b.roomId === undefined ? r.room_id : b.roomId, b.notes === undefined ? r.notes : b.notes, nowIso(), id);
      if (b.memberIds) setMembers(db, actor, id, b.memberIds);
      audit(db, actor, 'update', 'rentomojo_item', id, before, itemDto(db, id));
      recordChange(db, 'rentomojo_item', id, r.version + 1);
    });
    return itemDto(db, id);
  });

  app.post('/api/v1/rentomojo/items/:id/price', async (req, reply) => {
    const actor = requireAdmin(req);
    const { id } = req.params as { id: string };
    const b = rentomojoPriceRequest.parse(req.body);
    tx(db, () => {
      const r = loadItem(db, actor, id);
      if (b.effectiveFrom < r.start_date) throw new AppError('VALIDATION', 'Price change cannot be before the rental started', 400);
      if (get(db, 'SELECT 1 AS x FROM rentomojo_price_history WHERE item_id = ? AND effective_from = ?', id, b.effectiveFrom)) {
        throw new AppError('DUPLICATE', 'A price change already exists for that date', 409);
      }
      if (get(db, `SELECT 1 AS x FROM rentomojo_charge_lines l JOIN expenses e ON e.id = l.expense_id
                    WHERE l.item_id = ? AND e.status = 'CONFIRMED' AND substr(e.billing_from, 1, 7) >= ? LIMIT 1`, id, b.effectiveFrom.slice(0, 7))) {
        throw new AppError('CONFLICT', 'A confirmed Rentomojo month already used the old price. Choose a later date.', 409);
      }
      run(db, 'INSERT INTO rentomojo_price_history (id, item_id, monthly_rent_paise, effective_from, created_by, created_at) VALUES (?,?,?,?,?,?)', newId(), id, b.monthlyRent, b.effectiveFrom, actor.memberId, nowIso());
      audit(db, actor, 'price_change', 'rentomojo_item', id, undefined, b);
      recordChange(db, 'rentomojo_item', id, r.version);
    });
    return reply.status(201).send(itemDto(db, id));
  });

  app.post('/api/v1/rentomojo/items/:id/return', async (req) => {
    const actor = requireAdmin(req);
    const { id } = req.params as { id: string };
    const b = returnRentomojoItemRequest.parse(req.body);
    tx(db, () => {
      const r = loadItem(db, actor, id);
      if (r.version !== b.version) throw versionConflict('item', r.version);
      if (b.endDate < r.start_date) throw new AppError('VALIDATION', 'Return date is before the rental started', 400);
      run(db, 'UPDATE rentomojo_items SET end_date = ?, version = version + 1, updated_at = ? WHERE id = ?', b.endDate, nowIso(), id);
      audit(db, actor, 'return', 'rentomojo_item', id, { endDate: r.end_date }, { endDate: b.endDate });
      recordChange(db, 'rentomojo_item', id, r.version + 1);
    });
    return itemDto(db, id);
  });

  app.get('/api/v1/rentomojo/months/:ym', async (req) => {
    const actor = requireActor(req);
    const { ym } = z.object({ ym: yearMonth }).parse(req.params);
    return monthDto(db, actor.flatId, ym);
  });

  app.post('/api/v1/rentomojo/months/:ym/generate', async (req) => {
    const actor = requireAdmin(req);
    const { ym } = z.object({ ym: yearMonth }).parse(req.params);
    return generateRentomojo(db, actor, ym);
  });

  app.post('/api/v1/rentomojo/months/:ym/confirm', async (req) => {
    const actor = requireAdmin(req);
    const { ym } = z.object({ ym: yearMonth }).parse(req.params);
    const b = confirmRentomojoRequest.parse(req.body);
    tx(db, () => {
      const e = get<{ id: string; status: string; version: number; total_paise: number; due_date: string | null }>(db, 'SELECT id, status, version, total_paise, due_date FROM expenses WHERE generation_key = ?', keyFor(actor.flatId, ym));
      if (!e) throw new AppError('NOT_FOUND', 'Generate the month first', 404);
      if (e.status === 'CONFIRMED') throw new AppError('CONFLICT', 'This month is already confirmed', 409);
      if (e.version !== b.version) throw versionConflict('Rentomojo draft', e.version);
      if (b.payerMemberId) {
        const payer = get<{ flat_id: string }>(db, 'SELECT flat_id FROM members WHERE id = ?', b.payerMemberId);
        if (!payer || payer.flat_id !== actor.flatId) throw new AppError('VALIDATION', 'Unknown member', 400);
        run(db, 'DELETE FROM expense_payers WHERE expense_id = ?', e.id);
        run(db, 'INSERT INTO expense_payers (expense_id, member_id, paid_paise) VALUES (?,?,?)', e.id, b.payerMemberId, e.total_paise);
      }
      run(db, "UPDATE expenses SET status = 'CONFIRMED', due_date = ?, version = version + 1, updated_at = ? WHERE id = ?", b.dueDate ?? e.due_date, nowIso(), e.id);
      for (const s of all<{ member_id: string }>(db, 'SELECT member_id FROM expense_shares WHERE expense_id = ?', e.id)) allocateOutstanding(db, s.member_id);
      audit(db, actor, 'confirm_rentomojo', 'expense', e.id, undefined, { ym, payer: b.payerMemberId ?? null });
      recordChange(db, 'expense', e.id, e.version + 1);
    });
    return monthDto(db, actor.flatId, ym);
  });

}
