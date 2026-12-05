import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { categoryId, setupFlat, type Client } from './harness';
import { csvCell } from '../src/modules/reports';

async function ctx() {
  const c = await setupFlat();
  const [riya, kabir, neha] = c.members as [Client, Client, Client];
  const all = [c.admin, riya, kabir, neha].map((m) => m.memberId);
  const bill = async (by: Client, title: string, cat: string, total: number, date: string, opts: { source?: string; participants?: string[]; dueDate?: string } = {}) => {
    const r = await by.send('POST', '/api/v1/expenses', {
      source: opts.source ?? 'SHARED', categoryId: await categoryId(by, cat), title, total, expenseDate: date, dueDate: opts.dueDate,
      split: { method: 'EQUAL', participants: opts.participants ?? all }, payers: [{ memberId: by.memberId, amount: total }],
    });
    expect(r.statusCode).toBe(201);
    return r.json() as { id: string };
  };
  return { ...c, riya, kabir, neha, all, bill };
}

describe('reports', () => {
  it('[S16] monthly report totals match the ledger: shares, collected, outstanding, by category and source', async () => {
    const { admin, riya, kabir, all, bill } = await ctx();
    await bill(admin, 'Electricity Nov', 'Electricity', 240000, '2026-12-02', { dueDate: '2026-12-03' });
    await bill(admin, 'Wi-Fi Dec', 'Wi-Fi', 100000, '2026-12-03');
    await bill(riya, 'Pizza', 'Food & Dining', 90000, '2026-12-04', { source: 'EXTRA', participants: [riya.memberId, kabir.memberId, admin.memberId] });
    await bill(admin, 'Electricity Oct', 'Electricity', 200000, '2026-11-02');
    // Kabir pays Aarav back his electricity share.
    const p = await kabir.send('POST', '/api/v1/payments', { idempotencyKey: randomUUID(), fromMemberId: kabir.memberId, toMemberId: admin.memberId, amount: 60000, paidOn: '2026-12-05', method: 'UPI' });
    expect(p.statusCode, p.body).toBe(201);
    if (p.json().status !== 'VERIFIED') await admin.send('POST', `/api/v1/payments/${p.json().id}/verify`, { decision: 'VERIFIED' });

    const r = (await riya.get('/api/v1/reports/monthly?month=2026-12')).json();
    expect(r.expenseCount).toBe(3);
    expect(r.total).toBe(430000);
    expect(r.bySource).toEqual({ RENT: 0, SHARED: 340000, RENTOMOJO: 0, EXTRA: 90000 });
    expect(r.byCategory.map((c: { name: string; total: number }) => [c.name, c.total])).toEqual([
      ['Electricity', 240000], ['Wi-Fi', 100000], ['Food & Dining', 90000],
    ]);
    // Every rupee of the month is somebody's share.
    expect(r.members.reduce((a: number, m: { share: number }) => a + m.share, 0)).toBe(r.total);
    expect(r.collected + r.outstanding).toBe(r.total);
    expect(r.collected).toBe(r.members.reduce((a: number, m: { paid: number }) => a + m.paid, 0));
    // FIFO: Kabir's 600 first clears his older November share (500); 100 lands on December.
    const kab = r.members.find((m: { memberId: string }) => m.memberId === kabir.memberId);
    expect(kab).toMatchObject({ share: 60000 + 25000 + 30000, paid: 10000 });
    const nov = (await riya.get('/api/v1/reports/monthly?month=2026-11')).json();
    expect(nov.members.find((m: { memberId: string }) => m.memberId === kabir.memberId).paid).toBe(50000);
    expect(r.overdueShares).toBeGreaterThan(0);
    expect(all).toHaveLength(4);
  });

  it('drafts do not count; trend fills empty months and keeps categories used', async () => {
    const { admin, bill } = await ctx();
    await admin.send('POST', '/api/v1/rentomojo/items', { name: 'Sofa', category: 'FURNITURE', icon: 'sofa', monthlyRent: 50000, startDate: '2026-10-01', memberIds: [] });
    await admin.send('POST', '/api/v1/rentomojo/months/2026-12/generate'); // draft
    await bill(admin, 'Electricity Oct', 'Electricity', 200000, '2026-10-02');
    await bill(admin, 'Electricity Dec', 'Electricity', 260000, '2026-12-02');
    const m = (await admin.get('/api/v1/reports/monthly?month=2026-12')).json();
    expect(m.total).toBe(260000);
    expect(m.bySource.RENTOMOJO).toBe(0);

    const t = (await admin.get('/api/v1/reports/trend?from=2026-09&to=2026-12')).json();
    expect(t.months.map((x: { month: string; total: number }) => [x.month, x.total])).toEqual([
      ['2026-09', 0], ['2026-10', 200000], ['2026-11', 0], ['2026-12', 260000],
    ]);
    const elec = t.categories.find((c: { name: string }) => c.name === 'Electricity');
    expect(t.months[3].byCategory[elec.id]).toBe(260000);
    expect(t.categories).toHaveLength(1);
  });

  it('rejects bad ranges', async () => {
    const { admin } = await ctx();
    expect((await admin.get('/api/v1/reports/trend?from=2026-12&to=2026-01')).statusCode).toBe(400);
    expect((await admin.get('/api/v1/reports/trend?from=2020-01&to=2026-12')).statusCode).toBe(400);
    expect((await admin.get('/api/v1/reports/monthly?month=2026-13')).statusCode).toBe(400);
  });

  it('CSV export: one row per expense, member share columns, safe cells', async () => {
    const { admin, riya, bill } = await ctx();
    await bill(admin, '=HYPERLINK("http://x")', 'Electricity', 240000, '2026-12-02');
    await bill(riya, 'Dinner, with "friends"', 'Food & Dining', 50000, '2026-12-04', { source: 'EXTRA', participants: [riya.memberId] });
    const res = await riya.get('/api/v1/reports/export.csv?from=2026-12&to=2026-12');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('flatmate-expenses-2026-12.csv');
    const lines = res.body.replace(/^﻿/, '').trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('Aarav share');
    expect(lines[1]).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(lines[1]).toContain('2400.00');
    expect(lines[2]).toContain('"Dinner, with ""friends"""');
  });

  it('csvCell neutralises formulas and quotes separators', () => {
    expect(csvCell('+1')).toBe(`"'+1"`);
    expect(csvCell('@cmd')).toBe(`"'@cmd"`);
    expect(csvCell('-2')).toBe(`"'-2"`);
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell(12.5)).toBe('12.5');
  });
});
