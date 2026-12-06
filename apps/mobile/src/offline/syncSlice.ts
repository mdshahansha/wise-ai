import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

/** online: host reachable; offline: host unreachable, showing saved copies; syncing: sending queued writes. */
export type SyncState = 'online' | 'offline' | 'syncing';
export interface SyncSliceState { state: SyncState; pending: number; failed: number; lastSyncedAt: string | null; revision: number }

const initialState: SyncSliceState = { state: 'online', pending: 0, failed: 0, lastSyncedAt: null, revision: 0 };

const syncSlice = createSlice({
  name: 'sync',
  initialState,
  reducers: {
    syncStateChanged(s, a: PayloadAction<SyncState>) { s.state = a.payload; },
    countsChanged(s, a: PayloadAction<{ pending: number; failed: number }>) { s.pending = a.payload.pending; s.failed = a.payload.failed; },
    /** Something changed on the host or was sent from here: open screens refetch. */
    dataChanged(s) { s.revision += 1; s.lastSyncedAt = new Date().toISOString(); },
  },
});

export const { syncStateChanged, countsChanged, dataChanged } = syncSlice.actions;
export default syncSlice.reducer;
