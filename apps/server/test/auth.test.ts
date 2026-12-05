import { describe, expect, it } from 'vitest';
import { all } from '../src/database/db';
import { client, cookieOf, login, PASSWORD, setupFlat } from './harness';

describe('auth & authorization', () => {
  it('[S1] four members log in independently with separate sessions', async () => {
    const { app, admin, members } = await setupFlat();
    const all4 = [admin, ...members];
    const ids = new Set<string>();
    for (const c of all4) {
      const me = (await c.get('/api/v1/auth/me')).json();
      ids.add(me.member.id);
    }
    expect(ids.size).toBe(4);
    expect(new Set(all4.map((c) => c.cookie)).size).toBe(4);
    const list = (await members[0]!.get('/api/v1/members')).json();
    expect(list).toHaveLength(4);
    expect(JSON.stringify(list)).not.toContain('password');
    await app.close();
  });

  it('setup can only run once', async () => {
    const { app } = await setupFlat();
    const r = await client(app).send('POST', '/api/v1/setup', { flatName: 'X', displayName: 'Y', username: 'yy1', password: PASSWORD });
    expect(r.statusCode).toBe(403);
  });

  it('passwords are hashed, never stored in plaintext', async () => {
    const { db } = await setupFlat();
    const rows = all<{ password_hash: string }>(db, 'SELECT password_hash FROM user_credentials');
    for (const r of rows) {
      expect(r.password_hash.startsWith('scrypt$')).toBe(true);
      expect(r.password_hash).not.toContain(PASSWORD);
    }
  });

  it('wrong password rejected; account locks after 5 failures', async () => {
    const { app } = await setupFlat();
    const anon = client(app);
    for (let i = 0; i < 5; i++) {
      expect((await anon.send('POST', '/api/v1/auth/login', { username: 'riya', password: 'wrong-password' })).statusCode).toBe(401);
    }
    const locked = await anon.send('POST', '/api/v1/auth/login', { username: 'riya', password: PASSWORD });
    expect(locked.statusCode).toBe(429);
  });

  it('unknown user gets the same error as wrong password', async () => {
    const { app } = await setupFlat();
    const r = await client(app).send('POST', '/api/v1/auth/login', { username: 'nobody', password: 'whatever-123' });
    expect(r.statusCode).toBe(401);
    expect(r.json().error.message).toBe('Incorrect username or password');
  });

  it('session cookie is HttpOnly, Secure, SameSite=Strict', async () => {
    const { app } = await setupFlat();
    const r = await client(app).send('POST', '/api/v1/auth/login', { username: 'riya', password: PASSWORD });
    const c = String(r.headers['set-cookie']);
    expect(c).toMatch(/HttpOnly/);
    expect(c).toMatch(/Secure/);
    expect(c).toMatch(/SameSite=Strict/);
  });

  it('requests without session are rejected', async () => {
    const { app } = await setupFlat();
    expect((await client(app).get('/api/v1/members')).statusCode).toBe(401);
  });

  it('mutations without CSRF header are rejected', async () => {
    const { app, admin } = await setupFlat();
    const r = await app.inject({ method: 'POST', url: '/api/v1/rooms', headers: { cookie: admin.cookie }, payload: { name: 'X', monthlyRent: 1, effectiveFrom: '2026-12-01' } });
    expect(r.statusCode).toBe(403);
  });

  it('logout revokes the session', async () => {
    const { members } = await setupFlat();
    const riya = members[0]!;
    expect((await riya.send('POST', '/api/v1/auth/logout')).statusCode).toBe(200);
    expect((await riya.get('/api/v1/auth/me')).statusCode).toBe(401);
  });

  it('device registration is reused on re-login and revocation blocks it', async () => {
    const { app, admin, members } = await setupFlat();
    const riya = members[0]!;
    const again = await login(app, 'riya', PASSWORD, riya.deviceId);
    expect(again.deviceId).toBe(riya.deviceId);
    expect((await admin.send('POST', `/api/v1/devices/${riya.deviceId}/revoke`)).statusCode).toBe(200);
    expect((await again.get('/api/v1/auth/me')).statusCode).toBe(401);
    const r = await client(app).send('POST', '/api/v1/auth/login', { username: 'riya', password: PASSWORD, deviceId: riya.deviceId });
    expect(r.statusCode).toBe(403);
    // A fresh device still works.
    const fresh = await client(app).send('POST', '/api/v1/auth/login', { username: 'riya', password: PASSWORD });
    expect(fresh.statusCode).toBe(200);
    expect(cookieOf(fresh)).toBeTruthy();
  });

  it('[S21] members cannot perform admin operations', async () => {
    const { admin, members } = await setupFlat();
    const riya = members[0]!;
    const room = (await admin.send('POST', '/api/v1/rooms', { name: 'R1', monthlyRent: 500000, effectiveFrom: '2026-12-01' })).json();
    const forbidden: [Parameters<typeof riya.send>[0], string, unknown][] = [
      ['POST', '/api/v1/members', { displayName: 'Z', username: 'zzz', password: PASSWORD }],
      ['PATCH', `/api/v1/members/${admin.memberId}`, { version: 1, role: 'MEMBER' }],
      ['POST', '/api/v1/rooms', { name: 'R2', monthlyRent: 1, effectiveFrom: '2026-12-01' }],
      ['PATCH', `/api/v1/rooms/${room.id}`, { version: 1, name: 'Hack' }],
      ['DELETE', `/api/v1/rooms/${room.id}`, undefined],
      ['POST', `/api/v1/rooms/${room.id}/rent-schedules`, { monthlyRent: 1, effectiveFrom: '2027-01-01' }],
      ['POST', `/api/v1/rooms/${room.id}/assignments`, { memberId: riya.memberId, startDate: '2026-12-01' }],
      ['POST', '/api/v1/periods/2026-12/generate-rent', undefined],
      ['POST', '/api/v1/periods/2026-12/close', undefined],
      ['POST', '/api/v1/categories', { name: 'X', icon: 'wallet', kind: 'EXTRA' }],
      ['POST', `/api/v1/members/${admin.memberId}/password`, { password: 'new-password-123' }],
    ];
    for (const [m, url, body] of forbidden) {
      const r = await riya.send(m, url, body);
      expect(r.statusCode, `${m} ${url}`).toBe(403);
    }
  });

  it('cannot remove the last admin', async () => {
    const { admin } = await setupFlat();
    const r = await admin.send('PATCH', `/api/v1/members/${admin.memberId}`, { version: 1, role: 'MEMBER' });
    expect(r.statusCode).toBe(400);
  });

  it('deactivated member is signed out and cannot log in', async () => {
    const { app, admin, members } = await setupFlat();
    const riya = members[0]!;
    expect((await admin.send('PATCH', `/api/v1/members/${riya.memberId}`, { version: 1, active: false })).statusCode).toBe(200);
    expect((await riya.get('/api/v1/auth/me')).statusCode).toBe(401);
    expect((await client(app).send('POST', '/api/v1/auth/login', { username: 'riya', password: PASSWORD })).statusCode).toBe(401);
  });

  it('audit log is append-only', async () => {
    const { db } = await setupFlat();
    expect(() => db.exec('UPDATE audit_logs SET action = 1')).toThrow(/append-only/);
    expect(() => db.exec('DELETE FROM audit_logs')).toThrow(/append-only/);
  });
});
