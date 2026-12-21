import type { FastifyInstance } from 'fastify';
import type { PushStatusDto } from '@flatmate/shared';
import { pushSubscribeRequest } from '@flatmate/shared';
import { get, run, tx, type DB } from '../database/db';
import { requireActor } from '../core/context';
import { AppError } from '../errors';
import { pushBus, pushNotification, pushTest } from '../push/dispatch';
import { isPushEndpoint, type PushSenders } from '../push/senders';
import { nowIso } from '../utils';

/** Device alerts for the signed-in device only. Subscribing is always the member's own choice, made in Settings. */
export function registerPushRoutes(app: FastifyInstance, db: DB, senders: PushSenders): void {
  const status = (deviceId: string): PushStatusDto => {
    const s = get<{ show_details: number }>(db, 'SELECT show_details FROM push_subscriptions WHERE device_id = ?', deviceId);
    return { webKey: senders.web?.publicKey ?? null, mobile: !!senders.fcm, on: !!s, showDetails: !!s?.show_details };
  };

  app.get('/api/v1/push', async (req) => status(requireActor(req).deviceId));

  app.put('/api/v1/push', async (req) => {
    const actor = requireActor(req);
    const b = pushSubscribeRequest.parse(req.body);
    if (b.kind === 'WEB' ? !senders.web : !senders.fcm) throw new AppError('VALIDATION', 'Device alerts are not set up on the host yet', 400);
    if (b.kind === 'WEB' && !isPushEndpoint(b.address)) throw new AppError('VALIDATION', 'This browser’s push service is not supported', 400);
    tx(db, () => {
      // The same browser or phone signed in as someone else: the address moves to whoever is signed in now.
      run(db, 'DELETE FROM push_subscriptions WHERE address = ? AND device_id != ?', b.address, actor.deviceId);
      const now = nowIso();
      run(db, `INSERT INTO push_subscriptions (device_id, member_id, kind, address, p256dh, auth, locale, show_details, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT (device_id) DO UPDATE SET member_id = excluded.member_id, kind = excluded.kind, address = excluded.address, p256dh = excluded.p256dh,
          auth = excluded.auth, locale = excluded.locale, show_details = excluded.show_details, updated_at = excluded.updated_at`,
        actor.deviceId, actor.memberId, b.kind, b.address, b.kind === 'WEB' ? b.p256dh : null, b.kind === 'WEB' ? b.auth : null, b.locale, b.showDetails ? 1 : 0, now, now);
    });
    return status(actor.deviceId);
  });

  app.delete('/api/v1/push', async (req) => {
    const actor = requireActor(req);
    run(db, 'DELETE FROM push_subscriptions WHERE device_id = ?', actor.deviceId);
    return status(actor.deviceId);
  });

  app.post('/api/v1/push/test', async (req) => {
    const actor = requireActor(req);
    const result = await pushTest(db, senders, actor.deviceId);
    if (result !== 'sent') throw new AppError('VALIDATION', 'The alert could not be sent. Check that the host is online, then turn alerts off and on again.', 400);
    return { ok: true };
  });

  if (!senders.web && !senders.fcm) return;
  const onNotification = (id: string) => { pushNotification(db, senders, id).catch(() => undefined); };
  pushBus.on('notification', onNotification);
  app.addHook('onClose', async () => { pushBus.off('notification', onNotification); });
}
