import Dexie, { type Table } from 'dexie';

/** Last good server response for a GET path, shown while offline or while a fresh copy loads. */
export interface CachedResponse { path: string; data: unknown; savedAt: string }

export type OutboxStatus = 'pending' | 'failed';
/** A write made while the host was unreachable. Replayed in order once the host is back. */
export interface OutboxEntry {
  id?: number;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  body: unknown;
  /** Human label for the pending-changes list, e.g. "Expense: Groceries". */
  label: string;
  createdAt: string;
  attempts: number;
  status: OutboxStatus;
  lastError: string | null;
}

/** Small key/value store for things like the signed-in member, kept for offline start-up. */
export interface MetaEntry { key: string; value: unknown }

class FlatMateDb extends Dexie {
  cache!: Table<CachedResponse, string>;
  outbox!: Table<OutboxEntry, number>;
  meta!: Table<MetaEntry, string>;
  constructor() {
    super('flatmate');
    this.version(1).stores({ cache: 'path, savedAt', outbox: '++id, status, createdAt', meta: 'key' });
  }
}

export const localDb = new FlatMateDb();

export async function readCache<T>(path: string): Promise<{ data: T; savedAt: string } | undefined> {
  try {
    const row = await localDb.cache.get(path);
    return row ? { data: row.data as T, savedAt: row.savedAt } : undefined;
  } catch { return undefined; }
}

export async function writeCache(path: string, data: unknown): Promise<void> {
  try { await localDb.cache.put({ path, data, savedAt: new Date().toISOString() }); } catch { /* storage full or blocked: cache is best effort */ }
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  try { return (await localDb.meta.get(key))?.value as T | undefined; } catch { return undefined; }
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  try { await localDb.meta.put({ key, value }); } catch { /* best effort */ }
}

/** Sign-out wipes everything on this device: cached money data must not outlive the session. */
export async function clearLocalData(): Promise<void> {
  try { await Promise.all([localDb.cache.clear(), localDb.outbox.clear(), localDb.meta.clear()]); } catch { /* best effort */ }
}
