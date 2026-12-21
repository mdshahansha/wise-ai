import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { DEFAULT_CATEGORIES, loginRequest, setupRequest, type MeDto } from '@flatmate/shared';
import { all, get, run, tx, type DB } from '../database/db';
import { AppError } from '../errors';
import { audit, requireActor, type Actor } from '../core/context';
import { DUMMY_HASH_PROMISE, hashPassword, verifyPassword } from '../core/password';
import { newId, nowIso } from '../utils';
import { memberDto } from './members';

export const SESSION_COOKIE = 'fm_session';
const SESSION_DAYS = 30;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function setSessionCookie(reply: FastifyReply, token: string, maxAgeSec: number) {
  reply.header('Set-Cookie', `${SESSION_COOKIE}=${token}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSec}`);
}

/** In-memory per-IP limiter for login attempts. */
const ipHits = new Map<string, { count: number; reset: number }>();
function limitIp(ip: string) {
  const now = Date.now();
  const e = ipHits.get(ip);
  if (!e || e.reset < now) { ipHits.set(ip, { count: 1, reset: now + 60_000 }); return; }
  if (++e.count > 20) throw new AppError('RATE_LIMITED', 'Too many attempts. Wait a minute and try again.', 429);
}
export function resetRateLimits() { ipHits.clear(); }

function createSession(db: DB, memberId: string, deviceId: string): string {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
  run(db, 'INSERT INTO sessions (id, member_id, device_id, token_hash, expires_at, created_at) VALUES (?,?,?,?,?,?)',
    newId(), memberId, deviceId, sha256(token), expires, nowIso());
  return token;
}

function upsertDevice(db: DB, memberId: string, deviceId: string | undefined, deviceName: string): string {
  if (deviceId) {
    const d = get<{ member_id: string; revoked_at: string | null }>(db, 'SELECT member_id, revoked_at FROM devices WHERE id = ?', deviceId);
    if (d && d.member_id === memberId) {
      if (d.revoked_at) throw new AppError('FORBIDDEN', 'This device has been revoked by an admin.', 403);
      run(db, 'UPDATE devices SET last_seen_at = ?, name = ? WHERE id = ?', nowIso(), deviceName, deviceId);
      return deviceId;
    }
  }
  const id = newId();
  run(db, 'INSERT INTO devices (id, member_id, name, last_seen_at, created_at) VALUES (?,?,?,?,?)', id, memberId, deviceName, nowIso(), nowIso());
  return id;
}

export function buildMe(db: DB, actor: Actor): MeDto {
  const flat = get<{ id: string; name: string }>(db, 'SELECT id, name FROM flats WHERE id = ?', actor.flatId)!;
  return { member: memberDto(db, actor.memberId), flat, deviceId: actor.deviceId };
}

/** Resolve the session cookie into an actor. Runs on every /api request. */
export function authenticate(db: DB, req: FastifyRequest): void {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token) return;
  const row = get<{ id: string; member_id: string; device_id: string; flat_id: string; role: 'ADMIN' | 'MEMBER'; active: number; d_revoked: string | null }>(db,
    `SELECT s.id, s.member_id, s.device_id, m.flat_id, m.role, m.active, d.revoked_at AS d_revoked
       FROM sessions s JOIN members m ON m.id = s.member_id JOIN devices d ON d.id = s.device_id
      WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?`, sha256(token), nowIso());
  if (!row || !row.active || row.d_revoked) return;
  req.actor = { memberId: row.member_id, flatId: row.flat_id, role: row.role, deviceId: row.device_id, sessionId: row.id };
}

export function registerAuthRoutes(app: FastifyInstance, db: DB) {
  app.get('/api/v1/setup/status', async () => ({
    needsSetup: !get(db, 'SELECT 1 AS x FROM members LIMIT 1'),
  }));

  // First-run bootstrap: creates the flat and its first admin. Disabled once any member exists.
  app.post('/api/v1/setup', async (req, reply) => {
    const body = setupRequest.parse(req.body);
    const hash = await hashPassword(body.password);
    const result = tx(db, () => {
      if (get(db, 'SELECT 1 AS x FROM members LIMIT 1')) throw new AppError('FORBIDDEN', 'Setup has already been completed.', 403);
      const now = nowIso();
      const flatId = newId();
      const memberId = newId();
      run(db, 'INSERT INTO flats (id, name, created_at, updated_at) VALUES (?,?,?,?)', flatId, body.flatName, now, now);
      run(db, 'INSERT INTO members (id, flat_id, display_name, role, created_at, updated_at) VALUES (?,?,?,?,?,?)', memberId, flatId, body.displayName, 'ADMIN', now, now);
      run(db, 'INSERT INTO user_credentials (member_id, username, password_hash, updated_at) VALUES (?,?,?,?)', memberId, body.username, hash, now);
      for (const c of DEFAULT_CATEGORIES) {
        run(db, 'INSERT INTO expense_categories (id, flat_id, name, icon, kind, created_at) VALUES (?,?,?,?,?,?)', newId(), flatId, c.name, c.icon, c.kind, now);
      }
      run(db, 'INSERT INTO app_settings (key, value) VALUES (?,?)', 'rent_collector_member_id', JSON.stringify(memberId));
      const deviceId = upsertDevice(db, memberId, undefined, body.deviceName);
      const actor: Actor = { memberId, flatId, role: 'ADMIN', deviceId, sessionId: '' };
      audit(db, actor, 'setup', 'flat', flatId, undefined, { flatName: body.flatName, admin: body.displayName });
      return { token: createSession(db, memberId, deviceId), actor };
    });
    setSessionCookie(reply, result.token, SESSION_DAYS * 86400);
    return reply.status(201).send(buildMe(db, result.actor));
  });

  app.post('/api/v1/auth/login', async (req, reply) => {
    limitIp(req.ip);
    const body = loginRequest.parse(req.body);
    const cred = get<{ member_id: string; password_hash: string; failed_attempts: number; locked_until: string | null; active: number; flat_id: string; role: 'ADMIN' | 'MEMBER' }>(db,
      `SELECT c.member_id, c.password_hash, c.failed_attempts, c.locked_until, m.active, m.flat_id, m.role
         FROM user_credentials c JOIN members m ON m.id = c.member_id WHERE c.username = ?`, body.username);
    const invalid = new AppError('UNAUTHORIZED', 'Incorrect username or password', 401);
    if (!cred) { await verifyPassword(body.password, await DUMMY_HASH_PROMISE); throw invalid; }
    if (cred.locked_until && cred.locked_until > nowIso()) {
      throw new AppError('RATE_LIMITED', 'Account temporarily locked after failed attempts. Try again in 15 minutes.', 429);
    }
    const ok = await verifyPassword(body.password, cred.password_hash);
    if (!ok || !cred.active) {
      const failed = cred.failed_attempts + 1;
      const lock = failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null;
      run(db, 'UPDATE user_credentials SET failed_attempts = ?, locked_until = ? WHERE member_id = ?', lock ? 0 : failed, lock, cred.member_id);
      throw invalid;
    }
    const result = tx(db, () => {
      run(db, 'UPDATE user_credentials SET failed_attempts = 0, locked_until = NULL WHERE member_id = ?', cred.member_id);
      const deviceId = upsertDevice(db, cred.member_id, body.deviceId, body.deviceName);
      const actor: Actor = { memberId: cred.member_id, flatId: cred.flat_id, role: cred.role, deviceId, sessionId: '' };
      audit(db, actor, 'login', 'session', null, undefined, { deviceId });
      return { token: createSession(db, cred.member_id, deviceId), actor };
    });
    setSessionCookie(reply, result.token, SESSION_DAYS * 86400);
    return buildMe(db, result.actor);
  });

  app.post('/api/v1/auth/logout', async (req, reply) => {
    const actor = requireActor(req);
    run(db, 'UPDATE sessions SET revoked_at = ? WHERE id = ?', nowIso(), actor.sessionId);
    run(db, 'DELETE FROM push_subscriptions WHERE device_id = ?', actor.deviceId);
    setSessionCookie(reply, '', 0);
    return { ok: true };
  });

  app.get('/api/v1/auth/me', async (req) => buildMe(db, requireActor(req)));

  app.get('/api/v1/devices', async (req) => {
    const actor = requireActor(req);
    const sql = 'SELECT id, member_id AS memberId, name, last_seen_at AS lastSeenAt, revoked_at AS revokedAt FROM devices';
    return actor.role === 'ADMIN' ? all(db, `${sql} ORDER BY last_seen_at DESC`) : all(db, `${sql} WHERE member_id = ? ORDER BY last_seen_at DESC`, actor.memberId);
  });

  app.post('/api/v1/devices/:id/revoke', async (req) => {
    const actor = requireActor(req);
    const { id } = req.params as { id: string };
    const d = get<{ member_id: string }>(db, 'SELECT member_id FROM devices WHERE id = ?', id);
    if (!d) throw new AppError('NOT_FOUND', 'Device not found', 404);
    if (actor.role !== 'ADMIN' && d.member_id !== actor.memberId) throw new AppError('FORBIDDEN', 'Not your device', 403);
    tx(db, () => {
      run(db, 'UPDATE devices SET revoked_at = ? WHERE id = ?', nowIso(), id);
      run(db, 'UPDATE sessions SET revoked_at = ? WHERE device_id = ? AND revoked_at IS NULL', nowIso(), id);
      run(db, 'DELETE FROM push_subscriptions WHERE device_id = ?', id);
      audit(db, actor, 'revoke', 'device', id, undefined, undefined);
    });
    return { ok: true };
  });
}
