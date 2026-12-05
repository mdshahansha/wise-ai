import type { FastifyRequest } from 'fastify';
import { run, type DB } from '../database/db';
import { AppError } from '../errors';
import { newId, nowIso } from '../utils';
import { signalChange } from './changes';

export interface Actor {
  memberId: string;
  flatId: string;
  role: 'ADMIN' | 'MEMBER';
  deviceId: string;
  sessionId: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    actor?: Actor;
  }
}

export function requireActor(req: FastifyRequest): Actor {
  if (!req.actor) throw new AppError('UNAUTHORIZED', 'Sign in required', 401);
  return req.actor;
}

export function requireAdmin(req: FastifyRequest): Actor {
  const actor = requireActor(req);
  if (actor.role !== 'ADMIN') throw new AppError('FORBIDDEN', 'Admin permission required', 403);
  return actor;
}

/** Append to the audit log. Call inside the same transaction as the change. */
export function audit(db: DB, actor: Actor | null, action: string, entity: string, entityId: string | null, before: unknown, after: unknown): void {
  run(db, 'INSERT INTO audit_logs (id, actor_member_id, device_id, action, entity, entity_id, before_json, after_json, at) VALUES (?,?,?,?,?,?,?,?,?)',
    newId(), actor?.memberId ?? null, actor?.deviceId ?? null, action, entity, entityId,
    before === undefined ? null : JSON.stringify(before), after === undefined ? null : JSON.stringify(after), nowIso());
}

/** Record a change for cursor-based sync. Devices pull these by cursor and refresh what changed. */
export function recordChange(db: DB, entity: string, recordId: string, version: number, op: 'UPSERT' | 'DELETE' = 'UPSERT', visibleTo: string | null = null): void {
  run(db, 'INSERT INTO change_logs (entity, record_id, op, version, visible_to, at) VALUES (?,?,?,?,?,?)', entity, recordId, op, version, visibleTo, nowIso());
  signalChange();
}

export function notFound(what: string): AppError {
  return new AppError('NOT_FOUND', `${what} not found`, 404);
}

export function versionConflict(entity: string, current: number): AppError {
  return new AppError('CONFLICT', `This ${entity} was changed by someone else. Reload and try again.`, 409, { currentVersion: current });
}
