import { describe, expect, it } from 'vitest';
import { categoryId, setupFlat } from './harness';

async function ctx() {
  const c = await setupFlat();
  const [riya, kabir, neha] = c.members as [typeof c.admin, typeof c.admin, typeof c.admin];
  return { ...c, riya, kabir, neha };
}

describe('shared and extra expenses', () => {
  it('equal split of household bill among four', async () => {
    const { admin, riya, kabir, neha } = await ctx();
    const all = [admin, riya, kabir, neha].map((c) => c.memberId);
    const r = await admin.send('POST', '/api/v1/expenses', {
      source: 'SHARED', categoryId: await categoryId(admin, 'Electricity'), title: 'Electricity Nov', total: 240000,
      expenseDate: '2026-12-02', dueDate: '2026-12-12', split: { method: 'EQUAL', participants: all },
      payers: [{ memberId: riya.memberId, amount: 240000 }],
    });
    expect(r.statusCode).toBe(201);
    expect(r.json().shares.map((s: { amount: number }) => s.amount)).toEqual([60000, 60000, 60000, 60000]);
  });

  it('[S5][S6][rules 5-10] party for 3 of 4, excluded member gets nothing, payer tracked separately, multiple payers', async () => {
    const { admin, riya, kabir, neha } = await ctx();
    const cat = await categoryId(riya, 'Party & Celebration');
    const r = await riya.send('POST', '/api/v1/expenses', {
      source: 'EXTRA', categoryId: cat, title: 'Birthday', total: 200000, expenseDate: '2026-12-04',
      split: { method: 'EQUAL', participants: [admin.memberId, kabir.memberId, neha.memberId] },
      payers: [{ memberId: admin.memberId, amount: 150000 }, { memberId: riya.memberId, amount: 50000 }],
    });
    expect(r.statusCode).toBe(201);
    const e = r.json();
    expect(e.shares.map(({ memberId, amount }: { memberId: string; amount: number }) => ({ memberId, amount }))).toEqual([
      { memberId: admin.memberId, amount: 66667 },
      { memberId: kabir.memberId, amount: 66667 },
      { memberId: neha.memberId, amount: 66666 },
    ]);
    expect(e.shares.find((s: { memberId: string }) => s.memberId === riya.memberId)).toBeUndefined();
    expect(e.payers).toHaveLength(2);
    expect(e.shares.reduce((a: number, s: { amount: number }) => a + s.amount, 0)).toBe(200000);
  });

  it('custom, percent and weighted splits are validated', async () => {
    const { admin, riya } = await ctx();
    const cat = await categoryId(admin, 'Food & Dining');
    const base = { source: 'EXTRA', categoryId: cat, title: 'Dinner', total: 100000, expenseDate: '2026-12-04', payers: [{ memberId: admin.memberId, amount: 100000 }] };
    const bad = await admin.send('POST', '/api/v1/expenses', { ...base, split: { method: 'CUSTOM', amounts: [{ memberId: admin.memberId, amount: 40000 }, { memberId: riya.memberId, amount: 50000 }] } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.message).toMatch(/total/);
    const pct = await admin.send('POST', '/api/v1/expenses', { ...base, split: { method: 'PERCENT', basisPoints: [{ memberId: admin.memberId, basisPoints: 7000 }, { memberId: riya.memberId, basisPoints: 3000 }] } });
    expect(pct.json().shares.map((s: { amount: number }) => s.amount)).toEqual([70000, 30000]);
    const w = await admin.send('POST', '/api/v1/expenses', { ...base, split: { method: 'WEIGHTED', weights: [{ memberId: admin.memberId, weight: 2 }, { memberId: riya.memberId, weight: 1 }] } });
    expect(w.json().shares.map((s: { amount: number }) => s.amount)).toEqual([66667, 33333]);
    const payersBad = await admin.send('POST', '/api/v1/expenses', { ...base, payers: [{ memberId: admin.memberId, amount: 1 }], split: { method: 'EQUAL', participants: [admin.memberId] } });
    expect(payersBad.statusCode).toBe(400);
  });

  it('replaying a create with the same idempotency key returns the original expense', async () => {
    const { admin, riya } = await ctx();
    const body = {
      idempotencyKey: '5b7d1c2e-4a7f-4c3b-9e2a-1f0d6c8b9a10', source: 'EXTRA', categoryId: await categoryId(riya, 'Food & Dining'),
      title: 'Groceries', total: 50000, expenseDate: '2026-12-04',
      split: { method: 'EQUAL', participants: [admin.memberId, riya.memberId] }, payers: [{ memberId: riya.memberId, amount: 50000 }],
    };
    const first = await riya.send('POST', '/api/v1/expenses', body);
    const again = await riya.send('POST', '/api/v1/expenses', body);
    expect(first.statusCode).toBe(201);
    expect(again.statusCode).toBe(200);
    expect(again.json().id).toBe(first.json().id);
    const list = await riya.send('GET', '/api/v1/expenses?month=2026-12&source=EXTRA');
    expect(list.json().filter((e: { title: string }) => e.title === 'Groceries')).toHaveLength(1);
    const stolen = await admin.send('POST', '/api/v1/expenses', body);
    expect(stolen.statusCode).toBe(409);
  });

  it('members cannot add household bills, but can add extras', async () => {
    const { riya } = await ctx();
    const r = await riya.send('POST', '/api/v1/expenses', {
      source: 'SHARED', categoryId: await categoryId(riya, 'Wi-Fi'), title: 'Wi-Fi', total: 80000, expenseDate: '2026-12-03',
      split: { method: 'EQUAL', participants: [riya.memberId] }, payers: [{ memberId: riya.memberId, amount: 80000 }],
    });
    expect(r.statusCode).toBe(403);
  });

  it('rent categories cannot be used for manual expenses', async () => {
    const { admin } = await ctx();
    const r = await admin.send('POST', '/api/v1/expenses', {
      source: 'SHARED', categoryId: await categoryId(admin, 'Room Rent'), title: 'Rent', total: 100, expenseDate: '2026-12-03',
      split: { method: 'EQUAL', participants: [admin.memberId] }, payers: [{ memberId: admin.memberId, amount: 100 }],
    });
    expect(r.statusCode).toBe(400);
  });

  it('unknown members are rejected', async () => {
    const { admin } = await ctx();
    const ghost = '00000000-0000-4000-8000-000000000000';
    const r = await admin.send('POST', '/api/v1/expenses', {
      source: 'EXTRA', categoryId: await categoryId(admin, 'Other'), title: 'X', total: 100, expenseDate: '2026-12-03',
      split: { method: 'EQUAL', participants: [ghost] }, payers: [{ memberId: admin.memberId, amount: 100 }],
    });
    expect(r.statusCode).toBe(400);
  });

  it('[rule 11][rule 13] edits keep history; concurrent edits conflict; only creator/admin may edit', async () => {
    const { admin, riya, kabir } = await ctx();
    const cat = await categoryId(riya, 'Food & Dining');
    const body = { categoryId: cat, title: 'Pizza', total: 90000, expenseDate: '2026-12-04',
      split: { method: 'EQUAL', participants: [riya.memberId, kabir.memberId] }, payers: [{ memberId: riya.memberId, amount: 90000 }] };
    const e = (await riya.send('POST', '/api/v1/expenses', { source: 'EXTRA', ...body })).json();
    expect((await kabir.send('PUT', `/api/v1/expenses/${e.id}`, { ...body, version: 1 })).statusCode).toBe(403);
    const upd = await riya.send('PUT', `/api/v1/expenses/${e.id}`, { ...body, total: 120000, payers: [{ memberId: riya.memberId, amount: 120000 }], version: 1, reason: 'Added drinks' });
    expect(upd.statusCode).toBe(200);
    expect(upd.json().version).toBe(2);
    expect(upd.json().shares.map((s: { amount: number }) => s.amount)).toEqual([60000, 60000]);
    const stale = await admin.send('PUT', `/api/v1/expenses/${e.id}`, { ...body, version: 1 });
    expect(stale.statusCode).toBe(409);
    const history = (await riya.get(`/api/v1/expenses/${e.id}/history`)).json();
    expect(history).toHaveLength(1);
    expect(history[0].snapshot.total).toBe(90000);
    expect(history[0].reason).toBe('Added drinks');
  });

  it('void keeps the record and hides it from default lists', async () => {
    const { admin } = await ctx();
    const e = (await admin.send('POST', '/api/v1/expenses', {
      source: 'EXTRA', categoryId: await categoryId(admin, 'Other'), title: 'Oops', total: 100, expenseDate: '2026-12-03',
      split: { method: 'EQUAL', participants: [admin.memberId] }, payers: [{ memberId: admin.memberId, amount: 100 }],
    })).json();
    expect((await admin.send('POST', `/api/v1/expenses/${e.id}/void`, { version: 1, reason: 'Duplicate' })).json().status).toBe('VOID');
    expect((await admin.get('/api/v1/expenses?month=2026-12')).json()).toHaveLength(0);
    expect((await admin.get('/api/v1/expenses?month=2026-12&includeVoid=true')).json()).toHaveLength(1);
  });

  it('split preview requires auth and matches engine', async () => {
    const { admin, app } = await ctx();
    const unauth = await app.inject({ method: 'POST', url: '/api/v1/expenses/preview-split', headers: { 'x-flatmate': '1' }, payload: { total: 1, split: { method: 'EQUAL', participants: ['a'] } } });
    expect(unauth.statusCode).toBe(401);
    const r = await admin.send('POST', '/api/v1/expenses/preview-split', { total: 200000, split: { method: 'EQUAL', participants: ['A', 'B', 'C'] } });
    expect(r.json().shares.map((s: { amount: number }) => s.amount)).toEqual([66667, 66667, 66666]);
  });

  it('health is public; config refuses all-interface bind', async () => {
    const { app } = await ctx();
    expect((await app.inject({ method: 'GET', url: '/api/v1/health' })).json().status).toBe('ok');
    const { loadConfig } = await import('../src/config');
    expect(() => loadConfig({ FLATMATE_HOST: '0.0.0.0' })).toThrow(/all interfaces/);
  });
});
