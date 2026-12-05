import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { checkLedger } from '../src/core/integrity';
import { openDatabase, run } from '../src/database/db';
import { categoryId, client, cookieOf, setupFlat, PASSWORD, type Client } from './harness';

/** A month of realistic activity touching every money path. */
async function busyFlat(dataDir?: string) {
  const c = await setupFlat({ dataDir });
  const { admin } = c;
  const [riya, kabir, neha] = c.members as [Client, Client, Client];
  const all = [admin, riya, kabir, neha].map((m) => m.memberId);
  const room = async (name: string, rent: number, ids: string[]) => {
    const r = (await admin.send('POST', '/api/v1/rooms', { name, monthlyRent: rent, effectiveFrom: '2026-01-01' })).json();
    for (const id of ids) expect((await admin.send('POST', `/api/v1/rooms/${r.id}/assignments`, { memberId: id, startDate: '2026-01-01' })).statusCode).toBe(201);
  };
  await room('Master', 600000, [admin.memberId]);
  await room('Shared', 800000, [riya.memberId, kabir.memberId]);
  await room('Study', 400000, [neha.memberId]);
  expect((await admin.send('POST', '/api/v1/periods/2026-11/generate-rent')).statusCode).toBe(200);
  await admin.send('POST', '/api/v1/rentomojo/items', { name: 'Sofa', category: 'FURNITURE', icon: 'sofa', monthlyRent: 50000, startDate: '2026-10-01', memberIds: [] });
  await admin.send('POST', '/api/v1/rentomojo/months/2026-11/generate');
  await admin.send('POST', '/api/v1/rentomojo/months/2026-11/confirm');
  const exp = async (by: Client, title: string, cat: string, total: number, parts = all, source = 'SHARED') => (await by.send('POST', '/api/v1/expenses', {
    source, categoryId: await categoryId(by, cat), title, total, expenseDate: '2026-11-05',
    split: { method: 'EQUAL', participants: parts }, payers: [{ memberId: by.memberId, amount: total }],
  })).json() as { id: string; version: number };
  await exp(admin, 'Electricity', 'Electricity', 240001);
  await exp(riya, 'Party', 'Party & Celebration', 100000, [riya.memberId, kabir.memberId, neha.memberId], 'EXTRA');
  const voided = await exp(admin, 'Wrong bill', 'Wi-Fi', 99900);
  const pay = async (from: Client, to: Client, amount: number) => {
    const p = (await from.send('POST', '/api/v1/payments', { idempotencyKey: randomUUID(), fromMemberId: from.memberId, toMemberId: to.memberId, amount, paidOn: '2026-11-20', method: 'UPI' })).json();
    if (p.status !== 'VERIFIED') await to.send('POST', `/api/v1/payments/${p.id}/verify`, { decision: 'VERIFIED' });
    return p as { id: string };
  };
  await pay(kabir, admin, 300000);
  await pay(neha, admin, 200000);
  const wrong = await pay(riya, admin, 50000);
  await admin.send('POST', `/api/v1/payments/${wrong.id}/reverse`, { idempotencyKey: randomUUID(), reason: 'Typed wrong amount' });
  await admin.send('POST', `/api/v1/expenses/${voided.id}/void`, { version: voided.version, reason: 'Duplicate' });
  return { ...c, riya, kabir, neha };
}

const snapshot = async (c: Client) => ({
  balances: (await c.get('/api/v1/balances?month=2026-11')).json(),
  report: (await c.get('/api/v1/reports/monthly?month=2026-11')).json(),
  trend: (await c.get('/api/v1/reports/trend?from=2026-09&to=2026-12')).json(),
  csv: (await c.get('/api/v1/reports/export.csv?from=2026-11&to=2026-11')).body,
});

describe('ledger integrity (acceptance 2)', () => {
  it('a busy month with rent, Rentomojo, splits, payments, a reversal and a void stays consistent', async () => {
    const { db } = await busyFlat();
    expect(checkLedger(db)).toEqual([]);
  });

  it('detects a broken ledger', async () => {
    const { db } = await busyFlat();
    const s = db.prepare("SELECT s.id FROM expense_shares s JOIN expenses e ON e.id = s.expense_id WHERE e.status = 'CONFIRMED' ORDER BY s.id LIMIT 1").get() as { id: string };
    run(db, 'UPDATE expense_shares SET share_paise = share_paise + 1 WHERE id = ?', s.id);
    expect(checkLedger(db).join('\n')).toMatch(/shares .* ≠ total/);
  });
});

describe('backup → wipe → restore (acceptance 9)', () => {
  it('restored database gives identical balances, reports and exports', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'fm-restore-'));
    const { admin, kabir } = await busyFlat(dataDir);
    const before = await snapshot(kabir);
    const backup = (await admin.send('POST', '/api/v1/admin/backups')).json();

    // "Wipe": a brand-new host process opening only the backup file.
    const db2 = openDatabase(join(dataDir, 'backups', backup.name));
    const app2 = buildApp(db2);
    const login = await client(app2).send('POST', '/api/v1/auth/login', { username: 'kabir', password: PASSWORD, deviceName: 'Restore test' });
    expect(login.statusCode).toBe(200);
    const kabir2 = client(app2, cookieOf(login), login.json().member.id);
    expect(await snapshot(kabir2)).toEqual(before);
    expect(checkLedger(db2)).toEqual([]);
  });
});
