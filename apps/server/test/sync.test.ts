import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { categoryId, client, setupFlat } from './harness';

async function addExtra(c: Awaited<ReturnType<typeof setupFlat>>['admin'], title: string) {
  const r = await c.send('POST', '/api/v1/expenses', {
    source: 'EXTRA', categoryId: await categoryId(c, 'Food & Dining'), title, total: 10000, expenseDate: '2026-12-04',
    split: { method: 'EQUAL', participants: [c.memberId] }, payers: [{ memberId: c.memberId, amount: 10000 }],
  });
  expect(r.statusCode).toBe(201);
  return r.json() as { id: string };
}

describe('change feed', () => {
  it('returns changes after a cursor, pages, and resumes', async () => {
    const { admin, members: [riya] } = await setupFlat();
    const start = (await riya!.get('/api/v1/sync/pull')).json();
    expect(start).toMatchObject({ changes: [], hasMore: false });
    const cursor = start.nextCursor as number;
    expect(cursor).toBeGreaterThan(0);

    const e1 = await addExtra(admin, 'Tea');
    const e2 = await addExtra(admin, 'Snacks');
    const page1 = (await riya!.get(`/api/v1/sync/pull?cursor=${cursor}&limit=1`)).json();
    expect(page1.changes).toEqual([expect.objectContaining({ entity: 'expense', recordId: e1.id, op: 'UPSERT', version: 1 })]);
    expect(page1.hasMore).toBe(true);
    const page2 = (await riya!.get(`/api/v1/sync/pull?cursor=${page1.nextCursor}&limit=1`)).json();
    expect(page2.changes[0].recordId).toBe(e2.id);
    expect(page2.hasMore).toBe(false);
    const done = (await riya!.get(`/api/v1/sync/pull?cursor=${page2.nextCursor}`)).json();
    expect(done.changes).toEqual([]);
  });

  it('answers 410 when the device cursor is ahead of the host (database replaced)', async () => {
    const { admin } = await setupFlat();
    const r = await admin.get('/api/v1/sync/pull?cursor=999999');
    expect(r.statusCode).toBe(410);
    expect(r.json().error.code).toBe('GONE');
  });

  it('requires sign-in', async () => {
    const { app } = await setupFlat();
    expect((await client(app).get('/api/v1/sync/pull')).statusCode).toBe(401);
    expect((await client(app).get('/api/v1/sync/events')).statusCode).toBe(401);
  });

  it('streams a nudge to connected devices when someone saves', async () => {
    const { app, admin, members: [riya] } = await setupFlat();
    await app.listen({ host: '127.0.0.1', port: 0 });
    try {
      const { port } = app.server.address() as { port: number };
      const ctrl = new AbortController();
      const res = await fetch(`http://127.0.0.1:${port}/api/v1/sync/events`, { headers: { cookie: riya!.cookie }, signal: ctrl.signal });
      expect(res.headers.get('content-type')).toContain('text/event-stream');
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      const first = dec.decode((await reader.read()).value);
      const before = Number(/"cursor":(\d+)/.exec(first)![1]);
      await addExtra(admin, 'Coffee');
      const next = dec.decode((await reader.read()).value);
      expect(next).toContain('event: changed');
      expect(Number(/"cursor":(\d+)/.exec(next)![1])).toBeGreaterThan(before);
      ctrl.abort();
    } finally {
      await app.close();
    }
  });
});

describe('backups', () => {
  it('admin can create and list backups; members cannot', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'fm-backup-'));
    const { admin, members: [riya] } = await setupFlat({ dataDir });
    expect((await riya!.send('POST', '/api/v1/admin/backups')).statusCode).toBe(403);
    const r = await admin.send('POST', '/api/v1/admin/backups');
    expect(r.statusCode).toBe(201);
    const b = r.json();
    expect(b.name).toMatch(/^flatmate-\d{8}-\d{6}\.sqlite$/);
    expect(b.sizeBytes).toBeGreaterThan(0);
    expect(existsSync(join(dataDir, 'backups', b.name))).toBe(true);
    expect((await admin.get('/api/v1/admin/backups')).json()[0].name).toBe(b.name);
  });
});

describe('host serves the web app', () => {
  it('serves files, falls back to the shell for app routes, keeps API 404s as JSON', async () => {
    const webRoot = mkdtempSync(join(tmpdir(), 'fm-web-'));
    writeFileSync(join(webRoot, 'index.html'), '<!doctype html><title>FlatMate</title>');
    mkdirSync(join(webRoot, 'assets'));
    writeFileSync(join(webRoot, 'assets', 'app-abc.js'), 'console.log(1)');
    const { app } = await setupFlat({ webRoot });
    const shell = await app.inject({ url: '/payments' });
    expect(shell.statusCode).toBe(200);
    expect(shell.body).toContain('FlatMate');
    expect(shell.headers['cache-control']).toBe('no-cache');
    const asset = await app.inject({ url: '/assets/app-abc.js' });
    expect(asset.headers['cache-control']).toContain('immutable');
    const api = await app.inject({ url: '/api/v1/nope' });
    expect(api.statusCode).toBe(404);
    expect(api.json().error.code).toBe('NOT_FOUND');
  });
});
