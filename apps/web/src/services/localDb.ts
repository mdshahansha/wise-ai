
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

export type FlatMateDb = import('./dexieDb').FlatMateDb;

let opening: Promise<FlatMateDb> | null = null;
/**
 * The on-device database. Dexie is loaded on first use rather than in the start-up bundle,
 * so the sign-in screen and shell paint sooner.
 */
export function openLocalDb(): Promise<FlatMateDb> {
  opening ??= import('./dexieDb').then((m) => m.createDb());
  return opening;
}

export async function readCache<T>(path: string): Promise<{ data: T; savedAt: string } | undefined> {
  try {
    const row = await (await openLocalDb()).cache.get(path);
    return row ? { data: row.data as T, savedAt: row.savedAt } : undefined;
  } catch { return undefined; }
}

export async function writeCache(path: string, data: unknown): Promise<void> {
  try { await (await openLocalDb()).cache.put({ path, data, savedAt: new Date().toISOString() }); } catch { /* storage full or blocked: cache is best effort */ }
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  try { return (await (await openLocalDb()).meta.get(key))?.value as T | undefined; } catch { return undefined; }
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  try { await (await openLocalDb()).meta.put({ key, value }); } catch { /* best effort */ }
}

/** Sign-out wipes everything on this device: cached money data must not outlive the session. */
export async function clearLocalData(): Promise<void> {
  try { const db = await openLocalDb(); await Promise.all([db.cache.clear(), db.outbox.clear(), db.meta.clear()]); } catch { /* best effort */ }
}
