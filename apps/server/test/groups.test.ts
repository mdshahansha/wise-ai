import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { categoryId, setupFlat, type Client } from './harness';

/** Aarav (flat admin), Riya, Kabir make "Goa Trip"; Neha is a flatmate outside it. */
async function ctx() {
  const c = await setupFlat();
  const [riya, kabir, neha] = c.members as [Client, Client, Client];
  const g = (await riya.send('POST', '/api/v1/groups', { name: 'Goa Trip', kind: 'TRIP', memberIds: [c.admin.memberId, kabir.memberId] })).json();
  const expense = (by: Client, total: number, extra: object = {}) => by.send('POST', `/api/v1/groups/${g.id}/expenses`, {
    categoryId: 'STAY', title: 'Villa', total, expenseDate: '2026-12-20',
    split: { method: 'EQUAL', participants: [c.admin.memberId, riya.memberId, kabir.memberId] }, payers: [{ memberId: by.memberId, amount: total }], ...extra,
  });
  const pay = (by: Client, from: string, to: string, amount: number) => by.send('POST', `/api/v1/groups/${g.id}/payments`, {
    idempotencyKey: randomUUID(), fromMemberId: from, toMemberId: to, amount, paidOn: '2026-12-21', method: 'UPI',
  });
  const net = async (who: Client, id: string) => (await who.get(`/api/v1/groups/${g.id}`)).json().members.find((m: { memberId: string }) => m.memberId === id).net;
  return { ...c, riya, kabir, neha, g, expense, pay, net };
}

/** Everything a flatmate's own view of the flat shows. Group activity must never change it. */
async function flatView(c: Client) {
  return JSON.stringify(await Promise.all(['/api/v1/balances?month=2026-12', '/api/v1/reports/monthly?month=2026-12', '/api/v1/reports/trend?from=2026-11&to=2026-12',
    '/api/v1/expenses?month=2026-12', '/api/v1/payments', '/api/v1/reports/export.csv?from=2026-12&to=2026-12'].map(async (u) => (await c.get(u)).body)));
}

describe('groups', () => {
  it('works like its own small app: expenses, balances, approval, report', async () => {
    const { riya, kabir, admin, g, expense, pay, net } = await ctx();
    expect(g).toMatchObject({ name: 'Goa Trip', kind: 'TRIP', status: 'OPEN', ownerId: riya.memberId });
    expect((await expense(riya, 900000)).statusCode).toBe(201);
    expect(await net(riya, kabir.memberId)).toBe(-300000);
    const p = (await pay(kabir, kabir.memberId, riya.memberId, 300000)).json();
    expect(p.status).toBe('PENDING_VERIFICATION');
    expect(await net(riya, kabir.memberId)).toBe(-300000);
    // The flat admin is in the group but is not the receiver: cannot approve.
    expect((await admin.send('POST', `/api/v1/groups/${g.id}/payments/${p.id}/verify`, { decision: 'VERIFIED' })).statusCode).toBe(403);
    const asked = (await riya.get('/api/v1/notifications')).json().items[0];
    expect(asked).toMatchObject({ kind: 'PAYMENT_REQUEST', group: { id: g.id, name: 'Goa Trip' }, payment: { id: p.id, amount: 300000 } });
    for (let i = 0; i < 2; i++) expect((await riya.send('POST', `/api/v1/groups/${g.id}/payments/${p.id}/verify`, { decision: 'VERIFIED' })).statusCode).toBe(200);
    expect(await net(riya, kabir.memberId)).toBe(0);
    expect(await net(riya, riya.memberId)).toBe(300000);
    expect((await kabir.get('/api/v1/notifications')).json().items[0]).toMatchObject({ kind: 'PAYMENT_APPROVED', group: { name: 'Goa Trip' } });
    const r = (await kabir.get(`/api/v1/groups/${g.id}/report`)).json();
    expect(r).toMatchObject({ total: 900000, byCategory: [{ categoryId: 'STAY', total: 900000 }] });
    expect((await kabir.get(`/api/v1/groups/${g.id}/export.csv`)).body).toContain('Villa');
    expect((await kabir.get(`/api/v1/groups/${g.id}/activity`)).json().map((a: { action: string }) => a.action)).toContain('approve_payment');
  });

  it('a rejected payment changes nothing; a waiting one can be cancelled', async () => {
    const { riya, kabir, g, expense, pay, net } = await ctx();
    await expense(riya, 900000);
    const p = (await pay(kabir, kabir.memberId, riya.memberId, 100000)).json();
    await riya.send('POST', `/api/v1/groups/${g.id}/payments/${p.id}/verify`, { decision: 'REJECTED' });
    expect(await net(riya, kabir.memberId)).toBe(-300000);
    const q = (await pay(kabir, kabir.memberId, riya.memberId, 100000)).json();
    expect((await kabir.send('POST', `/api/v1/groups/${g.id}/payments/${q.id}/cancel`)).json()).toMatchObject({ cancelled: true });
    expect((await riya.get(`/api/v1/groups/${g.id}`)).json().waiting).toEqual([]);
  });

  it('D is blocked from every group route, even as a flat admin', async () => {
    const c = await setupFlat();
    const [riya, kabir, neha] = c.members as [Client, Client, Client];
    // Riya and Kabir only: the flat admin Aarav is the outsider here.
    const g = (await riya.send('POST', '/api/v1/groups', { name: 'Movie night', kind: 'MOVIE', memberIds: [kabir.memberId] })).json();
    const exp = (await riya.send('POST', `/api/v1/groups/${g.id}/expenses`, { categoryId: 'TICKETS', title: 'Tickets', total: 60000, expenseDate: '2026-12-20', split: { method: 'EQUAL', participants: [riya.memberId, kabir.memberId] }, payers: [{ memberId: riya.memberId, amount: 60000 }] })).json();
    const pay = (await kabir.send('POST', `/api/v1/groups/${g.id}/payments`, { idempotencyKey: randomUUID(), fromMemberId: kabir.memberId, toMemberId: riya.memberId, amount: 30000, paidOn: '2026-12-21', method: 'UPI' })).json();
    const routes = c.app.apiRoutes.filter((r) => r.url.startsWith('/api/v1/groups/:id'));
    expect(routes.length).toBeGreaterThanOrEqual(17);
    const fill = (u: string) => u.replace(':id', g.id).replace(':eid', exp.id).replace(':pid', pay.id).replace(':memberId', kabir.memberId);
    for (const outsider of [c.admin, neha]) {
      for (const r of routes) {
        const res = r.method === 'GET' ? await outsider.get(fill(r.url)) : await outsider.send(r.method as 'POST', fill(r.url), { version: 1, decision: 'VERIFIED', memberId: outsider.memberId, reason: 'x' });
        expect(`${r.method} ${r.url} ${res.statusCode}`).toBe(`${r.method} ${r.url} 404`);
      }
      expect((await outsider.get('/api/v1/groups')).json()).toEqual([]);
      expect((await outsider.get('/api/v1/notifications')).json().items).toEqual([]);
      const feed = (await outsider.get('/api/v1/sync/pull?cursor=0')).json().changes;
      expect(feed.filter((x: { entity: string }) => x.entity.startsWith('group') || x.entity === 'notification')).toEqual([]);
      const audit = c.admin === outsider ? (await outsider.get('/api/v1/audit?limit=500')).body : '';
      expect(audit).not.toMatch(/Movie night|group/i);
    }
    expect((await riya.get('/api/v1/groups')).json()).toHaveLength(1);
  });

  it('flat balances, totals, reports and exports are untouched by group money', async () => {
    const { admin, riya, kabir, neha, g, expense, pay } = await ctx();
    await admin.send('POST', '/api/v1/expenses', {
      source: 'SHARED', categoryId: await categoryId(admin, 'Electricity'), title: 'Electricity', total: 400000, expenseDate: '2026-12-02',
      split: { method: 'EQUAL', participants: [admin.memberId, riya.memberId, kabir.memberId, neha.memberId] }, payers: [{ memberId: admin.memberId, amount: 400000 }],
    });
    const before = await Promise.all([admin, riya, neha].map(flatView));
    await expense(riya, 900000);
    const p = (await pay(kabir, kabir.memberId, riya.memberId, 300000)).json();
    await riya.send('POST', `/api/v1/groups/${g.id}/payments/${p.id}/verify`, { decision: 'VERIFIED' });
    expect(await Promise.all([admin, riya, neha].map(flatView))).toEqual(before);
    // And the flat's money never shows up in the group.
    expect((await riya.get(`/api/v1/groups/${g.id}/report`)).json().total).toBe(900000);
    // The assistant only answers about the flat.
    const ai = (await riya.send('POST', '/api/v1/ai/ask', { question: 'How much did we spend this month?' })).body;
    expect(ai).not.toMatch(/9,000|Villa|Goa/);
  });

  it('the creator manages it; flat admin rights count for nothing inside', async () => {
    const { admin, riya, kabir, neha, g, expense } = await ctx();
    for (const [method, url, body] of [['PATCH', '', { version: 1, name: 'X' }], ['POST', '/members', { memberId: neha.memberId }], ['DELETE', `/members/${kabir.memberId}`, undefined], ['POST', '/close', {}]] as const) {
      expect((await admin.send(method, `/api/v1/groups/${g.id}${url}`, body)).statusCode).toBe(403);
    }
    expect((await riya.send('POST', `/api/v1/groups/${g.id}/members`, { memberId: neha.memberId })).statusCode).toBe(200);
    expect((await neha.get(`/api/v1/groups/${g.id}`)).statusCode).toBe(200);
    expect((await riya.send('DELETE', `/api/v1/groups/${g.id}/members/${neha.memberId}`)).statusCode).toBe(200);
    expect((await neha.get(`/api/v1/groups/${g.id}`)).statusCode).toBe(404);
    // Someone with an expense in the group cannot be removed.
    await expense(kabir, 30000);
    expect((await riya.send('DELETE', `/api/v1/groups/${g.id}/members/${kabir.memberId}`)).statusCode).toBe(409);
    // Only flatmates can join.
    expect((await riya.send('POST', `/api/v1/groups/${g.id}/members`, { memberId: randomUUID() })).statusCode).toBe(400);
  });

  it('closes only when everyone is settled and nothing waits; closed is read-only', async () => {
    const { riya, kabir, admin, g, expense, pay } = await ctx();
    const e = (await expense(riya, 90000)).json();
    const close = () => riya.send('POST', `/api/v1/groups/${g.id}/close`);
    expect((await close()).statusCode).toBe(409);
    for (const who of [kabir, admin]) {
      const p = (await pay(who, who.memberId, riya.memberId, 30000)).json();
      if (who === kabir) expect((await close()).statusCode).toBe(409); // still waiting
      await riya.send('POST', `/api/v1/groups/${g.id}/payments/${p.id}/verify`, { decision: 'VERIFIED' });
    }
    expect((await close()).json()).toMatchObject({ status: 'CLOSED' });
    expect((await expense(kabir, 100)).statusCode).toBe(409);
    expect((await pay(kabir, kabir.memberId, riya.memberId, 1)).statusCode).toBe(409);
    expect((await kabir.send('POST', `/api/v1/groups/${g.id}/expenses/${e.id}/void`, { version: 1, reason: 'x' })).statusCode).toBe(409);
    expect((await kabir.get(`/api/v1/groups/${g.id}/expenses`)).json()).toHaveLength(1);
  });

  it('when the creator leaves the flat, the longest-standing member takes over', async () => {
    const { admin, riya, kabir, g } = await ctx();
    const m = (await admin.get('/api/v1/members')).json().find((x: { id: string }) => x.id === riya.memberId);
    await admin.send('PATCH', `/api/v1/members/${m.id}`, { version: m.version, active: false });
    const after = (await kabir.get(`/api/v1/groups/${g.id}`)).json();
    expect(after.ownerId).toBe(admin.memberId);
    expect((await admin.send('PATCH', `/api/v1/groups/${g.id}`, { version: after.version, name: 'Goa 2027' })).statusCode).toBe(200);
  });

  it('group money is checked like flat money', async () => {
    const { riya, neha, g, expense } = await ctx();
    expect((await expense(riya, 1000, { payers: [{ memberId: neha.memberId, amount: 1000 }] })).statusCode).toBe(400);
    expect((await expense(riya, 1000, { payers: [{ memberId: riya.memberId, amount: 999 }] })).statusCode).toBe(400);
    const key = randomUUID();
    const a = await expense(riya, 1000, { idempotencyKey: key });
    const b = await expense(riya, 1000, { idempotencyKey: key });
    expect(b.json().id).toBe(a.json().id);
    expect((await riya.get(`/api/v1/groups/${g.id}/expenses`)).json()).toHaveLength(1);
  });
});
