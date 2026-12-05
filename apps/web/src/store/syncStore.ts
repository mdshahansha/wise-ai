import { create } from 'zustand';

export type SyncState = 'synced' | 'offline' | 'pending' | 'syncing' | 'failed' | 'conflict' | 'unknown';

interface SyncStore {
  state: SyncState;
  /** Writes saved on this device and waiting for the host. */
  pendingCount: number;
  /** Writes the host rejected; the user must retry or discard them. */
  failedCount: number;
  lastSyncedAt: string | null;
  set: (s: Partial<Omit<SyncStore, 'set'>>) => void;
}

export const useSyncStore = create<SyncStore>((set) => ({
  state: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'unknown',
  pendingCount: 0,
  failedCount: 0,
  lastSyncedAt: null,
  set: (s) => set(s),
}));
