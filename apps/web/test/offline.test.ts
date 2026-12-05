import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/services/api';
import { clearLocalData, localDb, readCache } from '../src/services/localDb';
import { flushOutbox, listOutbox, retryEntry } from '../src/services/outbox';
import { useSyncStore } from '../src/store/syncStore';

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;
let handler: Handler;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const down: Handler = () => { throw new TypeError('Failed to fetch'); };

beforeEach(async () => {
  await clearLocalData();
  useSyncStore.setState({ state: 'unknown', pendingCount: 0, failedCount: 0, lastSyncedAt: null });
  vi.stubGlobal('fetch', vi.fn((url: string, init: RequestInit) => Promise.resolve().then(() => handler(url, init))));
});
afterEach(() => vi.unstubAllGlobals());

const expense = (key: string, title: string) => ({ idempotencyKey: key, source: 'EXTRA', title, total: 1000 });

describe('offline read cache', () => {
  it('saves GET responses and serves them when the host is down', async () => {
    handler = () => json(200, [{ id: 'm1' }]);
    await api.get('/members');
    await new Promise((r) => setTimeout(r, 0));
    handler = down;
    await expect(api.get('/members')).rejects.toMatchObject({ code: 'NETWORK' });
    expect((await readCache('/members'))?.data).toEqual([{ id: 'm1' }]);
  });
});

describe('outbox', () => {
  it('sends directly when the host is up', async () => {
    handler = () => json(201, { id: 'e1' });
    const r = await api.submit('/expenses', expense('k1', 'Milk'), 'Expense: Milk');
    expect(r).toEqual({ queued: false, data: { id: 'e1' } });
    expect(await listOutbox()).toHaveLength(0);
  });

  it('queues when offline and replays in order once back, without duplicates', async () => {
    handler = down;
    expect((await api.submit('/expenses', expense('k1', 'Milk'), 'Expense: Milk')).queued).toBe(true);
    expect((await api.submit('/payments', { idempotencyKey: 'k2', amount: 500 }, 'Payment ₹5.00')).queued).toBe(true);
    expect(useSyncStore.getState().pendingCount).toBe(2);
    expect(useSyncStore.getState().state).toBe('pending');

    const seen: string[] = [];
    handler = (url, init) => { seen.push(`${url} ${(JSON.parse(init.body as string) as { idempotencyKey: string }).idempotencyKey}`); return json(201, {}); };
    const r = await flushOutbox();
    expect(r).toEqual({ sent: 2, failed: 0, stillPending: 0 });
    expect(seen).toEqual(['/api/v1/expenses k1', '/api/v1/payments k2']);
    expect(await listOutbox()).toHaveLength(0);
    expect(useSyncStore.getState()).toMatchObject({ pendingCount: 0, state: 'synced' });
  });

  it('stops at a network error and keeps the rest in order', async () => {
    handler = down;
    await api.submit('/expenses', expense('a', 'A'), 'A');
    await api.submit('/expenses', expense('b', 'B'), 'B');
    let calls = 0;
    handler = () => { calls++; if (calls === 1) return json(201, {}); throw new TypeError('Failed to fetch'); };
    const r = await flushOutbox();
    expect(r).toMatchObject({ sent: 1, stillPending: 1 });
    expect((await listOutbox()).map((e) => e.label)).toEqual(['B']);
  });

  it('marks a host rejection as failed, keeps going, and allows retry', async () => {
    handler = down;
    await api.submit('/expenses', expense('a', 'A'), 'A');
    await api.submit('/expenses', expense('b', 'B'), 'B');
    handler = (_u, init) => (init.body as string).includes('"a"')
      ? json(409, { error: { code: 'PERIOD_CLOSED', message: '2026-11 is closed' } })
      : json(201, {});
    const r = await flushOutbox();
    expect(r).toEqual({ sent: 1, failed: 1, stillPending: 0 });
    const [left] = await listOutbox();
    expect(left).toMatchObject({ label: 'A', status: 'failed', lastError: '2026-11 is closed' });
    expect(useSyncStore.getState()).toMatchObject({ failedCount: 1, state: 'failed' });

    handler = () => json(201, {});
    await retryEntry(left!.id!);
    expect(await listOutbox()).toHaveLength(0);
    expect(useSyncStore.getState().failedCount).toBe(0);
  });

  it('does not queue validation errors from a reachable host', async () => {
    handler = () => json(400, { error: { code: 'VALIDATION', message: 'Bad amount' } });
    await expect(api.submit('/expenses', expense('x', 'X'), 'X')).rejects.toMatchObject({ status: 400 });
    expect(await localDb.outbox.count()).toBe(0);
  });

  it('sign-out wipes cached data and the outbox', async () => {
    handler = down;
    await api.submit('/expenses', expense('a', 'A'), 'A');
    await clearLocalData();
    expect(await localDb.outbox.count()).toBe(0);
    expect(await localDb.cache.count()).toBe(0);
  });
});

describe('host behind a proxy', () => {
  it('treats a bare 500 or 502 from a proxy as unreachable and queues the write', async () => {
    handler = () => new Response('', { status: 500 });
    expect((await api.submit('/expenses', expense('p', 'P'), 'P')).queued).toBe(true);
    handler = () => new Response('Bad Gateway', { status: 502 });
    await expect(api.get('/members')).rejects.toMatchObject({ code: 'NETWORK' });
  });

  it('still reports a real server error with a FlatMate error body', async () => {
    handler = () => json(500, { error: { code: 'INTERNAL', message: 'Boom' } });
    await expect(api.submit('/expenses', expense('q', 'Q'), 'Q')).rejects.toMatchObject({ status: 500, message: 'Boom' });
  });
});
