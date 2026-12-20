import type { FastifyInstance } from 'fastify';
import { daysInMonth, nextMonth, overlapDays, paise, splitRoomRent, sum } from '@flatmate/financial-engine';
import { generateRentParams, type RentGenerationDto } from '@flatmate/shared';
import { all, get, run, tx, type DB } from '../database/db';
import { AppError } from '../errors';
import { audit, recordChange, requireActor, requireAdmin, type Actor } from '../core/context';
import { formatMonthName } from '../ai/months';
import { advanceDueDate, openPeriodId } from '../core/periods';
import { newId, nowIso } from '../utils';
import { expenseDto, writeAllocation } from './expenses';

const fmt = (p: number) => `₹${(p / 100).toFixed(2)}`;

/**
 * Generate and persist the monthly rent expense for a period. Idempotent via generation_key.
 * Rent is paid in advance: the expense sits in month `ym` but covers the next month, so it uses
 * that month's room prices, occupants and days, and is due in that month.
 * Snapshots per-member rent into member_period_rent so later rent/room changes never alter history.
 */
export function generateRent(db: DB, actor: Actor, ym: string): RentGenerationDto {
  const key = `rent:${actor.flatId}:${ym}`;
  const existing = get<{ id: string }>(db, 'SELECT id FROM expenses WHERE generation_key = ?', key);
  if (existing) return { expense: expenseDto(db, existing.id), created: false, warnings: [] };

  return tx(db, () => {
    const periodId = openPeriodId(db, actor.flatId, ym);
    const covers = nextMonth(ym);
    const days = daysInMonth(covers);
    const first = `${covers}-01`;
    const last = `${covers}-${String(days).padStart(2, '0')}`;
    const warnings: string[] = [];
    const lines: { memberId: string; roomId: string; amount: number; days: number; scheduleId: string; assignmentId: string }[] = [];

    const rooms = all<{ id: string; name: string }>(db, 'SELECT id, name FROM rooms WHERE flat_id = ? AND deleted_at IS NULL ORDER BY name', actor.flatId);
    for (const room of rooms) {
      const sched = get<{ id: string; monthly_rent_paise: number }>(db,
        'SELECT id, monthly_rent_paise FROM rent_schedules WHERE room_id = ? AND effective_from <= ? ORDER BY effective_from DESC LIMIT 1', room.id, first);
      if (!sched) { warnings.push(`${room.name}: no rent set for ${covers}`); continue; }
      const assigns = all<{ id: string; member_id: string; start_date: string; end_date: string | null; share_type: 'EQUAL' | 'FIXED'; fixed_share_paise: number | null }>(db,
        `SELECT id, member_id, start_date, end_date, share_type, fixed_share_paise FROM room_assignments
          WHERE room_id = ? AND start_date <= ? AND (end_date IS NULL OR end_date >= ?) ORDER BY start_date, id`, room.id, last, first);
      const occupants = assigns.map((a) => ({ a, days: overlapDays(covers, a.start_date, a.end_date) })).filter((o) => o.days > 0);
      const result = splitRoomRent(paise(sched.monthly_rent_paise), days,
        occupants.map((o) => ({ memberId: o.a.member_id, days: o.days, shareType: o.a.share_type, fixedShare: o.a.fixed_share_paise })));
      if (result.unallocated > 0) warnings.push(`${room.name}: ${fmt(result.unallocated)} not allocated (room vacant part of the month)`);
      result.shares.forEach((s, i) => {
        const o = occupants[i]!;
        lines.push({ memberId: s.memberId, roomId: room.id, amount: s.amount, days: o.days, scheduleId: sched.id, assignmentId: o.a.id });
      });
    }
    if (lines.length === 0) throw new AppError('VALIDATION', `No occupied rooms with rent for ${covers}. ${warnings.join('; ')}`, 400);

    const perMember = new Map<string, number>();
    for (const l of lines) perMember.set(l.memberId, (perMember.get(l.memberId) ?? 0) + l.amount);
    const total = sum([...perMember.values()]);

    const cat = get<{ id: string }>(db, "SELECT id FROM expense_categories WHERE flat_id = ? AND kind = 'RENT' ORDER BY rowid LIMIT 1", actor.flatId);
    if (!cat) throw new AppError('VALIDATION', 'Room Rent category is missing', 400);
    const due = advanceDueDate(db, covers);

    const id = newId();
    const now = nowIso();
    run(db, `INSERT INTO expenses (id, period_id, category_id, source, title, total_paise, expense_date, billing_from, billing_to, due_date,
               allocation_method, allocation_input, status, generation_key, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, periodId, cat.id, 'RENT', `Room rent for ${formatMonthName(covers)}`, total, `${ym}-01`, first, last, due, 'ROOM', JSON.stringify({ lines }), 'CONFIRMED', key, actor.memberId, now, now);
    // Nobody has paid yet: an admin records the payer on the due date.
    writeAllocation(db, id, total, [...perMember].map(([memberId, amount]) => ({ memberId, amount: paise(amount) })), []);
    for (const l of lines) {
      run(db, `INSERT INTO member_period_rent (id, period_id, member_id, room_id, amount_paise, days, source_schedule_id, source_assignment_id, expense_id)
               VALUES (?,?,?,?,?,?,?,?,?)`, newId(), periodId, l.memberId, l.roomId, l.amount, l.days, l.scheduleId, l.assignmentId, id);
    }
    audit(db, actor, 'generate_rent', 'expense', id, undefined, { ym, covers, total, lines, warnings });
    recordChange(db, 'expense', id, 1);
    return { expense: expenseDto(db, id), created: true, warnings };
  });
}

interface RentRow { memberId: string; roomId: string | null; roomName: string; amount: number; days: number }

/** Rent as billed: generated rows, except members whose share an admin changed, who get one row with the new amount. */
function billedRent(rows: RentRow[], shares: readonly { memberId: string; amount: number }[]): RentRow[] {
  return shares.flatMap(({ memberId, amount }) => {
    const mine = rows.filter((r) => r.memberId === memberId);
    if (mine.length && mine.reduce((a, r) => a + r.amount, 0) === amount) return mine;
    return [{ memberId, roomId: mine[0]?.roomId ?? null, roomName: mine.map((r) => r.roomName).join(', ') || '—', amount, days: mine.reduce((a, r) => a + r.days, 0) }];
  }).sort((a, b) => a.roomName.localeCompare(b.roomName));
}

export function registerRentRoutes(app: FastifyInstance, db: DB) {
  app.post('/api/v1/periods/:ym/generate-rent', async (req) => {
    const actor = requireAdmin(req);
    const { ym } = generateRentParams.parse(req.params);
    return generateRent(db, actor, ym);
  });

  app.get('/api/v1/periods/:ym/rent', async (req) => {
    const actor = requireActor(req);
    const { ym } = generateRentParams.parse(req.params);
    const rows = all<RentRow>(db, `SELECT mpr.member_id AS memberId, mpr.room_id AS roomId, r.name AS roomName, mpr.amount_paise AS amount, mpr.days
                      FROM member_period_rent mpr JOIN accounting_periods p ON p.id = mpr.period_id JOIN rooms r ON r.id = mpr.room_id
                     WHERE p.flat_id = ? AND p.year_month = ? ORDER BY r.name`, actor.flatId, ym);
    const bill = get<{ id: string }>(db, 'SELECT id FROM expenses WHERE generation_key = ?', `rent:${actor.flatId}:${ym}`);
    return bill ? billedRent(rows, expenseDto(db, bill.id).shares) : rows;
  });

  app.post('/api/v1/periods/:ym/close', async (req) => {
    const actor = requireAdmin(req);
    const { ym } = generateRentParams.parse(req.params);
    tx(db, () => {
      const periodId = openPeriodId(db, actor.flatId, ym);
      run(db, "UPDATE accounting_periods SET status = 'CLOSED', closed_at = ? WHERE id = ?", nowIso(), periodId);
      audit(db, actor, 'close_period', 'period', periodId, undefined, { ym });
    });
    return { ok: true };
  });
}
