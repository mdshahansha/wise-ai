import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { SyncPullResponse } from '@flatmate/shared';
import { all, get, type DB } from '../database/db';
import { AppError } from '../errors';
import { requireActor } from '../core/context';
import { changeBus } from '../core/changes';

const pullQuery = z.object({
  cursor: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(500),
});

const KEEPALIVE_MS = 25_000;

export function registerSyncRoutes(app: FastifyInstance, db: DB): void {
  const head = () => get<{ seq: number | null }>(db, 'SELECT MAX(seq) AS seq FROM change_logs')?.seq ?? 0;

  /**
   * Change feed. Each entry says which record changed and its new version; devices refresh the
   * affected data. A cursor ahead of the host means the host database was replaced (restore):
   * 410 tells the device to drop its saved copy and start again.
   */
  app.get('/api/v1/sync/pull', async (req): Promise<SyncPullResponse> => {
    const actor = requireActor(req);
    const { cursor, limit } = pullQuery.parse(req.query);
    const latest = head();
    // No cursor: a new device starts from now; it already loads current data page by page.
    if (cursor === undefined) return { changes: [], nextCursor: latest, hasMore: false };
    if (cursor > latest) throw new AppError('GONE', 'The host data was replaced. This device will reload.', 410, { latest });
    const rows = all<{ seq: number; entity: string; record_id: string; op: 'UPSERT' | 'DELETE'; version: number }>(db,
      `SELECT seq, entity, record_id, op, version FROM change_logs
       WHERE seq > ? AND (visible_to IS NULL OR visible_to = ?) ORDER BY seq LIMIT ?`, cursor, actor.memberId, limit + 1);
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    return {
      changes: page.map((r) => ({ seq: r.seq, entity: r.entity, recordId: r.record_id, op: r.op, version: r.version })),
      // Hidden rows still advance the cursor, so a device never re-reads them.
      nextCursor: hasMore ? page[page.length - 1]!.seq : latest,
      hasMore,
    };
  });

  /** Server-sent events: `changed` with the latest cursor whenever anyone saves something. */
  app.get('/api/v1/sync/events', (req, reply) => {
    requireActor(req);
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const send = () => res.write(`event: changed\ndata: ${JSON.stringify({ cursor: head() })}\n\n`);
    send();
    const ping = setInterval(() => res.write(': keep-alive\n\n'), KEEPALIVE_MS);
    changeBus.on('changed', send);
    req.raw.on('close', () => { clearInterval(ping); changeBus.off('changed', send); });
  });
}
