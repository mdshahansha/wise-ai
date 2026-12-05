import { create } from 'zustand';

export type SyncState = 'synced' | 'offline' | 'pending' | 'syncing' | 'failed' | 'conflict' | 'unknown';

interface SyncStore {
  state: SyncState;
  pendingCount: number;
  lastSyncedAt: string | null;
  set: (s: Partial<Omit<SyncStore, 'set'>>) => void;
}

/** The real sync engine (Phase 6) drives this. Until then we only report network reachability honestly. */
export const useSyncStore = create<SyncStore>((set) => ({
  state: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'unknown',
  pendingCount: 0,
  lastSyncedAt: null,
  set: (s) => set(s),
}));

export function watchNetwork(): () => void {
  const update = () => useSyncStore.getState().set({ state: navigator.onLine ? 'unknown' : 'offline' });
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  return () => {
    window.removeEventListener('online', update);
    window.removeEventListener('offline', update);
  };
}
