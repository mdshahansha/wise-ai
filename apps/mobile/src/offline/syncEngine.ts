import { AppState } from 'react-native';
import { ApiError, NETWORK } from '../services/api';
import { apiFor } from '../services/client';
import { localStore } from './localStore';
import { countsChanged, dataChanged, syncStateChanged } from './syncSlice';

/**
 * Offline sync, same model as the web app (apps/web/src/services/syncEngine.ts + outbox.ts):
 * reads fall back to the last saved copy; expense and payment creates queue in the outbox when
 * the host is unreachable and replay in order (the host dedupes them by idempotencyKey);
 * the host's change feed tells open screens to refetch.
 */
type Dispatch = (a: { type: string; payload?: unknown }) => unknown;
interface Deps { getHost: () => string | null; dispatch: Dispatch }
let deps: Deps | null = null;

/** Wire the engine to the Redux store. Called once from the store module. */
export function bindSync(d: Deps) { deps = d; }

const CURSOR_KEY = 'syncCursor';
const MAX_PAGES = 20;
const PING_MS = 60_000;
/** Reference lists every form needs; saved on each sync so Add works offline from a cold start. */
const WARM_PATHS = ['/members', '/categories'];
const QUEUEABLE = [/^\/expenses$/, /^\/payments$/];
export const isQueueable = (path: string) => QUEUEABLE.some((r) => r.test(path));

const isNetwork = (e: unknown) => e instanceof ApiError && e.code === NETWORK;
function api() {
  const host = deps?.getHost();
  if (!host) throw new ApiError(0, 'NO_HOST', 'No host configured');
  return apiFor(host);
}
const set = (s: 'online' | 'offline' | 'syncing') => deps?.dispatch(syncStateChanged(s));

export async function refreshCounts() {
  deps?.dispatch(countsChanged(await localStore.outboxCounts()));
}

export interface Fetched<T> { data: T; savedAt: string | null }

/** GET from the host and save a copy; when the host is unreachable, return the saved copy. */
export async function cachedGet<T>(path: string): Promise<Fetched<T>> {
  try {
    const data = await api().get<T>(path);
    localStore.cachePut(path, data).catch(() => undefined); // best effort
    return { data, savedAt: null };
  } catch (e) {
    if (!isNetwork(e)) throw e;
    set('offline');
    const hit = await localStore.cacheGet<T>(path).catch(() => undefined);
    if (hit) return hit;
    throw e;
  }
}

/** POST a create. If the host is unreachable and the create is safe to replay, queue it instead. */
export async function submitOrQueue<T>(path: string, body: { idempotencyKey: string }, label: string): Promise<{ queued: false; data: T } | { queued: true }> {
  try {
    const data = await api().post<T>(path, body);
    deps?.dispatch(dataChanged()); // other open screens (Home, Expenses) refetch
    return { queued: false, data };
  } catch (e) {
    if (!isNetwork(e) || !isQueueable(path)) throw e;
    await localStore.outboxAdd({ path, body, label });
    set('offline');
    await refreshCounts();
    return { queued: true };
  }
}

let flushing: Promise<{ sent: number; failed: number }> | null = null;
/**
 * Replays pending writes oldest first. Stops at the first network error so order is kept.
 * A rejection from the host (validation, permission) marks that entry failed for the user to
 * retry or discard; it does not block later entries.
 */
export function flushOutbox() {
  flushing ??= (async () => {
    const r = { sent: 0, failed: 0 };
    let offline = false;
    const items = await localStore.outboxList('pending');
    if (items.length) set('syncing');
    for (const item of items) {
      try {
        await api().post(item.path, item.body);
        await localStore.outboxDelete(item.id);
        r.sent++;
      } catch (e) {
        if (isNetwork(e)) { await localStore.outboxUpdate(item.id, { attempts: item.attempts + 1 }); set('offline'); offline = true; break; }
        if (e instanceof ApiError && e.status === 401) break; // signed out: keep it for after sign-in
        await localStore.outboxUpdate(item.id, { attempts: item.attempts + 1, status: 'failed', lastError: e instanceof Error ? e.message : 'Rejected' });
        r.failed++;
      }
    }
    if (items.length && !offline) set('online');
    await refreshCounts();
    if (r.sent > 0) deps?.dispatch(dataChanged());
    return r;
  })().finally(() => { flushing = null; });
  return flushing;
}

/** Read the host's change feed from this device's cursor. Returns how many changes arrived. */
export async function pullChanges(): Promise<number> {
  let cursor = await localStore.metaGet<number>(CURSOR_KEY);
  let total = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    let res: { changes: unknown[]; nextCursor: number; hasMore: boolean };
    try {
      res = await api().get(cursor === undefined ? '/sync/pull' : `/sync/pull?cursor=${cursor}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 410) {
        // Host data was replaced (restore): saved copies may be wrong. Drop them, keep unsent writes.
        await localStore.cacheClear();
        await localStore.metaSet(CURSOR_KEY, undefined);
        cursor = undefined; total++;
        continue;
      }
      throw e;
    }
    total += res.changes.length;
    cursor = res.nextCursor;
    await localStore.metaSet(CURSOR_KEY, cursor);
    if (!res.hasMore) break;
  }
  if (total > 0) deps?.dispatch(dataChanged());
  return total;
}

let running: Promise<void> | null = null;
/** Check the host, send what is waiting, then pull what others changed. */
export function syncNow(): Promise<void> {
  running ??= (async () => {
    if (!deps?.getHost()) return;
    try { await api().health(); } catch { set('offline'); await refreshCounts(); return; }
    set('online');
    await flushOutbox();
    try { await pullChanges(); } catch (e) { if (isNetwork(e)) set('offline'); }
    await Promise.all(WARM_PATHS.map((p) => cachedGet(p).catch(() => undefined)));
    await refreshCounts();
  })().finally(() => { running = null; });
  return running;
}

export const retryEntry = async (id: number) => { await localStore.outboxUpdate(id, { attempts: 0, status: 'pending', lastError: null }); await refreshCounts(); return flushOutbox(); };
export const discardEntry = async (id: number) => { await localStore.outboxDelete(id); await refreshCounts(); };

/** Background sync: now, when the app comes to the front, and every minute. */
export function startSyncEngine(): () => void {
  const kick = () => { syncNow().catch(() => undefined); };
  const sub = AppState.addEventListener('change', (s) => { if (s === 'active') kick(); });
  const timer = setInterval(kick, PING_MS);
  refreshCounts().then(kick, kick);
  return () => { sub.remove(); clearInterval(timer); };
}
