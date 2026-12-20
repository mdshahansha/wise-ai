import type { FastifyInstance } from 'fastify';
import { daysInMonth } from '@flatmate/financial-engine';
import {
  assignmentRequest, createRoomRequest, endAssignmentRequest, rentScheduleRequest, updateRoomRequest,
  type AssignmentDto, type RoomDto,
} from '@flatmate/shared';
import { all, get, run, tx, type DB } from '../database/db';
import { AppError } from '../errors';
import { audit, notFound, recordChange, requireActor, requireAdmin, versionConflict, type Actor } from '../core/context';
import { newId, nowIso } from '../utils';

interface AssignRow { id: string; room_id: string; member_id: string; start_date: string; end_date: string | null; share_type: 'EQUAL' | 'FIXED'; fixed_share_paise: number | null; version: number }
const toAssign = (r: AssignRow): AssignmentDto => ({
  id: r.id, roomId: r.room_id, memberId: r.member_id, startDate: r.start_date, endDate: r.end_date,
  shareType: r.share_type, fixedShare: r.fixed_share_paise, version: r.version,
});

function today(): string { return nowIso().slice(0, 10); }

export function roomDto(db: DB, id: string): RoomDto {
  const r = get<{ id: string; name: string; notes: string | null; version: number }>(db, 'SELECT id, name, notes, version FROM rooms WHERE id = ? AND deleted_at IS NULL', id);
  if (!r) throw notFound('Room');
  const schedules = all<{ id: string; monthly_rent_paise: number; effective_from: string }>(db,
    'SELECT id, monthly_rent_paise, effective_from FROM rent_schedules WHERE room_id = ? ORDER BY effective_from DESC', id)
    .map((s) => ({ id: s.id, monthlyRent: s.monthly_rent_paise, effectiveFrom: s.effective_from }));
  const current = schedules.find((s) => s.effectiveFrom <= today()) ?? null;
  const assignments = all<AssignRow>(db, 'SELECT * FROM room_assignments WHERE room_id = ? ORDER BY start_date DESC', id).map(toAssign);
  return { id: r.id, name: r.name, notes: r.notes, version: r.version, currentRent: current?.monthlyRent ?? null, schedules, assignments };
}

function assertRoomInFlat(db: DB, actor: Actor, roomId: string) {
  const r = get<{ flat_id: string }>(db, 'SELECT flat_id FROM rooms WHERE id = ? AND deleted_at IS NULL', roomId);
  if (!r || r.flat_id !== actor.flatId) throw notFound('Room');
}

export function registerRoomRoutes(app: FastifyInstance, db: DB) {
  app.get('/api/v1/rooms', async (req) => {
    const actor = requireActor(req);
    return all<{ id: string }>(db, 'SELECT id FROM rooms WHERE flat_id = ? AND deleted_at IS NULL ORDER BY name', actor.flatId).map((r) => roomDto(db, r.id));
  });

  app.post('/api/v1/rooms', async (req, reply) => {
    const actor = requireAdmin(req);
    const body = createRoomRequest.parse(req.body);
    const id = tx(db, () => {
      if (get(db, 'SELECT 1 AS x FROM rooms WHERE flat_id = ? AND name = ? AND deleted_at IS NULL', actor.flatId, body.name)) {
        throw new AppError('DUPLICATE', 'A room with that name already exists', 409);
      }
      const id = newId();
      const now = nowIso();
      run(db, 'INSERT INTO rooms (id, flat_id, name, notes, created_at, updated_at) VALUES (?,?,?,?,?,?)', id, actor.flatId, body.name, body.notes ?? null, now, now);
      run(db, 'INSERT INTO rent_schedules (id, room_id, monthly_rent_paise, effective_from, created_by, created_at) VALUES (?,?,?,?,?,?)',
        newId(), id, body.monthlyRent, body.effectiveFrom, actor.memberId, now);
      audit(db, actor, 'create', 'room', id, undefined, body);
      recordChange(db, 'room', id, 1);
      return id;
    });
    return reply.status(201).send(roomDto(db, id));
  });

  app.patch('/api/v1/rooms/:id', async (req) => {
    const actor = requireAdmin(req);
    const { id } = req.params as { id: string };
    const body = updateRoomRequest.parse(req.body);
    tx(db, () => {
      assertRoomInFlat(db, actor, id);
      const before = roomDto(db, id);
      if (before.version !== body.version) throw versionConflict('room', before.version);
      run(db, 'UPDATE rooms SET name = ?, notes = ?, version = version + 1, updated_at = ? WHERE id = ?',
        body.name ?? before.name, body.notes === undefined ? before.notes : body.notes, nowIso(), id);
      audit(db, actor, 'update', 'room', id, { name: before.name, notes: before.notes }, body);
      recordChange(db, 'room', id, before.version + 1);
    });
    return roomDto(db, id);
  });

  // Safe delete: only rooms that never had rent generated and have no current occupants.
  app.delete('/api/v1/rooms/:id', async (req) => {
    const actor = requireAdmin(req);
    const { id } = req.params as { id: string };
    tx(db, () => {
      assertRoomInFlat(db, actor, id);
      if (get(db, 'SELECT 1 AS x FROM member_period_rent WHERE room_id = ? LIMIT 1', id)) {
        throw new AppError('CONFLICT', 'This room has rent history and cannot be deleted. Keep it for historical records.', 409);
      }
      if (get(db, 'SELECT 1 AS x FROM room_assignments WHERE room_id = ? AND (end_date IS NULL OR end_date >= ?)', id, today())) {
        throw new AppError('CONFLICT', 'End all current assignments before deleting this room.', 409);
      }
      run(db, 'UPDATE rooms SET deleted_at = ?, version = version + 1 WHERE id = ?', nowIso(), id);
      audit(db, actor, 'delete', 'room', id, undefined, undefined);
      recordChange(db, 'room', id, 0, 'DELETE');
    });
    return { ok: true };
  });

  app.post('/api/v1/rooms/:id/rent-schedules', async (req, reply) => {
    const actor = requireAdmin(req);
    const { id } = req.params as { id: string };
    const body = rentScheduleRequest.parse(req.body);
    tx(db, () => {
      assertRoomInFlat(db, actor, id);
      if (get(db, 'SELECT 1 AS x FROM rent_schedules WHERE room_id = ? AND effective_from = ?', id, body.effectiveFrom)) {
        throw new AppError('DUPLICATE', 'A rent change already exists for that date', 409);
      }
      const ym = body.effectiveFrom.slice(0, 7);
      if (get(db, `SELECT 1 AS x FROM member_period_rent mpr JOIN expenses e ON e.id = mpr.expense_id
                    WHERE mpr.room_id = ? AND substr(e.billing_from, 1, 7) >= ? LIMIT 1`, id, ym)) {
        throw new AppError('CONFLICT', `Rent for ${ym} or later has already been generated. Choose a later effective date.`, 409);
      }
      run(db, 'INSERT INTO rent_schedules (id, room_id, monthly_rent_paise, effective_from, created_by, created_at) VALUES (?,?,?,?,?,?)',
        newId(), id, body.monthlyRent, body.effectiveFrom, actor.memberId, nowIso());
      audit(db, actor, 'rent_change', 'room', id, undefined, body);
      recordChange(db, 'room', id, roomDto(db, id).version);
    });
    return reply.status(201).send(roomDto(db, id));
  });

  app.post('/api/v1/rooms/:id/assignments', async (req, reply) => {
    const actor = requireAdmin(req);
    const { id } = req.params as { id: string };
    const body = assignmentRequest.parse(req.body);
    tx(db, () => {
      assertRoomInFlat(db, actor, id);
      const m = get<{ flat_id: string; active: number }>(db, 'SELECT flat_id, active FROM members WHERE id = ?', body.memberId);
      if (!m || m.flat_id !== actor.flatId) throw notFound('Member');
      if (!m.active) throw new AppError('VALIDATION', 'Member is inactive', 400);
      const overlap = get<{ id: string }>(db,
        `SELECT id FROM room_assignments WHERE member_id = ?
           AND start_date <= COALESCE(?, '9999-12-31') AND COALESCE(end_date, '9999-12-31') >= ?`,
        body.memberId, body.endDate, body.startDate);
      if (overlap) throw new AppError('CONFLICT', 'This member already has a room for part of that period. End the current assignment first.', 409);
      if (get(db, `SELECT 1 AS x FROM member_period_rent mpr JOIN expenses e ON e.id = mpr.expense_id
                    WHERE mpr.room_id = ? AND substr(e.billing_from, 1, 7) >= ? LIMIT 1`, id, body.startDate.slice(0, 7))) {
        throw new AppError('CONFLICT', 'Rent has already been generated for that month. Start the assignment in a later month.', 409);
      }
      const aid = newId();
      const now = nowIso();
      run(db, `INSERT INTO room_assignments (id, room_id, member_id, start_date, end_date, share_type, fixed_share_paise, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?)`, aid, id, body.memberId, body.startDate, body.endDate, body.shareType,
        body.shareType === 'FIXED' ? body.fixedShare : null, now, now);
      audit(db, actor, 'assign', 'room_assignment', aid, undefined, body);
      recordChange(db, 'room_assignment', aid, 1);
    });
    return reply.status(201).send(roomDto(db, id));
  });

  app.post('/api/v1/assignments/:id/end', async (req) => {
    const actor = requireAdmin(req);
    const { id } = req.params as { id: string };
    const body = endAssignmentRequest.parse(req.body);
    const roomId = tx(db, () => {
      const a = get<AssignRow>(db, 'SELECT * FROM room_assignments WHERE id = ?', id);
      if (!a) throw notFound('Assignment');
      assertRoomInFlat(db, actor, a.room_id);
      if (a.version !== body.version) throw versionConflict('assignment', a.version);
      if (body.endDate < a.start_date) throw new AppError('VALIDATION', 'End date is before the start date', 400);
      // Ending must not shorten any month whose rent was already generated with this assignment.
      const generated = all<{ covers: string }>(db, `SELECT substr(e.billing_from, 1, 7) AS covers FROM member_period_rent mpr
                    JOIN expenses e ON e.id = mpr.expense_id WHERE mpr.source_assignment_id = ?`, id);
      if (generated.some((g) => body.endDate < `${g.covers}-${String(daysInMonth(g.covers)).padStart(2, '0')}`)) {
        throw new AppError('CONFLICT', 'Rent was already generated for that month with this assignment. End it on or after the last day of that month.', 409);
      }
      run(db, 'UPDATE room_assignments SET end_date = ?, version = version + 1, updated_at = ? WHERE id = ?', body.endDate, nowIso(), id);
      audit(db, actor, 'end_assignment', 'room_assignment', id, toAssign(a), { endDate: body.endDate });
      recordChange(db, 'room_assignment', id, a.version + 1);
      return a.room_id;
    });
    return roomDto(db, roomId);
  });
}
