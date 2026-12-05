import { localStore } from '../src/offline/localStore';
import { cachedGet, flushOutbox, pullChanges, submitOrQueue, syncNow } from '../src/offline/syncEngine';
import { prefs } from '../src/storage/prefs';
import { makeStore } from '../src/store';
import { login, logout, restoreSession } from '../src/store/authSlice';

const ME = { member: { id: 'm1', displayName: 'Rehan', role: 'ADMIN', active: true, username: 'rehan', version: 1 }, flat: { id: 'f1', name: 'Flat' }, deviceId: '11111111-1111-4111-8111-111111111111' };
const json = (status: number, body: unknown) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);
const down = () => Promise.reject(new TypeError('Network request failed'));

let fetchSpy: jest.SpyInstance;
let store: ReturnType<typeof makeStore>;
beforeEach(async () => {
  await localStore.clearAll();
  prefs.setHostUrl('https://h.test');
  fetchSpy = jest.spyOn(globalThis, 'fetch');
  store = makeStore();
  fetchSpy.mockImplementationOnce(() => json(200, ME));
  await store.dispatch(restoreSession());
});
afterEach(() => fetchSpy.mockRestore());

test('reads save a copy and fall back to it when the host is down', async () => {
  fetchSpy.mockImplementationOnce(() => json(200, { total: 5 }));
  expect(await cachedGet('/reports/monthly?month=2026-12')).toEqual({ data: { total: 5 }, savedAt: null });
  await new Promise<void>((r) => { setTimeout(r, 0); });
  fetchSpy.mockImplementationOnce(down);
  const r = await cachedGet<{ total: number }>('/reports/monthly?month=2026-12');
  expect(r.data.total).toBe(5);
  expect(r.savedAt).not.toBeNull();
  expect(store.getState().sync.state).toBe('offline');
});

test('an unread path with the host down is an error, not made-up data', async () => {
  fetchSpy.mockImplementationOnce(down);
  await expect(cachedGet('/expenses?month=2020-01')).rejects.toMatchObject({ code: 'NETWORK' });
});

test('creates queue when offline and replay in order with the same idempotency key', async () => {
  fetchSpy.mockImplementationOnce(down);
  const a = { idempotencyKey: 'k-1', title: 'Wifi' };
  expect(await submitOrQueue('/expenses', a, 'Expense: Wifi')).toEqual({ queued: true });
  fetchSpy.mockImplementationOnce(down);
  await submitOrQueue('/payments', { idempotencyKey: 'k-2' }, 'Payment');
  expect(store.getState().sync.pending).toBe(2);

  fetchSpy.mockImplementationOnce(() => json(201, { id: 'e1' })).mockImplementationOnce(() => json(201, { id: 'p1' }));
  const rev = store.getState().sync.revision;
  expect(await flushOutbox()).toEqual({ sent: 2, failed: 0 });
  expect(fetchSpy.mock.calls.slice(-2).map((c) => [c[0], JSON.parse(c[1].body).idempotencyKey])).toEqual([
    ['https://h.test/api/v1/expenses', 'k-1'], ['https://h.test/api/v1/payments', 'k-2'],
  ]);
  expect(store.getState().sync).toMatchObject({ pending: 0, failed: 0, state: 'online' });
  expect(store.getState().sync.revision).toBe(rev + 1);
});

test('a rejected write is marked failed and does not block the next one; network stops the run', async () => {
  for (const k of ['a', 'b', 'c']) await localStore.outboxAdd({ path: '/expenses', body: { idempotencyKey: k }, label: k });
  fetchSpy
    .mockImplementationOnce(() => json(400, { error: { code: 'VALIDATION', message: 'Month is closed' } }))
    .mockImplementationOnce(() => json(201, {}))
    .mockImplementationOnce(down);
  expect(await flushOutbox()).toEqual({ sent: 1, failed: 1 });
  const left = await localStore.outboxList();
  expect(left.map((e) => [e.label, e.status, e.lastError])).toEqual([['a', 'failed', 'Month is closed'], ['c', 'pending', null]]);
});

test('updates and other non-create calls are never queued', async () => {
  fetchSpy.mockImplementationOnce(down);
  await expect(submitOrQueue('/payments/x/verify', { idempotencyKey: 'z' }, 'v')).rejects.toMatchObject({ code: 'NETWORK' });
  expect(await localStore.outboxList()).toHaveLength(0);
});

test('change feed: cursor saved, 410 drops saved copies but keeps unsent writes', async () => {
  await localStore.cachePut('/members', [1]);
  await localStore.outboxAdd({ path: '/expenses', body: { idempotencyKey: 'q' }, label: 'q' });
  fetchSpy.mockImplementationOnce(() => json(200, { changes: [{ seq: 1 }, { seq: 2 }], nextCursor: 7, hasMore: false }));
  expect(await pullChanges()).toBe(2);
  expect(await localStore.metaGet('syncCursor')).toBe(7);

  fetchSpy.mockImplementationOnce(() => json(410, { error: { code: 'GONE', message: 'replaced' } }))
    .mockImplementationOnce(() => json(200, { changes: [], nextCursor: 3, hasMore: false }));
  await pullChanges();
  expect(String(fetchSpy.mock.calls.at(-1)[0])).toBe('https://h.test/api/v1/sync/pull');
  expect(await localStore.cacheGet('/members')).toBeUndefined();
  expect(await localStore.outboxList()).toHaveLength(1);
});

test('syncNow: host down marks offline and sends nothing', async () => {
  fetchSpy.mockImplementationOnce(down);
  await syncNow();
  expect(store.getState().sync.state).toBe('offline');
  expect(fetchSpy).toHaveBeenCalledTimes(2); // restore + health only
});

test('offline start-up opens with the saved member; sign-out wipes the device copy', async () => {
  const s2 = makeStore();
  fetchSpy.mockImplementationOnce(down);
  await s2.dispatch(restoreSession());
  expect(s2.getState().auth).toMatchObject({ status: 'signedIn', me: { member: { id: 'm1' } } });

  await localStore.outboxAdd({ path: '/expenses', body: { idempotencyKey: 'x' }, label: 'x' });
  fetchSpy.mockImplementationOnce(() => json(200, { ok: true }));
  await s2.dispatch(logout());
  expect(await localStore.outboxList()).toHaveLength(0);
  expect(await localStore.metaGet('me')).toBeUndefined();
});

test('signing in as a different member clears the previous member data', async () => {
  await localStore.cachePut('/members', ['old']);
  fetchSpy.mockImplementationOnce(() => json(200, { ...ME, member: { ...ME.member, id: 'm2' } }));
  await store.dispatch(login({ username: 'sonu', password: 'pw' }));
  expect(await localStore.cacheGet('/members')).toBeUndefined();
});

test('sync saves the member and category lists so forms work offline', async () => {
  fetchSpy.mockImplementation((url: string) => {
    const u = String(url);
    if (u.endsWith('/health')) return json(200, { status: 'ok' });
    if (u.includes('/sync/pull')) return json(200, { changes: [], nextCursor: 1, hasMore: false });
    if (u.endsWith('/members')) return json(200, [{ id: 'm1' }]);
    if (u.endsWith('/categories')) return json(200, [{ id: 'c1' }]);
    return json(404, { error: { code: 'NOT_FOUND', message: u } });
  });
  await syncNow();
  await new Promise<void>((r) => { setTimeout(r, 0); });
  expect((await localStore.cacheGet('/members'))?.data).toEqual([{ id: 'm1' }]);
  expect((await localStore.cacheGet('/categories'))?.data).toEqual([{ id: 'c1' }]);
});

test('a successful create tells open screens to refetch', async () => {
  const rev = store.getState().sync.revision;
  fetchSpy.mockImplementationOnce(() => json(201, { id: 'e9' }));
  expect(await submitOrQueue('/expenses', { idempotencyKey: 'k9' }, 'x')).toEqual({ queued: false, data: { id: 'e9' } });
  expect(store.getState().sync.revision).toBe(rev + 1);
});
