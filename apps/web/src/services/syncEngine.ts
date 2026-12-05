import type { SyncPullResponse } from '@flatmate/shared';
import { ApiRequestError, rawRequest } from './api';
import { getMeta, openLocalDb, setMeta } from './localDb';
import { flushOutbox, refreshCounts } from './outbox';
import { useSyncStore } from '../store/syncStore';

const PING_MS = 60_000;
const CURSOR_KEY = 'syncCursor';
const MAX_PAGES = 20;

/**
 * Reads the host's change feed from this device's cursor. When anything changed, open pages
 * refetch (they listen for `flatmate:synced`). Returns how many changes arrived.
 */
export async function pullChanges(): Promise<number> {
  let cursor = await getMeta<number>(CURSOR_KEY);
  let total = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    let res: SyncPullResponse;
    try {
      res = await rawRequest<SyncPullResponse>('GET', cursor === undefined ? '/sync/pull' : `/sync/pull?cursor=${cursor}`);
    } catch (e) {
      if (e instanceof ApiRequestError && e.status === 410) {
        // Host data was replaced (restore). Saved copies may be wrong: drop them, keep unsent writes.
        await (await openLocalDb()).cache.clear();
        await setMeta(CURSOR_KEY, undefined);
        cursor = undefined;
        total++;
        continue;
      }
      throw e;
    }
    total += res.changes.length;
    cursor = res.nextCursor;
    await setMeta(CURSOR_KEY, cursor);
    if (!res.hasMore) break;
  }
  if (total > 0) window.dispatchEvent(new CustomEvent('flatmate:synced'));
  return total;
}

let running: Promise<void> | null = null;

/** Checks the host, sends anything waiting in the outbox, then pulls what others changed. */
export function syncNow(): Promise<void> {
  running ??= (async () => {
    const s = useSyncStore.getState();
    if (typeof navigator !== 'undefined' && !navigator.onLine) { s.set({ state: 'offline' }); return; }
    try {
      await rawRequest('GET', '/health');
    } catch {
      s.set({ state: 'unknown' });
      closeEvents();
      await refreshCounts();
      return;
    }
    if (s.state === 'unknown' || s.state === 'offline') s.set({ state: 'synced' });
    await flushOutbox();
    try {
      await pullChanges();
      openEvents();
      useSyncStore.getState().set({ lastSyncedAt: new Date().toISOString() });
    } catch (e) {
      // 401: not signed in yet. The next sync after sign-in pulls.
      if (!(e instanceof ApiRequestError && e.status === 401)) useSyncStore.getState().set({ state: 'unknown' });
    }
    await refreshCounts();
  })().finally(() => { running = null; });
  return running;
}

let events: EventSource | null = null;
let nudge: number | undefined;

/** Live nudge from the host: when anyone saves, pull within a moment instead of waiting a minute. */
function openEvents(): void {
  if (events || typeof EventSource === 'undefined') return;
  events = new EventSource('/api/v1/sync/events');
  events.addEventListener('changed', (ev) => {
    const { cursor } = JSON.parse((ev as MessageEvent<string>).data) as { cursor: number };
    void getMeta<number>(CURSOR_KEY).then((mine) => {
      if (mine !== undefined && cursor <= mine) return;
      window.clearTimeout(nudge);
      nudge = window.setTimeout(() => void syncNow(), 300);
    });
  });
  // The browser retries on its own; if the host refuses (signed out), stop and let the next sync reopen.
  events.onerror = () => { if (events?.readyState === EventSource.CLOSED) closeEvents(); };
}

function closeEvents(): void {
  events?.close();
  events = null;
}

/** Starts background sync: on load, reconnect, tab shown, live host nudges, and every 60 s. */
export function startSyncEngine(): () => void {
  const onOffline = () => { useSyncStore.getState().set({ state: 'offline' }); closeEvents(); };
  const onVisible = () => { if (document.visibilityState === 'visible') void syncNow(); };
  const kick = () => void syncNow();
  window.addEventListener('online', kick);
  window.addEventListener('offline', onOffline);
  window.addEventListener('flatmate:signed-in', kick);
  window.addEventListener('flatmate:signed-out', closeEvents);
  document.addEventListener('visibilitychange', onVisible);
  const timer = window.setInterval(kick, PING_MS);
  void refreshCounts().then(kick);
  return () => {
    window.removeEventListener('online', kick);
    window.removeEventListener('offline', onOffline);
    window.removeEventListener('flatmate:signed-in', kick);
    window.removeEventListener('flatmate:signed-out', closeEvents);
    document.removeEventListener('visibilitychange', onVisible);
    window.clearInterval(timer);
    closeEvents();
  };
}
