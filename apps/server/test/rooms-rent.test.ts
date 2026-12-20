import { describe, expect, it } from 'vitest';
import { setupFlat } from './harness';

async function flatWithRooms() {
  const ctx = await setupFlat();
  const { admin, members } = ctx;
  const [riya, kabir, neha] = members as [typeof admin, typeof admin, typeof admin];
  const master = (await admin.send('POST', '/api/v1/rooms', { name: 'Master', monthlyRent: 600000, effectiveFrom: '2026-01-01' })).json();
  const shared = (await admin.send('POST', '/api/v1/rooms', { name: 'Shared', monthlyRent: 800000, effectiveFrom: '2026-01-01' })).json();
  const study = (await admin.send('POST', '/api/v1/rooms', { name: 'Study', monthlyRent: 400000, effectiveFrom: '2026-01-01' })).json();
  const assign = (roomId: string, memberId: string, extra: object = {}) =>
    admin.send('POST', `/api/v1/rooms/${roomId}/assignments`, { memberId, startDate: '2026-01-01', ...extra });
  expect((await assign(master.id, admin.memberId)).statusCode).toBe(201);
  expect((await assign(shared.id, riya.memberId, { shareType: 'FIXED', fixedShare: 300000 })).statusCode).toBe(201);
  expect((await assign(shared.id, kabir.memberId)).statusCode).toBe(201);
  expect((await assign(study.id, neha.memberId)).statusCode).toBe(201);
  return { ...ctx, riya, kabir, neha, master, shared, study };
}

const byMember = (shares: { memberId: string; amount: number }[]) => Object.fromEntries(shares.map((s) => [s.memberId, s.amount]));

describe('rooms and rent', () => {
  it('[S2][S3] different rent per room; multiple members share a room with custom shares', async () => {
    const { admin, riya, kabir, neha } = await flatWithRooms();
    const gen = (await admin.send('POST', '/api/v1/periods/2026-11/generate-rent')).json();
    expect(gen.created).toBe(true);
    expect(gen.warnings).toEqual([]);
    const m = byMember(gen.expense.shares);
    expect(m[admin.memberId]).toBe(600000);
    expect(m[riya.memberId]).toBe(300000);
    expect(m[kabir.memberId]).toBe(500000);
    expect(m[neha.memberId]).toBe(400000);
    expect(gen.expense.total).toBe(1800000);
    expect(gen.expense.payers).toEqual([]);
  });

  it('[idempotent] generating the same month twice does not duplicate', async () => {
    const { admin } = await flatWithRooms();
    const a = (await admin.send('POST', '/api/v1/periods/2026-11/generate-rent')).json();
    const b = (await admin.send('POST', '/api/v1/periods/2026-11/generate-rent')).json();
    expect(b.created).toBe(false);
    expect(b.expense.id).toBe(a.expense.id);
    const list = (await admin.get('/api/v1/expenses?month=2026-11&source=RENT')).json();
    expect(list).toHaveLength(1);
  });

  it('[regenerate] a voided rent month can be generated again', async () => {
    const { admin } = await flatWithRooms();
    const a = (await admin.send('POST', '/api/v1/periods/2026-11/generate-rent')).json();
    expect((await admin.send('POST', `/api/v1/expenses/${a.expense.id}/void`, { version: a.expense.version, reason: 'Wrong payer' })).statusCode).toBe(200);
    const b = await admin.send('POST', '/api/v1/periods/2026-11/generate-rent');
    expect(b.statusCode).toBe(200);
    expect(b.json().created).toBe(true);
    expect(b.json().expense.id).not.toBe(a.expense.id);
    expect(b.json().expense.total).toBe(1800000);
    expect((await admin.get('/api/v1/periods/2026-11/rent')).json()).toHaveLength(4);
  });

  it('[S4] historical rent unchanged after reassignment and rent change', async () => {
    const { admin, kabir, riya, master, shared, study, neha } = await flatWithRooms();
    const nov = (await admin.send('POST', '/api/v1/periods/2026-10/generate-rent')).json();
    const novBefore = JSON.stringify((await admin.get('/api/v1/periods/2026-10/rent')).json());

    // Kabir moves from Shared to Study on 1 Dec; Master rent rises from 1 Dec.
    const kabirAssign = (await admin.get('/api/v1/rooms')).json().find((r: { id: string }) => r.id === shared.id)
      .assignments.find((a: { memberId: string }) => a.memberId === kabir.memberId);
    expect((await admin.send('POST', `/api/v1/assignments/${kabirAssign.id}/end`, { version: kabirAssign.version, endDate: '2026-11-30' })).statusCode).toBe(200);
    expect((await admin.send('POST', `/api/v1/rooms/${study.id}/assignments`, { memberId: kabir.memberId, startDate: '2026-12-01' })).statusCode).toBe(201);
    expect((await admin.send('POST', `/api/v1/rooms/${master.id}/rent-schedules`, { monthlyRent: 650000, effectiveFrom: '2026-12-01' })).statusCode).toBe(201);

    // November is unchanged.
    expect(JSON.stringify((await admin.get('/api/v1/periods/2026-10/rent')).json())).toBe(novBefore);
    const novExpense = (await admin.get(`/api/v1/expenses/${nov.expense.id}`)).json();
    expect(novExpense.shares).toEqual(nov.expense.shares);

    // Riya's fixed 3,000 no longer covers the 8,000 room alone: generation must refuse rather than guess.
    const refused = await admin.send('POST', '/api/v1/periods/2026-11/generate-rent');
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error.message).toMatch(/Fixed shares total/);
    const riyaAssign = (await admin.get('/api/v1/rooms')).json().find((r: { id: string }) => r.id === shared.id)
      .assignments.find((a: { memberId: string }) => a.memberId === riya.memberId);
    expect((await admin.send('POST', `/api/v1/assignments/${riyaAssign.id}/end`, { version: riyaAssign.version, endDate: '2026-11-30' })).statusCode).toBe(200);
    expect((await admin.send('POST', `/api/v1/rooms/${shared.id}/assignments`, { memberId: riya.memberId, startDate: '2026-12-01' })).statusCode).toBe(201);

    // December reflects the changes.
    const dec = (await admin.send('POST', '/api/v1/periods/2026-11/generate-rent')).json();
    const d = byMember(dec.expense.shares);
    expect(d[admin.memberId]).toBe(650000);
    expect(d[kabir.memberId]).toBe(200000); // shares Study (4,000) equally with Neha
    expect(d[neha.memberId]).toBe(200000);
    expect(d[riya.memberId]).toBe(800000);
    expect(dec.warnings).toEqual([]);
  });

  it('rent changes and assignments cannot be back-dated into generated months', async () => {
    const { admin, master, riya } = await flatWithRooms();
    await admin.send('POST', '/api/v1/periods/2026-10/generate-rent');
    expect((await admin.send('POST', `/api/v1/rooms/${master.id}/rent-schedules`, { monthlyRent: 1, effectiveFrom: '2026-11-15' })).statusCode).toBe(409);
    expect((await admin.send('POST', `/api/v1/rooms/${master.id}/assignments`, { memberId: riya.memberId, startDate: '2026-11-01' })).statusCode).toBe(409);
  });

  it('member cannot hold two rooms at once', async () => {
    const { admin, study } = await flatWithRooms();
    const r = await admin.send('POST', `/api/v1/rooms/${study.id}/assignments`, { memberId: admin.memberId, startDate: '2026-06-01' });
    expect(r.statusCode).toBe(409);
  });

  it('fixed share requires an amount; end date validated', async () => {
    const { admin, study, riya } = await flatWithRooms();
    expect((await admin.send('POST', `/api/v1/rooms/${study.id}/assignments`, { memberId: riya.memberId, startDate: '2027-01-01', shareType: 'FIXED' })).statusCode).toBe(400);
    expect((await admin.send('POST', `/api/v1/rooms/${study.id}/assignments`, { memberId: riya.memberId, startDate: '2027-01-05', endDate: '2027-01-01' })).statusCode).toBe(400);
  });

  it('room with rent history cannot be deleted; empty room can', async () => {
    const { admin, master } = await flatWithRooms();
    await admin.send('POST', '/api/v1/periods/2026-11/generate-rent');
    expect((await admin.send('DELETE', `/api/v1/rooms/${master.id}`)).statusCode).toBe(409);
    const empty = (await admin.send('POST', '/api/v1/rooms', { name: 'Box', monthlyRent: 100, effectiveFrom: '2026-01-01' })).json();
    expect((await admin.send('DELETE', `/api/v1/rooms/${empty.id}`)).statusCode).toBe(200);
  });

  it('room edits use optimistic concurrency', async () => {
    const { admin, master } = await flatWithRooms();
    expect((await admin.send('PATCH', `/api/v1/rooms/${master.id}`, { version: 1, name: 'Master Bedroom' })).statusCode).toBe(200);
    const stale = await admin.send('PATCH', `/api/v1/rooms/${master.id}`, { version: 1, name: 'Other' });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error.code).toBe('CONFLICT');
  });

  it('closed period rejects new expenses and generation', async () => {
    const { admin } = await flatWithRooms();
    await admin.send('POST', '/api/v1/periods/2026-10/close');
    expect((await admin.send('POST', '/api/v1/periods/2026-10/generate-rent')).statusCode).toBe(409);
  });

  it('[advance] December holds January rent, with January prices, people, days and due date', async () => {
    const { admin, neha, master, study } = await flatWithRooms();
    await admin.send('POST', `/api/v1/rooms/${master.id}/rent-schedules`, { monthlyRent: 700000, effectiveFrom: '2027-01-01' });
    // Neha leaves Study on 10 January: charged 10 of 31 days.
    const a = (await admin.get('/api/v1/rooms')).json().find((r: { id: string }) => r.id === study.id).assignments[0];
    await admin.send('POST', `/api/v1/assignments/${a.id}/end`, { version: a.version, endDate: '2027-01-10' });
    const { expense } = (await admin.send('POST', '/api/v1/periods/2026-12/generate-rent')).json();
    expect(expense).toMatchObject({ title: 'Room rent for January 2027', periodYm: '2026-12', expenseDate: '2026-12-01', billingFrom: '2027-01-01', billingTo: '2027-01-31', dueDate: '2027-01-05' });
    const m = byMember(expense.shares);
    expect(m[admin.memberId]).toBe(700000);
    expect(m[neha.memberId]).toBe(129032);
    const rent = (await admin.get('/api/v1/periods/2026-12/rent')).json();
    expect(rent.find((r: { memberId: string }) => r.memberId === neha.memberId).days).toBe(10);
    // January is billed and locked; February is open.
    const change = (effectiveFrom: string) => admin.send('POST', `/api/v1/rooms/${master.id}/rent-schedules`, { monthlyRent: 710000, effectiveFrom });
    expect((await change('2027-01-15')).statusCode).toBe(409);
    expect((await change('2027-02-01')).statusCode).toBe(201);
  });

  it('[unpaid] rent has no payer and stays out of balances until an admin records one', async () => {
    const { admin, riya } = await flatWithRooms();
    const net = async () => Object.fromEntries((await admin.get('/api/v1/balances?month=2026-12')).json().members.map((m: { memberId: string; net: number }) => [m.memberId, m.net]));
    const { expense: e } = (await admin.send('POST', '/api/v1/periods/2026-12/generate-rent')).json();
    expect(Object.values(await net()).every((n) => n === 0)).toBe(true);
    expect((await admin.get('/api/v1/reports/monthly?month=2026-12')).json()).toMatchObject({ total: 1800000, collected: 0, overdueShares: 0 });

    const same = { categoryId: e.categoryId, title: e.title, total: e.total, expenseDate: e.expenseDate, dueDate: e.dueDate,
      split: { method: 'CUSTOM', amounts: e.shares.map((s: { memberId: string; amount: number }) => ({ memberId: s.memberId, amount: s.amount })) } };
    const put = (c: typeof admin, body: object) => c.send('PUT', `/api/v1/expenses/${e.id}`, { ...same, ...body });
    expect((await put(riya, { version: 1, payers: [] })).statusCode).toBe(403);
    const paid = (await put(admin, { version: 1, payers: [{ memberId: admin.memberId, amount: 1800000 }] })).json();
    expect(paid).toMatchObject({ allocationMethod: 'ROOM', billingFrom: '2027-01-01', periodYm: '2026-12' });
    const n = await net();
    expect(n[admin.memberId]).toBe(1200000);
    expect(n[riya.memberId]).toBe(-300000);

    // Admin edit: new total and shares show in the rent table; the month cannot move.
    const amounts = same.split.amounts.map((a: { memberId: string; amount: number }) => (a.memberId === riya.memberId ? { ...a, amount: 350000 } : a));
    const edit = { version: 2, total: 1850000, split: { method: 'CUSTOM', amounts }, payers: [{ memberId: admin.memberId, amount: 1850000 }] };
    expect((await put(admin, { ...edit, expenseDate: '2027-01-02' })).statusCode).toBe(400);
    expect((await put(admin, edit)).json()).toMatchObject({ total: 1850000, billingFrom: '2027-01-01' });
    const rows = (await admin.get('/api/v1/periods/2026-12/rent')).json();
    expect(rows.reduce((a: number, r: { amount: number }) => a + r.amount, 0)).toBe(1850000);
    expect(rows.find((r: { memberId: string }) => r.memberId === riya.memberId)).toMatchObject({ amount: 350000, roomName: 'Shared' });
    // Back to unpaid clears it from balances again.
    expect((await put(admin, { ...edit, version: 3, payers: [] })).statusCode).toBe(200);
    expect(Object.values(await net()).every((x) => x === 0)).toBe(true);
  });
});
