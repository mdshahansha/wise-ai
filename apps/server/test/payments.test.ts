import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { categoryId, setupFlat, type Client } from './harness';

async function ctx() {
  const c = await setupFlat();
  const [riya, kabir, neha] = c.members as [Client, Client, Client];
  const all = [c.admin, riya, kabir, neha].map((x) => x.memberId);
  // Aarav (admin) pays a 4,000 bill split equally: each owes 1,000; Aarav's own share is self-covered.
  const bill = (await c.admin.send('POST', '/api/v1/expenses', {
    source: 'SHARED', categoryId: await categoryId(c.admin, 'Electricity'), title: 'Electricity', total: 400000,
    expenseDate: '2026-12-02', dueDate: '2026-12-12', split: { method: 'EQUAL', participants: all },
    payers: [{ memberId: c.admin.memberId, amount: 400000 }],
  })).json();
  return { ...c, riya, kabir, neha, bill };
}

const pay = (from: Client, to: string, amount: number, extra: object = {}) => from.send('POST', '/api/v1/payments', {
  idempotencyKey: randomUUID(), fromMemberId: from.memberId, toMemberId: to, amount, paidOn: '2026-12-05', method: 'UPI', ...extra,
});
const net = async (c: Client, id: string) =>
  ((await c.get('/api/v1/balances?month=2026-12')).json().members as { memberId: string; net: number }[]).find((m) => m.memberId === id)!.net;
const shareOf = async (c: Client, expenseId: string, memberId: string) =>
  ((await c.get(`/api/v1/expenses/${expenseId}`)).json().shares as { memberId: string; amount: number; paid: number }[]).find((s) => s.memberId === memberId)!;

describe('payments and balances', () => {
  it('payer is self-covered; others owe their share', async () => {
    const { admin, riya, bill } = await ctx();
    expect((await shareOf(admin, bill.id, admin.memberId)).paid).toBe(100000);
    expect((await shareOf(admin, bill.id, riya.memberId)).paid).toBe(0);
    expect(await net(admin, admin.memberId)).toBe(300000);
    expect(await net(admin, riya.memberId)).toBe(-100000);
  });

  it('[S7] partial payment: pending until receiver verifies, then outstanding drops', async () => {
    const { admin, riya, bill } = await ctx();
    const p = (await pay(riya, admin.memberId, 40000)).json();
    expect(p.status).toBe('PENDING_VERIFICATION');
    expect(await net(admin, riya.memberId)).toBe(-100000);
    const bal = (await admin.get('/api/v1/balances?month=2026-12')).json();
    expect(bal.members.find((m: { memberId: string }) => m.memberId === riya.memberId).pendingVerification).toBe(40000);
    expect((await admin.send('POST', `/api/v1/payments/${p.id}/verify`, { decision: 'VERIFIED' })).statusCode).toBe(200);
    expect(await net(admin, riya.memberId)).toBe(-60000);
    expect((await shareOf(admin, bill.id, riya.memberId)).paid).toBe(40000);
  });

  it('full payment marks the share paid; the sum of all nets is zero', async () => {
    const { admin, riya, kabir, neha, bill } = await ctx();
    for (const c of [riya, kabir]) {
      const p = (await pay(c, admin.memberId, 100000)).json();
      await admin.send('POST', `/api/v1/payments/${p.id}/verify`, { decision: 'VERIFIED' });
    }
    expect((await shareOf(admin, bill.id, riya.memberId)).paid).toBe(100000);
    const bal = (await admin.get('/api/v1/balances?month=2026-12')).json();
    expect(bal.members.reduce((a: number, m: { net: number }) => a + m.net, 0)).toBe(0);
    expect(await net(admin, neha.memberId)).toBe(-100000);
    expect(bal).not.toHaveProperty('settlements');
  });

  it('[S8] duplicate submissions with the same idempotency key create one payment', async () => {
    const { admin, riya } = await ctx();
    const key = randomUUID();
    const a = await pay(riya, admin.memberId, 50000, { idempotencyKey: key });
    const b = await pay(riya, admin.memberId, 50000, { idempotencyKey: key });
    expect(a.statusCode).toBe(201);
    expect(b.statusCode).toBe(200);
    expect(b.json().id).toBe(a.json().id);
    expect((await admin.get('/api/v1/payments')).json()).toHaveLength(1);
  });

  it('look-alike payment with a new key is flagged, not blocked', async () => {
    const { admin, riya } = await ctx();
    await pay(riya, admin.memberId, 50000, { reference: 'UPI123' });
    const second = (await pay(riya, admin.memberId, 50000, { reference: 'UPI123' })).json();
    expect(second.possibleDuplicateOf).toBeTruthy();
  });

  it('members can only record their own payments; only the receiver verifies', async () => {
    const { admin, riya, kabir } = await ctx();
    expect((await riya.send('POST', '/api/v1/payments', {
      idempotencyKey: randomUUID(), fromMemberId: kabir.memberId, toMemberId: admin.memberId, amount: 100, paidOn: '2026-12-05', method: 'CASH',
    })).statusCode).toBe(403);
    const p = (await pay(riya, admin.memberId, 100)).json();
    expect((await kabir.send('POST', `/api/v1/payments/${p.id}/verify`, { decision: 'VERIFIED' })).statusCode).toBe(403);
    expect((await riya.send('POST', `/api/v1/payments/${p.id}/verify`, { decision: 'VERIFIED' })).statusCode).toBe(403);
    expect((await admin.send('POST', `/api/v1/payments/${p.id}/verify`, { decision: 'REJECTED' })).statusCode).toBe(200);
    expect((await admin.send('POST', `/api/v1/payments/${p.id}/verify`, { decision: 'VERIFIED' })).statusCode).toBe(409);
  });

  it('payment recorded by the receiver is confirmed at once, for members and admins', async () => {
    const { admin, riya, kabir } = await ctx();
    const received = (c: Client) => c.send('POST', '/api/v1/payments', { idempotencyKey: randomUUID(), fromMemberId: riya.memberId, toMemberId: c.memberId, amount: 100, paidOn: '2026-12-05', method: 'CASH' });
    expect((await received(kabir)).json().status).toBe('VERIFIED');
    expect((await received(admin)).json().status).toBe('VERIFIED');
    expect((await riya.get('/api/v1/notifications')).json()).toEqual({ unread: 0, items: [] });
  });

  it('an admin payment waits too, and an admin cannot approve for someone else', async () => {
    const { admin, riya, kabir } = await ctx();
    const own = (await pay(admin, riya.memberId, 5000)).json();
    expect(own.status).toBe('PENDING_VERIFICATION');
    const between = (await admin.send('POST', '/api/v1/payments', { idempotencyKey: randomUUID(), fromMemberId: riya.memberId, toMemberId: kabir.memberId, amount: 7000, paidOn: '2026-12-05', method: 'CASH' })).json();
    expect(between.status).toBe('PENDING_VERIFICATION');
    const before = (await admin.get('/api/v1/balances?month=2026-12')).json();
    for (const id of [own.id, between.id]) for (const decision of ['VERIFIED', 'REJECTED']) {
      expect((await admin.send('POST', `/api/v1/payments/${id}/verify`, { decision })).statusCode).toBe(403);
    }
    expect((await admin.get('/api/v1/balances?month=2026-12')).json()).toEqual(before);
    expect(before.waiting).toHaveLength(2);
    expect((await kabir.send('POST', `/api/v1/payments/${between.id}/verify`, { decision: 'VERIFIED' })).statusCode).toBe(200);
    expect(await net(admin, kabir.memberId)).toBe(-107000);
    // Both the payer and the admin who recorded it hear back.
    for (const c of [riya, admin]) expect((await c.get('/api/v1/notifications')).json().items.map((n: { kind: string }) => n.kind)).toContain('PAYMENT_APPROVED');
  });

  it('approving twice counts once; the opposite answer is refused', async () => {
    const { admin, riya } = await ctx();
    const p = (await pay(riya, admin.memberId, 40000)).json();
    const answer = (decision: string) => admin.send('POST', `/api/v1/payments/${p.id}/verify`, { decision });
    expect((await answer('VERIFIED')).statusCode).toBe(200);
    expect((await answer('VERIFIED')).statusCode).toBe(200);
    expect((await answer('REJECTED')).statusCode).toBe(409);
    expect(await net(admin, riya.memberId)).toBe(-60000);
    expect(await net(admin, admin.memberId)).toBe(260000);
    expect((await riya.get('/api/v1/notifications')).json()).toMatchObject({ unread: 1 });
  });

  it('notifications: receiver is asked, payer is told, only the owner sees and reads them', async () => {
    const { admin, riya, kabir } = await ctx();
    const p = (await pay(riya, admin.memberId, 40000)).json();
    const list = async (c: Client) => (await c.get('/api/v1/notifications')).json();
    const asked = await list(admin);
    expect(asked).toMatchObject({ unread: 1, items: [{ kind: 'PAYMENT_REQUEST', readAt: null, payment: { id: p.id, fromMemberId: riya.memberId, amount: 40000, status: 'PENDING_VERIFICATION' } }] });
    expect((await list(kabir)).items).toEqual([]);
    await kabir.send('POST', '/api/v1/notifications/read', { ids: [asked.items[0].id] });
    expect((await list(admin)).unread).toBe(1);
    const before = await net(admin, riya.memberId);
    await admin.send('POST', `/api/v1/payments/${p.id}/verify`, { decision: 'REJECTED' });
    expect(await net(admin, riya.memberId)).toBe(before);
    expect((await list(admin)).unread).toBe(0);
    expect(await list(riya)).toMatchObject({ unread: 1, items: [{ kind: 'PAYMENT_REJECTED', payment: { cancelled: false } }] });
    await riya.send('POST', '/api/v1/notifications/read', {});
    expect((await list(riya)).unread).toBe(0);
    // The change feed tells only the owner about their notification.
    const feed = (await kabir.get('/api/v1/sync/pull?cursor=0')).json().changes;
    expect(feed.some((x: { entity: string }) => x.entity === 'notification')).toBe(false);
  });

  it('a waiting payment can be cancelled by its recorder or payer, not by others or the receiver', async () => {
    const { admin, riya, kabir } = await ctx();
    const p = (await pay(riya, kabir.memberId, 100)).json();
    const cancel = (c: Client) => c.send('POST', `/api/v1/payments/${p.id}/cancel`);
    expect((await cancel(admin)).statusCode).toBe(403);
    expect((await cancel(kabir)).statusCode).toBe(403);
    expect((await cancel(riya)).json()).toMatchObject({ status: 'REJECTED', cancelled: true });
    expect((await cancel(riya)).statusCode).toBe(200);
    expect((await kabir.send('POST', `/api/v1/payments/${p.id}/verify`, { decision: 'VERIFIED' })).statusCode).toBe(409);
    expect((await kabir.get('/api/v1/notifications')).json().unread).toBe(0);
    expect((await admin.get('/api/v1/balances?month=2026-12')).json().waiting).toEqual([]);
  });

  it('refuses a payment to someone who left the flat, since nobody could approve it', async () => {
    const { admin, riya, kabir } = await ctx();
    const m = (await admin.get('/api/v1/members')).json().find((x: { id: string }) => x.id === kabir.memberId);
    await admin.send('PATCH', `/api/v1/members/${m.id}`, { version: m.version, active: false });
    const r = await pay(riya, kabir.memberId, 100);
    expect(r.statusCode).toBe(400);
    expect(r.json().error.message).toMatch(/left the flat/);
  });

  it('reversal restores the balance and keeps history; payments cannot be edited or deleted', async () => {
    const { admin, db, riya } = await ctx();
    const p = (await pay(riya, admin.memberId, 100000)).json();
    await admin.send('POST', `/api/v1/payments/${p.id}/verify`, { decision: 'VERIFIED' });
    expect(await net(admin, riya.memberId)).toBe(0);
    expect((await riya.send('POST', `/api/v1/payments/${p.id}/reverse`, { idempotencyKey: randomUUID(), reason: 'x' })).statusCode).toBe(403);
    const rev = await admin.send('POST', `/api/v1/payments/${p.id}/reverse`, { idempotencyKey: randomUUID(), reason: 'Bounced' });
    expect(rev.statusCode).toBe(201);
    expect(await net(admin, riya.memberId)).toBe(-100000);
    expect((await admin.send('POST', `/api/v1/payments/${p.id}/reverse`, { idempotencyKey: randomUUID(), reason: 'again' })).statusCode).toBe(409);
    const list = (await admin.get('/api/v1/payments')).json();
    expect(list).toHaveLength(2);
    expect(list.find((x: { id: string }) => x.id === p.id).reversedBy).toBe(rev.json().id);
    expect(() => db.exec(`UPDATE payments SET amount_paise = 1 WHERE id = '${p.id}'`)).toThrow(/append-only/);
    expect(() => db.exec(`DELETE FROM payments WHERE id = '${p.id}'`)).toThrow(/append-only/);
  });

  it('[rule 15] editing an expense re-allocates payments; voiding releases them', async () => {
    const { admin, riya, bill } = await ctx();
    const p = (await pay(riya, admin.memberId, 100000)).json();
    await admin.send('POST', `/api/v1/payments/${p.id}/verify`, { decision: 'VERIFIED' });
    const all = bill.shares.map((s: { memberId: string }) => s.memberId);
    const upd = await admin.send('PUT', `/api/v1/expenses/${bill.id}`, {
      categoryId: bill.categoryId, title: 'Electricity', total: 800000, expenseDate: '2026-12-02', dueDate: '2026-12-12',
      split: { method: 'EQUAL', participants: all }, payers: [{ memberId: admin.memberId, amount: 800000 }], version: 1,
    });
    expect(upd.statusCode).toBe(200);
    expect((await shareOf(admin, bill.id, riya.memberId)).paid).toBe(100000);
    expect(await net(admin, riya.memberId)).toBe(-100000);
    await admin.send('POST', `/api/v1/expenses/${bill.id}/void`, { version: 2, reason: 'Wrong bill' });
    expect(await net(admin, riya.memberId)).toBe(100000); // payment now a credit
    const payment = (await admin.get('/api/v1/payments')).json()[0];
    expect(payment.allocated).toBe(0);
  });

  it('payment made before an expense is allocated once the expense exists', async () => {
    const c = await setupFlat();
    const riya = c.members[0]!;
    const p = (await pay(riya, c.admin.memberId, 50000)).json();
    await c.admin.send('POST', `/api/v1/payments/${p.id}/verify`, { decision: 'VERIFIED' });
    const e = (await c.admin.send('POST', '/api/v1/expenses', {
      source: 'SHARED', categoryId: await categoryId(c.admin, 'Wi-Fi'), title: 'Wi-Fi', total: 100000, expenseDate: '2026-12-03',
      split: { method: 'EQUAL', participants: [c.admin.memberId, riya.memberId] }, payers: [{ memberId: c.admin.memberId, amount: 100000 }],
    })).json();
    expect(e.shares.find((s: { memberId: string }) => s.memberId === riya.memberId).paid).toBe(50000);
  });

  it('audit log is admin-only', async () => {
    const { admin, riya } = await ctx();
    expect((await riya.get('/api/v1/audit')).statusCode).toBe(403);
    const log = (await admin.get('/api/v1/audit')).json();
    expect(log.length).toBeGreaterThan(3);
  });
});
