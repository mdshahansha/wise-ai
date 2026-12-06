import { openAsync, type DB } from '@op-engineering/op-sqlite';

/**
 * On-device SQLite copy (op-sqlite). Same three stores as the web app's Dexie database:
 * - cache:  last good host response per GET path, shown while offline
 * - outbox: creates made while the host was unreachable, replayed in order
 * - meta:   small key/value data (sync cursor, signed-in member for offline start-up)
 * Sign-out wipes all of it: cached money data must not outlive the session.
 */
export type OutboxStatus = 'pending' | 'failed';
export interface OutboxEntry {
  id: number; method: 'POST'; path: string; body: unknown; label: string;
  createdAt: string; attempts: number; status: OutboxStatus; lastError: string | null;
}

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS cache (path TEXT PRIMARY KEY, data TEXT NOT NULL, saved_at TEXT NOT NULL)',
  `CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, method TEXT NOT NULL, path TEXT NOT NULL, body TEXT NOT NULL,
     label TEXT NOT NULL, created_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending', last_error TEXT)`,
  'CREATE INDEX IF NOT EXISTS outbox_status ON outbox (status, id)',
  'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
];

let opening: Promise<DB> | null = null;
function db(): Promise<DB> {
  opening ??= (async () => {
    const d = await openAsync({ name: 'flatmate.sqlite' });
    for (const s of SCHEMA) await d.execute(s);
    return d;
  })();
  return opening;
}

const rows = async (sql: string, params: (string | number | null)[] = []) => (await (await db()).execute(sql, params)).rows;
const run = async (sql: string, params: (string | number | null)[] = []) => { await (await db()).execute(sql, params); };

export const localStore = {
  async cacheGet<T>(path: string): Promise<{ data: T; savedAt: string } | undefined> {
    const [r] = await rows('SELECT data, saved_at FROM cache WHERE path = ?', [path]);
    return r ? { data: JSON.parse(String(r.data)) as T, savedAt: String(r.saved_at) } : undefined;
  },
  cachePut: (path: string, data: unknown) =>
    run('INSERT INTO cache (path, data, saved_at) VALUES (?,?,?) ON CONFLICT(path) DO UPDATE SET data = excluded.data, saved_at = excluded.saved_at',
      [path, JSON.stringify(data), new Date().toISOString()]),
  cacheClear: () => run('DELETE FROM cache'),

  outboxAdd: (e: Pick<OutboxEntry, 'path' | 'body' | 'label'>) =>
    run("INSERT INTO outbox (method, path, body, label, created_at) VALUES ('POST',?,?,?,?)", [e.path, JSON.stringify(e.body), e.label, new Date().toISOString()]),
  async outboxList(status?: OutboxStatus): Promise<OutboxEntry[]> {
    const rs = await rows(status ? 'SELECT * FROM outbox WHERE status = ? ORDER BY id' : 'SELECT * FROM outbox ORDER BY id', status ? [status] : []);
    return rs.map((r) => ({
      id: Number(r.id), method: 'POST', path: String(r.path), body: JSON.parse(String(r.body)), label: String(r.label),
      createdAt: String(r.created_at), attempts: Number(r.attempts), status: r.status as OutboxStatus, lastError: r.last_error == null ? null : String(r.last_error),
    }));
  },
  async outboxCounts(): Promise<{ pending: number; failed: number }> {
    const rs = await rows('SELECT status, COUNT(*) AS n FROM outbox GROUP BY status');
    const n = (s: string) => Number(rs.find((r) => r.status === s)?.n ?? 0);
    return { pending: n('pending'), failed: n('failed') };
  },
  outboxUpdate: (id: number, p: { attempts: number; status?: OutboxStatus; lastError?: string | null }) =>
    run('UPDATE outbox SET attempts = ?, status = COALESCE(?, status), last_error = ? WHERE id = ?', [p.attempts, p.status ?? null, p.lastError ?? null, id]),
  outboxDelete: (id: number) => run('DELETE FROM outbox WHERE id = ?', [id]),

  async metaGet<T>(key: string): Promise<T | undefined> {
    const [r] = await rows('SELECT value FROM meta WHERE key = ?', [key]);
    return r ? (JSON.parse(String(r.value)) as T) : undefined;
  },
  metaSet: (key: string, value: unknown) =>
    value === undefined ? run('DELETE FROM meta WHERE key = ?', [key])
      : run('INSERT INTO meta (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)]),

  async clearAll(): Promise<void> {
    await run('DELETE FROM cache'); await run('DELETE FROM outbox'); await run('DELETE FROM meta');
  },
};
export type LocalStore = typeof localStore;
