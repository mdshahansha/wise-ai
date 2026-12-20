import { describe, expect, it } from 'vitest';
import { setupFlat, type Client } from './harness';

async function ctx() {
  const c = await setupFlat();
  const [riya, kabir, neha] = c.members as [Client, Client, Client];
  const add = async (name: string, monthlyRent: number, startDate = '2026-10-01', memberIds: string[] = []) =>
    (await c.admin.send('POST', '/api/v1/rentomojo/items', { name, category: 'FURNITURE', icon: 'sofa', monthlyRent, startDate, memberIds })).json();
  const sofa = await add('Sofa', 50000);
  const bed = await add('Bed', 70000);
  const fridge = await add('Refrigerator', 60000);
  const wm = await add('Washing machine', 40000);
  const table = await add('Dining table', 30000);
  return { ...c, riya, kabir, neha, add, sofa, bed, fridge, wm, table };
}

describe('Rentomojo inventory', () => {
  it('monthly total from active items = 2,500 and split among all members by default', async () => {
    const { admin } = await ctx();
    const m = (await admin.send('POST', '/api/v1/rentomojo/months/2026-11/generate')).json();
    expect(m.expense.status).toBe('DRAFT');
    expect(m.expense.total).toBe(250000);
    expect(m.lines).toHaveLength(5);
    expect(m.expense.shares.map((s: { amount: number }) => s.amount)).toEqual([62500, 62500, 62500, 62500]);
  });

  it('[rule 1] items can be added any time; drafts can be regenerated until confirmed', async () => {
    const { admin, add } = await ctx();
    await admin.send('POST', '/api/v1/rentomojo/months/2026-11/generate');
    await add('Chair', 10000, '2026-11-10');
    const regen = (await admin.send('POST', '/api/v1/rentomojo/months/2026-11/generate')).json();
    expect(regen.expense.total).toBe(260000);
    expect((await admin.get('/api/v1/expenses?month=2026-11&source=RENTOMOJO')).json()).toHaveLength(1);
  });

  it('[rule 4] confirmed month is idempotent; drafts are not in balances', async () => {
    const { admin, add } = await ctx();
    const draft = (await admin.send('POST', '/api/v1/rentomojo/months/2026-11/generate')).json();
    let bal = (await admin.get('/api/v1/balances?month=2026-11')).json();
    expect(bal.members.every((m: { net: number }) => m.net === 0)).toBe(true);
    const conf = await admin.send('POST', '/api/v1/rentomojo/months/2026-11/confirm', { version: draft.expense.version, payerMemberId: admin.memberId });
    expect(conf.json().expense.status).toBe('CONFIRMED');
    await add('Lamp', 5000, '2026-11-01');
    const again = (await admin.send('POST', '/api/v1/rentomojo/months/2026-11/generate')).json();
    expect(again.expense.total).toBe(250000);
    expect(again.expense.id).toBe(draft.expense.id);
    bal = (await admin.get('/api/v1/balances?month=2026-11')).json();
    expect(bal.members.find((m: { memberId: string }) => m.memberId === admin.memberId).net).toBe(187500);
    expect((await admin.send('POST', '/api/v1/rentomojo/months/2026-11/confirm', { version: 99, payerMemberId: admin.memberId })).statusCode).toBe(409);
  });

  it('[rule 2][rule 3] returned items stay in history; price changes never alter confirmed months', async () => {
    const { admin, sofa } = await ctx();
    const nov = (await admin.send('POST', '/api/v1/rentomojo/months/2026-10/generate')).json();
    await admin.send('POST', '/api/v1/rentomojo/months/2026-10/confirm', { version: nov.expense.version, payerMemberId: admin.memberId });
    expect((await admin.send('POST', `/api/v1/rentomojo/items/${sofa.id}/price`, { monthlyRent: 99900, effectiveFrom: '2026-11-15' })).statusCode).toBe(409);
    expect((await admin.send('POST', `/api/v1/rentomojo/items/${sofa.id}/price`, { monthlyRent: 55000, effectiveFrom: '2026-12-01' })).statusCode).toBe(201);
    const ret = await admin.send('POST', `/api/v1/rentomojo/items/${sofa.id}/return`, { version: 1, endDate: '2026-11-30' });
    expect(ret.json().endDate).toBe('2026-11-30');
    const novAfter = (await admin.get('/api/v1/rentomojo/months/2026-10')).json();
    expect(novAfter.expense.total).toBe(250000);
    expect(novAfter.lines.find((l: { itemName: string }) => l.itemName === 'Sofa').amount).toBe(50000);
    const dec = (await admin.send('POST', '/api/v1/rentomojo/months/2026-11/generate')).json();
    expect(dec.lines.find((l: { itemName: string }) => l.itemName === 'Sofa')).toBeUndefined();
    expect(dec.expense.total).toBe(200000);
    const items = (await admin.get('/api/v1/rentomojo/items')).json();
    expect(items.find((i: { id: string }) => i.id === sofa.id).priceHistory).toHaveLength(2);
  });

  it('[unpaid] a bill can be confirmed before anyone has paid; members cannot edit it', async () => {
    const { admin, riya } = await ctx();
    const d = (await admin.send('POST', '/api/v1/rentomojo/months/2026-12/generate')).json();
    expect(d.expense.payers).toEqual([]);
    const c = (await admin.send('POST', '/api/v1/rentomojo/months/2026-12/confirm', { version: d.expense.version })).json().expense;
    expect(c).toMatchObject({ status: 'CONFIRMED', payers: [] });
    const bal = (await admin.get('/api/v1/balances?month=2026-12')).json();
    expect(bal.members.every((m: { net: number }) => m.net === 0)).toBe(true);
    const body = { version: c.version, categoryId: c.categoryId, title: c.title, total: c.total, expenseDate: c.expenseDate,
      split: { method: 'EQUAL', participants: c.shares.map((s: { memberId: string }) => s.memberId) }, payers: [{ memberId: riya.memberId, amount: c.total }] };
    expect((await riya.send('PUT', `/api/v1/expenses/${c.id}`, body)).statusCode).toBe(403);
    expect((await admin.send('PUT', `/api/v1/expenses/${c.id}`, body)).json().payers).toEqual([{ memberId: riya.memberId, amount: 250000 }]);
  });

  it('[advance] December holds the January bill, due in January unless another date is given', async () => {
    const { admin, add, sofa } = await ctx();
    await add('Chair', 10000, '2027-01-10');
    await admin.send('POST', `/api/v1/rentomojo/items/${sofa.id}/price`, { monthlyRent: 55000, effectiveFrom: '2027-01-01' });
    const d = (await admin.send('POST', '/api/v1/rentomojo/months/2026-12/generate')).json();
    expect(d.expense).toMatchObject({ title: 'Rentomojo for January 2027', periodYm: '2026-12', expenseDate: '2026-12-01', billingFrom: '2027-01-01', billingTo: '2027-01-31', dueDate: '2027-01-05', total: 265000 });
    const c = (await admin.send('POST', '/api/v1/rentomojo/months/2026-12/confirm', { version: d.expense.version, payerMemberId: admin.memberId })).json();
    expect(c.expense.dueDate).toBe('2027-01-05');
    const price = (effectiveFrom: string) => admin.send('POST', `/api/v1/rentomojo/items/${sofa.id}/price`, { monthlyRent: 60000, effectiveFrom });
    expect((await price('2027-01-15')).statusCode).toBe(409);
    expect((await price('2027-02-01')).statusCode).toBe(201);
  });

  it('item with responsible members charges only them', async () => {
    const c = await setupFlat();
    const riya = c.members[0]!;
    await c.admin.send('POST', '/api/v1/rentomojo/items', { name: 'AC', category: 'APPLIANCE', icon: 'zap', monthlyRent: 100001, startDate: '2026-11-01', memberIds: [c.admin.memberId, riya.memberId] });
    const m = (await c.admin.send('POST', '/api/v1/rentomojo/months/2026-11/generate')).json();
    expect(m.expense.shares.map((s: { amount: number }) => s.amount).sort()).toEqual([50000, 50001]);
    expect(m.expense.shares).toHaveLength(2);
  });

  it('only admins manage inventory', async () => {
    const { riya, sofa } = await ctx();
    expect((await riya.send('POST', '/api/v1/rentomojo/items', { name: 'X', category: 'OTHER', icon: 'sofa', monthlyRent: 1, startDate: '2026-11-01' })).statusCode).toBe(403);
    expect((await riya.send('POST', `/api/v1/rentomojo/items/${sofa.id}/return`, { version: 1, endDate: '2026-11-30' })).statusCode).toBe(403);
    expect((await riya.send('POST', '/api/v1/rentomojo/months/2026-11/generate')).statusCode).toBe(403);
    expect((await riya.get('/api/v1/rentomojo/items')).statusCode).toBe(200);
  });
});
