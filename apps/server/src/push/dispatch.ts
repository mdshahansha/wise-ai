import { EventEmitter } from 'node:events';
import { formatRupees } from '@flatmate/financial-engine';
import { all, get, run, type DB } from '../database/db';
import { nowIso } from '../utils';
import type { NotificationKind } from '../core/notify';
import type { PushMessage, PushSenders, PushTarget } from './senders';

/** Carries only a notification id, after the change that created it has been saved. */
export const pushBus = new EventEmitter();
pushBus.setMaxListeners(100);
export const queuePush = (notificationId: string) => queueMicrotask(() => pushBus.emit('notification', notificationId));

type Locale = 'en' | 'ar' | 'ur';
const TEXT: Record<Locale, { title: string; generic: string; test: string } & Record<NotificationKind, (p: { from: string; to: string; amount: string }) => string>> = {
  en: {
    title: 'FlatMate', generic: 'You have a payment update.', test: 'Alerts are working on this device.',
    PAYMENT_REQUEST: (p) => `${p.from} says they paid you ${p.amount}. Did you receive it?`,
    PAYMENT_APPROVED: (p) => `${p.to} received ${p.amount} from ${p.from}.`,
    PAYMENT_REJECTED: (p) => `${p.to} says ${p.amount} from ${p.from} has not arrived.`,
  },
  ar: {
    title: 'FlatMate', generic: 'لديك تحديث بخصوص دفعة.', test: 'التنبيهات تعمل على هذا الجهاز.',
    PAYMENT_REQUEST: (p) => `يقول ${p.from} إنه دفع لك ${p.amount}. هل استلمته؟`,
    PAYMENT_APPROVED: (p) => `استلم ${p.to} مبلغ ${p.amount} من ${p.from}.`,
    PAYMENT_REJECTED: (p) => `يقول ${p.to} إن مبلغ ${p.amount} من ${p.from} لم يصل.`,
  },
  ur: {
    title: 'FlatMate', generic: 'آپ کی ایک ادائیگی کی اطلاع ہے۔', test: 'اس ڈیوائس پر الرٹس کام کر رہے ہیں۔',
    PAYMENT_REQUEST: (p) => `${p.from} کا کہنا ہے کہ آپ کو ${p.amount} ادا کیے۔ کیا رقم ملی؟`,
    PAYMENT_APPROVED: (p) => `${p.to} کو ${p.from} سے ${p.amount} مل گئے۔`,
    PAYMENT_REJECTED: (p) => `${p.to} کا کہنا ہے کہ ${p.from} کے ${p.amount} نہیں ملے۔`,
  },
};
const localeOf = (s: string): Locale => (s === 'ar' || s === 'ur' ? s : 'en');

interface Sub { device_id: string; kind: 'WEB' | 'FCM'; address: string; p256dh: string | null; auth: string | null; locale: string; show_details: number }
/** Only devices that are still signed in: the session is live, the device not revoked, the member active. */
const LIVE = `EXISTS (SELECT 1 FROM sessions s JOIN devices d ON d.id = s.device_id JOIN members m ON m.id = s.member_id
  WHERE s.device_id = ps.device_id AND s.member_id = ps.member_id AND s.revoked_at IS NULL AND s.expires_at > ? AND d.revoked_at IS NULL AND m.active = 1)`;

async function deliver(db: DB, senders: PushSenders, sub: Sub, message: PushMessage) {
  const sender = sub.kind === 'WEB' ? senders.web : senders.fcm;
  if (!sender) return 'failed' as const;
  const target: PushTarget = sub;
  const result = await sender.send(target, message);
  // Match the address too: the device may have subscribed again while this was on its way.
  if (result === 'gone') run(db, 'DELETE FROM push_subscriptions WHERE device_id = ? AND address = ?', sub.device_id, sub.address);
  return result;
}

/** Sends one saved notification to its owner's devices. In-app notifications never depend on this. */
export async function pushNotification(db: DB, senders: PushSenders, id: string): Promise<void> {
  const n = get<{ member_id: string; kind: NotificationKind; payment_id: string; group_id: string | null; group_name: string | null; amount: number; from: string; to: string }>(db,
    `SELECT n.member_id, n.kind, COALESCE(n.payment_id, n.group_payment_id) AS payment_id, gp.group_id, g.name AS group_name,
            COALESCE(p.amount_paise, gp.amount_paise) AS amount, f.display_name AS "from", t.display_name AS "to"
       FROM notifications n LEFT JOIN payments p ON p.id = n.payment_id LEFT JOIN group_payments gp ON gp.id = n.group_payment_id LEFT JOIN groups g ON g.id = gp.group_id
       JOIN members f ON f.id = COALESCE(p.from_member_id, gp.from_member_id) JOIN members t ON t.id = COALESCE(p.to_member_id, gp.to_member_id) WHERE n.id = ?`, id);
  if (!n) return; // the change was rolled back
  const subs = all<Sub>(db, `SELECT ps.* FROM push_subscriptions ps WHERE ps.member_id = ? AND ${LIVE}`, n.member_id, nowIso());
  await Promise.all(subs.map((s) => {
    const text = TEXT[localeOf(s.locale)];
    const body = s.show_details ? text[n.kind]({ from: n.from.split(' ')[0]!, to: n.to.split(' ')[0]!, amount: formatRupees(n.amount) }) : text.generic;
    // A group name can say where someone is, so it shows only with details on.
    const title = s.show_details && n.group_name ? `${text.title} · ${n.group_name}` : text.title;
    const path = n.group_id ? `/groups/${n.group_id}?payment=${n.payment_id}` : `/payments?payment=${n.payment_id}`;
    return deliver(db, senders, s, { title, body, path, tag: n.payment_id });
  }));
}

/** A message to one device, so its owner can check alerts arrive. */
export async function pushTest(db: DB, senders: PushSenders, deviceId: string) {
  const s = get<Sub>(db, 'SELECT * FROM push_subscriptions WHERE device_id = ?', deviceId);
  return s ? deliver(db, senders, s, { title: TEXT[localeOf(s.locale)].title, body: TEXT[localeOf(s.locale)].test, path: '/settings', tag: 'test' }) : ('gone' as const);
}
