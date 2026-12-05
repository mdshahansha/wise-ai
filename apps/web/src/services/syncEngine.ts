import { rawRequest } from './api';
import { flushOutbox, refreshCounts } from './outbox';
import { useSyncStore } from '../store/syncStore';

const PING_MS = 30_000;

/** Checks the host, then sends anything waiting in the outbox. */
export async function syncNow(): Promise<void> {
  const s = useSyncStore.getState();
  if (typeof navigator !== 'undefined' && !navigator.onLine) { s.set({ state: 'offline' }); return; }
  try {
    await rawRequest('GET', '/health');
  } catch {
    s.set({ state: 'unknown' });
    await refreshCounts();
    return;
  }
  if (s.state === 'unknown' || s.state === 'offline') s.set({ state: 'synced', lastSyncedAt: new Date().toISOString() });
  await flushOutbox();
}

/** Starts background sync: on load, on reconnect, when the tab is shown, and every 30 s. */
export function startSyncEngine(): () => void {
  const onOffline = () => useSyncStore.getState().set({ state: 'offline' });
  const onVisible = () => { if (document.visibilityState === 'visible') void syncNow(); };
  const kick = () => void syncNow();
  window.addEventListener('online', kick);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisible);
  const timer = window.setInterval(kick, PING_MS);
  void refreshCounts().then(kick);
  return () => {
    window.removeEventListener('online', kick);
    window.removeEventListener('offline', onOffline);
    document.removeEventListener('visibilitychange', onVisible);
    window.clearInterval(timer);
  };
}
