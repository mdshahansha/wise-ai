import type { FastifyInstance } from 'fastify';
import type { NotificationDto, NotificationsDto } from '@flatmate/shared';
import { z } from 'zod';
import { all, get, run, tx, type DB } from '../database/db';
import { recordChange, requireActor } from '../core/context';
import { nowIso } from '../utils';
import { isCancelled } from './payments';

interface Row {
  id: string; kind: NotificationDto['kind']; created_at: string; read_at: string | null; payment_id: string; from_member_id: string; to_member_id: string;
  created_by: string; verified_by: string | null; amount_paise: number; paid_on: string; status: NotificationDto['payment']['status'];
  group_id: string | null; group_name: string | null;
}

/** Every query is limited to the signed-in member, so nobody can read another person's notifications. */
export function registerNotificationRoutes(app: FastifyInstance, db: DB): void {
  app.get('/api/v1/notifications', async (req): Promise<NotificationsDto> => {
    const actor = requireActor(req);
    const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) }).parse(req.query);
    // A notification points at a flat payment or a group payment; either way it belongs to this member only.
    const items = all<Row>(db, `SELECT n.id, n.kind, n.created_at, n.read_at, COALESCE(n.payment_id, n.group_payment_id) AS payment_id,
          COALESCE(p.from_member_id, gp.from_member_id) AS from_member_id, COALESCE(p.to_member_id, gp.to_member_id) AS to_member_id,
          COALESCE(p.created_by, gp.created_by) AS created_by, COALESCE(p.verified_by, gp.verified_by) AS verified_by,
          COALESCE(p.amount_paise, gp.amount_paise) AS amount_paise, COALESCE(p.paid_on, gp.paid_on) AS paid_on, COALESCE(p.status, gp.status) AS status,
          g.id AS group_id, g.name AS group_name
        FROM notifications n LEFT JOIN payments p ON p.id = n.payment_id LEFT JOIN group_payments gp ON gp.id = n.group_payment_id LEFT JOIN groups g ON g.id = gp.group_id
        WHERE n.member_id = ? ORDER BY n.created_at DESC, n.rowid DESC LIMIT ?`, actor.memberId, limit);
    const unread = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM notifications WHERE member_id = ? AND read_at IS NULL', actor.memberId)!.n;
    return {
      unread,
      items: items.map((r): NotificationDto => ({
        id: r.id, kind: r.kind, createdAt: r.created_at, readAt: r.read_at, group: r.group_id ? { id: r.group_id, name: r.group_name! } : null,
        payment: { id: r.payment_id, fromMemberId: r.from_member_id, toMemberId: r.to_member_id, createdBy: r.created_by, amount: r.amount_paise, paidOn: r.paid_on, status: r.status, cancelled: isCancelled(r) },
      })),
    };
  });

  app.post('/api/v1/notifications/read', async (req) => {
    const actor = requireActor(req);
    const { ids } = z.object({ ids: z.array(z.string().uuid()).max(200).optional() }).parse(req.body ?? {});
    tx(db, () => {
      const now = nowIso();
      const changed = ids
        ? ids.reduce((n, id) => n + Number(run(db, 'UPDATE notifications SET read_at = ? WHERE id = ? AND member_id = ? AND read_at IS NULL', now, id, actor.memberId).changes), 0)
        : Number(run(db, 'UPDATE notifications SET read_at = ? WHERE member_id = ? AND read_at IS NULL', now, actor.memberId).changes);
      if (changed) recordChange(db, 'notification', actor.memberId, 2, 'UPSERT', actor.memberId);
    });
    return { ok: true };
  });
}
