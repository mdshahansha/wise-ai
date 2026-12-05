import { openLocalDb, type OutboxEntry } from './localDb';
import { ApiRequestError, rawRequest } from './api';
import { useSyncStore } from '../store/syncStore';

/** Paths whose creates are safe to replay: the server dedupes them by idempotencyKey. */
const QUEUEABLE = [/^\/expenses$/, /^\/payments$/];
export const isQueueable = (method: string, path: string) => method === 'POST' && QUEUEABLE.some((r) => r.test(path));

export async function enqueue(entry: Pick<OutboxEntry, 'method' | 'path' | 'body' | 'label'>): Promise<void> {
  await (await openLocalDb()).outbox.add({ ...entry, createdAt: new Date().toISOString(), attempts: 0, status: 'pending', lastError: null });
  await refreshCounts();
}

export async function refreshCounts(): Promise<void> {
  const localDb = await openLocalDb();
  const [pending, failed] = await Promise.all([
    localDb.outbox.where('status').equals('pending').count(),
    localDb.outbox.where('status').equals('failed').count(),
  ]);
  const s = useSyncStore.getState();
  const state = failed > 0 ? 'failed' : pending > 0 ? (s.state === 'syncing' ? 'syncing' : 'pending') : s.state === 'pending' || s.state === 'failed' ? 'synced' : s.state;
  s.set({ pendingCount: pending, failedCount: failed, state });
}

let flushing: Promise<FlushResult> | null = null;
export interface FlushResult { sent: number; failed: number; stillPending: number }

/**
 * Replays pending writes oldest first. Stops at the first network error so order is kept.
 * A rejection from the server (validation, permission, closed month) marks that entry failed
 * for the user to retry or discard; it does not block later entries.
 */
export function flushOutbox(): Promise<FlushResult> {
  flushing ??= (async () => {
    const result: FlushResult = { sent: 0, failed: 0, stillPending: 0 };
    const localDb = await openLocalDb();
    const items = await localDb.outbox.where('status').equals('pending').sortBy('id');
    if (items.length) useSyncStore.getState().set({ state: 'syncing' });
    for (const item of items) {
      try {
        await rawRequest(item.method, item.path, item.body);
        await localDb.outbox.delete(item.id!);
        result.sent++;
      } catch (e) {
        if (e instanceof ApiRequestError && e.code === 'NETWORK') {
          await localDb.outbox.update(item.id!, { attempts: item.attempts + 1 });
          useSyncStore.getState().set({ state: 'offline' });
          break;
        }
        if (e instanceof ApiRequestError && e.status === 401) break; // signed out: keep the entry for after sign-in
        await localDb.outbox.update(item.id!, { attempts: item.attempts + 1, status: 'failed', lastError: e instanceof Error ? e.message : 'Rejected' });
        result.failed++;
      }
    }
    result.stillPending = await localDb.outbox.where('status').equals('pending').count();
    if (useSyncStore.getState().state === 'syncing') useSyncStore.getState().set({ state: 'synced', lastSyncedAt: new Date().toISOString() });
    await refreshCounts();
    if (result.sent > 0) window.dispatchEvent(new CustomEvent('flatmate:synced'));
    return result;
  })().finally(() => { flushing = null; });
  return flushing;
}

export const listOutbox = async () => (await openLocalDb()).outbox.orderBy('id').toArray();
export async function retryEntry(id: number) { await (await openLocalDb()).outbox.update(id, { status: 'pending', lastError: null }); await refreshCounts(); return flushOutbox(); }
export async function discardEntry(id: number) { await (await openLocalDb()).outbox.delete(id); await refreshCounts(); }
