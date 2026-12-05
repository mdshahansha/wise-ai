import { chmodSync, mkdirSync, readdirSync, rmSync as rmFile, statSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { BackupDto } from '@flatmate/shared';
import { run, type DB } from '../database/db';
import { audit, requireAdmin } from '../core/context';

const NAME = /^flatmate-\d{8}-\d{6}\.sqlite$/;
const KEEP = 30;

/** Consistent copy of the live database, made with VACUUM INTO while the host keeps running. */
export function createBackup(db: DB, dir: string, now = new Date()): BackupDto {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const name = `flatmate-${stamp}.sqlite`;
  const path = join(dir, name);
  run(db, 'VACUUM INTO ?', path);
  try { chmodSync(path, 0o600); } catch { /* ignore on Windows */ }
  pruneBackups(dir);
  return { name, sizeBytes: statSync(path).size, createdAt: now.toISOString() };
}

export function listBackups(dir: string): BackupDto[] {
  let names: string[];
  try { names = readdirSync(dir).filter((n) => NAME.test(n)); } catch { return []; }
  return names.sort().reverse().map((name) => {
    const st = statSync(join(dir, name));
    return { name, sizeBytes: st.size, createdAt: st.mtime.toISOString() };
  });
}

/** Keeps the newest 30 backups. Older files are removed; backups are copies, never the live data. */
function pruneBackups(dir: string): void {
  for (const b of listBackups(dir).slice(KEEP)) {
    try { rmFile(join(dir, b.name)); } catch { /* ignore */ }
  }
}

export function registerBackupRoutes(app: FastifyInstance, db: DB, dataDir: string | undefined): void {
  const dir = dataDir ? join(dataDir, 'backups') : undefined;

  app.get('/api/v1/admin/backups', async (req) => {
    requireAdmin(req);
    return dir ? listBackups(dir) : [];
  });

  app.post('/api/v1/admin/backups', async (req, reply) => {
    const actor = requireAdmin(req);
    if (!dir) return reply.status(400).send({ error: { code: 'VALIDATION', message: 'Backups need a data folder' } });
    const b = createBackup(db, dir);
    audit(db, actor, 'backup', 'database', null, undefined, { name: b.name });
    return reply.status(201).send(b);
  });
}
