import Dexie, { type Table } from 'dexie';
import type { CachedResponse, MetaEntry, OutboxEntry } from './localDb';

export class FlatMateDb extends Dexie {
  cache!: Table<CachedResponse, string>;
  outbox!: Table<OutboxEntry, number>;
  meta!: Table<MetaEntry, string>;
  constructor() {
    super('flatmate');
    this.version(1).stores({ cache: 'path, savedAt', outbox: '++id, status, createdAt', meta: 'key' });
  }
}

export const createDb = () => new FlatMateDb();