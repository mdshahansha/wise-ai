import { createSign } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { z } from 'zod';

/** What a device shows. `path` is where a tap opens the app; it never holds a name or an amount. */
export interface PushMessage { title: string; body: string; path: string; tag: string }
export interface PushTarget { kind: 'WEB' | 'FCM'; address: string; p256dh: string | null; auth: string | null }
/** gone: the address is dead and should be forgotten. failed: try again with the next alert. */
export type PushResult = 'sent' | 'gone' | 'failed';
export interface PushSenders {
  web: { publicKey: string; send: (t: PushTarget, m: PushMessage) => Promise<PushResult> } | null;
  fcm: { send: (t: PushTarget, m: PushMessage) => Promise<PushResult> } | null;
}
export const noPush: PushSenders = { web: null, fcm: null };

const TIMEOUT_MS = 10_000;
const TTL_SECONDS = 24 * 3600;

/**
 * Browsers hand the host an address to post to. Only the browser makers' own push services are
 * accepted, so a signed-in device can never make the host call some other machine.
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^(.+\.)?push\.services\.mozilla\.com$/, /^(.+\.)?push\.apple\.com$/, /^(.+\.)?notify\.windows\.com$/];
export function isPushEndpoint(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.port === '' && !u.username && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch { return false; }
}

const vapidSchema = z.object({ publicKey: z.string().min(1), privateKey: z.string().min(1) });

/** Web Push. The key pair is made once and kept in the data folder, outside the repository. */
export function webPushSender(dir: string, subject: string): NonNullable<PushSenders['web']> {
  const file = join(dir, 'vapid.json');
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(file, JSON.stringify(generateVAPIDKeys()), { mode: 0o600 });
  }
  const keys = vapidSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  return {
    publicKey: keys.publicKey,
    send: async (t, m) => {
      if (!isPushEndpoint(t.address)) return 'gone';
      try {
        await sendNotification({ endpoint: t.address, keys: { p256dh: t.p256dh!, auth: t.auth! } }, JSON.stringify(m),
          { vapidDetails: { subject, ...keys }, TTL: TTL_SECONDS, timeout: TIMEOUT_MS, urgency: 'high' });
        return 'sent';
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        return status === 404 || status === 410 ? 'gone' : 'failed';
      }
    },
  };
}

const accountSchema = z.object({ project_id: z.string().regex(/^[a-z0-9-]+$/), client_email: z.string().email(), private_key: z.string().includes('PRIVATE KEY') });
const b64 = (v: string | Buffer) => Buffer.from(v).toString('base64url');

/** Firebase Cloud Messaging (Android, and iPhone through APNs). Uses the service account file you download from Firebase. */
export function fcmSender(file: string, fetcher: typeof fetch = fetch): NonNullable<PushSenders['fcm']> {
  const acc = accountSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  let token: { value: string; until: number } | null = null;
  const accessToken = async (): Promise<string> => {
    if (token && token.until > Date.now()) return token.value;
    const now = Math.floor(Date.now() / 1000);
    const claim = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(JSON.stringify({
      iss: acc.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
    }))}`;
    const assertion = `${claim}.${b64(createSign('RSA-SHA256').update(claim).sign(acc.private_key))}`;
    const r = await fetcher('https://oauth2.googleapis.com/token', {
      method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS), body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    });
    if (!r.ok) throw new Error(`Firebase sign-in failed (${r.status})`);
    const j = (await r.json()) as { access_token: string; expires_in: number };
    token = { value: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 };
    return token.value;
  };
  return {
    send: async (t, m) => {
      try {
        const r = await fetcher(`https://fcm.googleapis.com/v1/projects/${acc.project_id}/messages:send`, {
          method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
          body: JSON.stringify({ message: {
            token: t.address, notification: { title: m.title, body: m.body }, data: { path: m.path },
            android: { priority: 'HIGH', ttl: `${TTL_SECONDS}s`, notification: { tag: m.tag } },
            apns: { headers: { 'apns-collapse-id': m.tag }, payload: { aps: { sound: 'default' } } },
          } }),
        });
        if (r.ok) return 'sent';
        const err = (await r.json().catch(() => null)) as { error?: { details?: { errorCode?: string }[] } } | null;
        return err?.error?.details?.some((d) => d.errorCode === 'UNREGISTERED') ? 'gone' : 'failed';
      } catch { return 'failed'; }
    },
  };
}

/** Turns on whatever has been set up. A broken file disables that channel with a message; the host still starts. */
export function loadPushSenders(dataDir: string, subject: string | undefined, log: (m: string) => void = console.log): PushSenders {
  const dir = join(dataDir, 'push');
  const attempt = <T>(name: string, make: () => T): T | null => {
    try { return make(); } catch (e) { log(`${name} alerts are off: ${e instanceof Error ? e.message.split('\n')[0] : 'setup problem'}`); return null; }
  };
  const account = join(dir, 'firebase-service-account.json');
  return {
    web: subject ? attempt('Browser', () => webPushSender(dir, subject)) : null,
    fcm: existsSync(account) ? attempt('Mobile app', () => fcmSender(account)) : null,
  };
}
