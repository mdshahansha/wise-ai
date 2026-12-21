import type { FastifyInstance } from 'fastify';
import { handOverGroups } from './groups';
import { createMemberRequest, password, updateMemberRequest, type MemberDto } from '@flatmate/shared';
import { z } from 'zod';
import { all, get, run, tx, type DB } from '../database/db';
import { AppError } from '../errors';
import { audit, notFound, recordChange, requireActor, requireAdmin, versionConflict } from '../core/context';
import { hashPassword } from '../core/password';
import { newId, nowIso } from '../utils';

interface Row { id: string; display_name: string; role: 'ADMIN' | 'MEMBER'; active: number; username: string; version: number }
const SELECT = 'SELECT m.id, m.display_name, m.role, m.active, c.username, m.version FROM members m JOIN user_credentials c ON c.member_id = m.id';
const toDto = (r: Row): MemberDto => ({ id: r.id, displayName: r.display_name, role: r.role, active: !!r.active, username: r.username, version: r.version });

export function memberDto(db: DB, id: string): MemberDto {
  const r = get<Row>(db, `${SELECT} WHERE m.id = ?`, id);
  if (!r) throw notFound('Member');
  return toDto(r);
}

export function activeMemberIds(db: DB, flatId: string): string[] {
  return all<{ id: string }>(db, 'SELECT id FROM members WHERE flat_id = ? AND active = 1 ORDER BY created_at, id', flatId).map((r) => r.id);
}

export function registerMemberRoutes(app: FastifyInstance, db: DB) {
  app.get('/api/v1/members', async (req) => {
    const actor = requireActor(req);
    return all<Row>(db, `${SELECT} WHERE m.flat_id = ? ORDER BY m.created_at, m.id`, actor.flatId).map(toDto);
  });

  app.get('/api/v1/members/:id', async (req) => {
    const actor = requireActor(req);
    const dto = memberDto(db, (req.params as { id: string }).id);
    const flat = get<{ flat_id: string }>(db, 'SELECT flat_id FROM members WHERE id = ?', dto.id)!;
    if (flat.flat_id !== actor.flatId) throw notFound('Member');
    return dto;
  });

  app.post('/api/v1/members', async (req, reply) => {
    const actor = requireAdmin(req);
    const body = createMemberRequest.parse(req.body);
    const hash = await hashPassword(body.password);
    const id = tx(db, () => {
      if (get(db, 'SELECT 1 AS x FROM user_credentials WHERE username = ?', body.username)) {
        throw new AppError('DUPLICATE', 'That username is already taken', 409);
      }
      if (get(db, 'SELECT 1 AS x FROM members WHERE flat_id = ? AND display_name = ?', actor.flatId, body.displayName)) {
        throw new AppError('DUPLICATE', 'A member with that name already exists', 409);
      }
      const id = newId();
      const now = nowIso();
      run(db, 'INSERT INTO members (id, flat_id, display_name, role, created_at, updated_at) VALUES (?,?,?,?,?,?)', id, actor.flatId, body.displayName, body.role, now, now);
      run(db, 'INSERT INTO user_credentials (member_id, username, password_hash, updated_at) VALUES (?,?,?,?)', id, body.username, hash, now);
      audit(db, actor, 'create', 'member', id, undefined, { displayName: body.displayName, role: body.role, username: body.username });
      recordChange(db, 'member', id, 1);
      return id;
    });
    return reply.status(201).send(memberDto(db, id));
  });

  app.patch('/api/v1/members/:id', async (req) => {
    const actor = requireAdmin(req);
    const { id } = req.params as { id: string };
    const body = updateMemberRequest.parse(req.body);
    tx(db, () => {
      const before = memberDto(db, id);
      if (before.version !== body.version) throw versionConflict('member', before.version);
      const demoting = (body.role === 'MEMBER' || body.active === false) && before.role === 'ADMIN';
      if (demoting) {
        const admins = get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM members WHERE flat_id = ? AND role = 'ADMIN' AND active = 1", actor.flatId)!;
        if (admins.n <= 1) throw new AppError('VALIDATION', 'The flat must keep at least one active admin', 400);
      }
      run(db, 'UPDATE members SET display_name = ?, role = ?, active = ?, version = version + 1, updated_at = ? WHERE id = ?',
        body.displayName ?? before.displayName, body.role ?? before.role, (body.active ?? before.active) ? 1 : 0, nowIso(), id);
      if (body.active === false) handOverGroups(db, id);
      if (body.active === false) run(db, 'UPDATE sessions SET revoked_at = ? WHERE member_id = ? AND revoked_at IS NULL', nowIso(), id);
      const after = memberDto(db, id);
      audit(db, actor, 'update', 'member', id, before, after);
      recordChange(db, 'member', id, after.version);
    });
    return memberDto(db, id);
  });

  app.post('/api/v1/members/:id/password', async (req) => {
    const actor = requireActor(req);
    const { id } = req.params as { id: string };
    if (actor.role !== 'ADMIN' && actor.memberId !== id) throw new AppError('FORBIDDEN', 'Admin permission required', 403);
    const body = z.object({ password }).parse(req.body);
    const hash = await hashPassword(body.password);
    tx(db, () => {
      memberDto(db, id);
      run(db, 'UPDATE user_credentials SET password_hash = ?, failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE member_id = ?', hash, nowIso(), id);
      run(db, 'UPDATE sessions SET revoked_at = ? WHERE member_id = ? AND revoked_at IS NULL AND id != ?', nowIso(), id, actor.sessionId);
      audit(db, actor, 'password_reset', 'member', id, undefined, undefined);
    });
    return { ok: true };
  });
}
