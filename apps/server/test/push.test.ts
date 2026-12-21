import { createVerify, generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fcmSender, isPushEndpoint, loadPushSenders, type PushMessage, type PushResult, type PushTarget } from '../src/push/senders';
import { login, setupFlat, type Client } from './harness';

const ENDPOINT = (n: string) => `https://fcm.googleapis.com/fcm/send/${n}`;
async function ctx(result: PushResult | Error = 'sent') {
  const sent: { to: PushTarget; m: PushMessage }[] = [];
  const send = async (to: PushTarget, m: PushMessage) => { sent.push({ to, m }); if (result instanceof Error) throw result; return result; };
  const c = await setupFlat({ push: { web: { publicKey: 'PUB', send }, fcm: { send } } });
  const [riya, kabir] = c.members as [Client, Client];
  const on = (who: Client, name: string, extra: object = {}) => who.send('PUT', '/api/v1/push', { kind: 'WEB', address: ENDPOINT(name), p256dh: 'k', auth: 'a', ...extra });
  const pay = async (from: Client, to: Client) => (await from.send('POST', '/api/v1/payments', { idempotencyKey: randomUUID(), fromMemberId: from.memberId, toMemberId: to.memberId, amount: 12345, paidOn: '2026-12-05', method: 'UPI' })).json();
  const settle = () => new Promise((r) => setTimeout(r, 10));
  return { ...c, riya, kabir, sent, on, pay, settle };
}

describe('device alerts', () => {
  it('reaches only the owner, with no name or amount unless they ask for it', async () => {
    const { admin, riya, kabir, sent, on, pay, settle } = await ctx();
    expect((await on(admin, 'admin')).json()).toEqual({ webKey: 'PUB', mobile: true, on: true, showDetails: false });
    await on(kabir, 'kabir');
    const p = await pay(riya, admin);
    await settle();
    expect(sent.map((s) => s.to.address)).toEqual([ENDPOINT('admin')]);
    expect(sent[0]!.m).toEqual({ title: 'FlatMate', body: 'You have a payment update.', path: `/payments?payment=${p.id}`, tag: p.id });
    expect(JSON.stringify(sent[0]!.m)).not.toMatch(/Riya|123/);

    await on(admin, 'admin', { showDetails: true });
    await pay(riya, admin);
    await settle();
    expect(sent[1]!.m.body).toBe('Riya says they paid you ₹123.45. Did you receive it?');
    expect((await riya.get(`/api/v1/payments/${p.id}`)).json().id).toBe(p.id);
  });

  it('uses the device language', async () => {
    const { admin, riya, sent, pay, settle } = await ctx();
    await admin.send('PUT', '/api/v1/push', { kind: 'FCM', address: 'x'.repeat(40), locale: 'ar' });
    await pay(riya, admin); await settle();
    expect(sent[0]!.m.body).toBe('لديك تحديث بخصوص دفعة.');
  });

  it('stops when turned off, after sign-out, after a device is revoked, and when a member leaves', async () => {
    const { app, admin, riya, sent, on, pay, settle } = await ctx();
    const count = async () => { sent.length = 0; await pay(riya, admin); await settle(); return sent.length; };
    await on(admin, 'a1');
    expect(await count()).toBe(1);
    await admin.send('DELETE', '/api/v1/push');
    expect(await count()).toBe(0);

    const second = await login(app, 'aarav');
    await on(second, 'a2');
    expect(await count()).toBe(1);
    await second.send('POST', '/api/v1/auth/logout', {});
    expect(await count()).toBe(0);

    const third = await login(app, 'aarav');
    await on(third, 'a3');
    await admin.send('POST', `/api/v1/devices/${third.deviceId}/revoke`, {});
    expect(await count()).toBe(0);

    await on(riya, 'r1');
    const p = await pay(riya, admin);
    const m = (await admin.get('/api/v1/members')).json().find((x: { id: string }) => x.id === riya.memberId);
    await admin.send('PATCH', `/api/v1/members/${m.id}`, { version: m.version, active: false });
    sent.length = 0;
    await admin.send('POST', `/api/v1/payments/${p.id}/verify`, { decision: 'VERIFIED' });
    await settle();
    expect(sent).toEqual([]);
  });

  it('an address belongs to whoever signed in last on that device', async () => {
    const { admin, riya, kabir, sent, on, pay, settle } = await ctx();
    await on(admin, 'shared'); await on(kabir, 'shared');
    await pay(riya, admin); await settle();
    expect(sent).toEqual([]);
  });

  it('a failing or dead push service never breaks payments or in-app notifications', async () => {
    for (const r of [new Error('down'), 'failed', 'gone'] as const) {
      const { admin, riya, on, pay, settle } = await ctx(r);
      await on(admin, 'x');
      expect((await pay(riya, admin)).status).toBe('PENDING_VERIFICATION');
      await settle();
      expect((await admin.get('/api/v1/notifications')).json().unread).toBe(1);
      expect((await admin.get('/api/v1/push')).json().on).toBe(r !== 'gone');
    }
  });

  it('works without any setup, and refuses to subscribe then', async () => {
    const { admin } = await setupFlat();
    expect((await admin.get('/api/v1/push')).json()).toEqual({ webKey: null, mobile: false, on: false, showDetails: false });
    expect((await admin.send('PUT', '/api/v1/push', { kind: 'FCM', address: 'x'.repeat(40) })).statusCode).toBe(400);
  });

  it('accepts only real push services as an address', async () => {
    for (const ok of [ENDPOINT('a'), 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/x', 'https://wns2-par02p.notify.windows.com/w/?t=x']) expect(isPushEndpoint(ok)).toBe(true);
    for (const bad of ['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com.evil.test/x', 'https://fcm.googleapis.com:8443/x', 'https://evilpush.apple.com/x', 'nope']) expect(isPushEndpoint(bad)).toBe(false);
    const { admin } = await ctx();
    expect((await admin.send('PUT', '/api/v1/push', { kind: 'WEB', address: 'https://192.168.1.1/x', p256dh: 'k', auth: 'a' })).statusCode).toBe(400);
  });
});

describe('push setup files', () => {
  it('makes a private browser key once, and survives a broken Firebase file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fm-push-'));
    const a = loadPushSenders(dir, 'https://host.test');
    expect(loadPushSenders(dir, 'https://host.test').web!.publicKey).toBe(a.web!.publicKey);
    expect(statSync(join(dir, 'push/vapid.json')).mode & 0o077).toBe(0);
    expect(a.fcm).toBeNull();
    writeFileSync(join(dir, 'push/firebase-service-account.json'), '{}');
    const log = vi.fn();
    expect(loadPushSenders(dir, undefined, log)).toEqual({ web: null, fcm: null });
    expect(log).toHaveBeenCalledOnce();
  });

  it('signs in to Firebase with the service account and reports dead tokens', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const file = join(mkdtempSync(join(tmpdir(), 'fm-fcm-')), 'a.json');
    writeFileSync(file, JSON.stringify({ project_id: 'flat-1', client_email: 'x@flat-1.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }));
    const calls: [string, RequestInit][] = [];
    let dead = false;
    const f = (async (u: string, i: RequestInit) => {
      calls.push([u, i]);
      if (u.includes('oauth2')) return Response.json({ access_token: 'T', expires_in: 3600 });
      return dead ? Response.json({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }, { status: 404 }) : Response.json({});
    }) as unknown as typeof fetch;
    const s = fcmSender(file, f);
    const t = { kind: 'FCM' as const, address: 'tok', p256dh: null, auth: null };
    const m = { title: 't', body: 'b', path: '/payments?payment=1', tag: '1' };
    expect(await s.send(t, m)).toBe('sent');
    const [h, c, sig] = (calls[0]![1].body as URLSearchParams).get('assertion')!.split('.');
    expect(createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(sig!, 'base64url'))).toBe(true);
    expect(calls[1]![0]).toBe('https://fcm.googleapis.com/v1/projects/flat-1/messages:send');
    expect(JSON.parse(calls[1]![1].body as string).message).toMatchObject({ token: 'tok', data: { path: m.path } });
    dead = true;
    expect(await s.send(t, m)).toBe('gone');
    expect(calls.filter(([u]) => u.includes('oauth2'))).toHaveLength(1);
    expect(readFileSync(file, 'utf8')).toContain('flat-1');
  });
});
