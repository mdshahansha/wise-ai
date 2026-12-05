import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildApp } from './app';
import { loadConfig } from './config';
import { openDatabase } from './database/db';

const config = loadConfig();
mkdirSync(config.FLATMATE_DATA_DIR, { recursive: true });
const db = openDatabase(join(config.FLATMATE_DATA_DIR, 'flatmate.sqlite'));
const app = buildApp(db);
app
  .listen({ host: config.FLATMATE_HOST, port: config.FLATMATE_PORT })
  .then((address) => console.log(`FlatMate host listening on ${address}`))
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    void app.close().then(() => { db.close(); process.exit(0); });
  });
}
