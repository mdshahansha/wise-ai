import { describe, expect, it } from 'vitest';
import { setupFlat } from './harness';

const PUBLIC = new Set(['GET /api/v1/health', 'GET /api/v1/setup/status', 'POST /api/v1/setup', 'POST /api/v1/auth/login']);
const ADMIN_ONLY = new Set([
  'GET /api/v1/admin/backups', 'POST /api/v1/admin/backups', 'POST /api/v1/categories', 'POST /api/v1/members', 'PATCH /api/v1/members/:id',
  'POST /api/v1/payments/:id/reverse', 'GET /api/v1/audit', 'POST /api/v1/periods/:ym/generate-rent', 'POST /api/v1/periods/:ym/close',
  'POST /api/v1/rentomojo/items', 'PATCH /api/v1/rentomojo/items/:id', 'POST /api/v1/rentomojo/items/:id/price', 'POST /api/v1/rentomojo/items/:id/return',
  'POST /api/v1/rentomojo/months/:ym/generate', 'POST /api/v1/rentomojo/months/:ym/confirm', 'POST /api/v1/rooms', 'PATCH /api/v1/rooms/:id',
  'DELETE /api/v1/rooms/:id', 'POST /api/v1/rooms/:id/rent-schedules', 'POST /api/v1/rooms/:id/assignments', 'POST /api/v1/assignments/:id/end',
]);
const ID = '00000000-0000-4000-8000-000000000000';
const fill = (url: string) => url.replace(':ym', '2026-12').replace(/:[a-zA-Z]+/g, ID);
const key = (r: { method: string; url: string }) => `${r.method} ${r.url}`;

describe('authorization matrix (every registered API route)', () => {
  it('no route except the public ones answers without a session', async () => {
    const { app } = await setupFlat();
    expect(app.apiRoutes.length).toBeGreaterThan(50);
    const failures: string[] = [];
    for (const r of app.apiRoutes) {
      if (PUBLIC.has(key(r))) continue;
      const res = await app.inject({ method: r.method as 'GET', url: fill(r.url), headers: { 'x-flatmate': '1' }, payload: r.method === 'GET' ? undefined : {} });
      if (res.statusCode !== 401) failures.push(`${key(r)} → ${res.statusCode}`);
    }
    expect(failures).toEqual([]);
  });

  it('every mutation needs the CSRF header, even when signed in', async () => {
    const { app, admin } = await setupFlat();
    const failures: string[] = [];
    for (const r of app.apiRoutes.filter((x) => x.method !== 'GET')) {
      const res = await app.inject({ method: r.method as 'POST', url: fill(r.url), headers: { cookie: admin.cookie }, payload: {} });
      if (res.statusCode !== 403) failures.push(`${key(r)} → ${res.statusCode}`);
    }
    expect(failures).toEqual([]);
  });

  it('members get 403 on every admin route, and the admin list matches the app', async () => {
    const { app, members: [riya] } = await setupFlat();
    const admin = app.apiRoutes.filter((x) => ADMIN_ONLY.has(key(x)));
    expect(admin.map(key).sort()).toEqual([...ADMIN_ONLY].sort());
    const failures: string[] = [];
    for (const r of admin) {
      const res = r.method === 'GET' ? await riya!.get(fill(r.url)) : await riya!.send(r.method as 'POST', fill(r.url), {});
      if (res.statusCode !== 403) failures.push(`${key(r)} → ${res.statusCode}`);
    }
    expect(failures).toEqual([]);
  });
});
