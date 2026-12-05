/**
 * Web preview stand-in for src/offline/localStore.ts (op-sqlite is native-only here).
 * Same API, kept in localStorage. Preview only.
 */
import type { LocalStore, OutboxEntry, OutboxStatus } from '../../src/offline/localStore';

const K = 'flatmate.local';
type Shape = { cache: Record<string, { data: unknown; savedAt: string }>; outbox: OutboxEntry[]; meta: Record<string, unknown>; nextId: number };
const read = (): Shape => JSON.parse(localStorage.getItem(K) ?? 'null') ?? { cache: {}, outbox: [], meta: {}, nextId: 1 };
const write = (s: Shape) => localStorage.setItem(K, JSON.stringify(s));
const mutate = async (fn: (s: Shape) => void) => { const s = read(); fn(s); write(s); };

export const localStore: LocalStore = {
  cacheGet: async <T,>(path: string) => read().cache[path] as { data: T; savedAt: string } | undefined,
  cachePut: (path, data) => mutate((s) => { s.cache[path] = { data, savedAt: new Date().toISOString() }; }),
  cacheClear: () => mutate((s) => { s.cache = {}; }),
  outboxAdd: (e) => mutate((s) => { s.outbox.push({ id: s.nextId++, method: 'POST', ...e, createdAt: new Date().toISOString(), attempts: 0, status: 'pending', lastError: null }); }),
  outboxList: async (status?: OutboxStatus) => read().outbox.filter((e) => !status || e.status === status),
  outboxCounts: async () => { const o = read().outbox; return { pending: o.filter((e) => e.status === 'pending').length, failed: o.filter((e) => e.status === 'failed').length }; },
  outboxUpdate: (id, p) => mutate((s) => { const e = s.outbox.find((x) => x.id === id); if (e) { e.attempts = p.attempts; if (p.status) e.status = p.status; e.lastError = p.lastError ?? null; } }),
  outboxDelete: (id) => mutate((s) => { s.outbox = s.outbox.filter((e) => e.id !== id); }),
  metaGet: async <T,>(key: string) => read().meta[key] as T | undefined,
  metaSet: (key, value) => mutate((s) => { if (value === undefined) delete s.meta[key]; else s.meta[key] = value; }),
  clearAll: async () => { localStorage.removeItem(K); },
};
