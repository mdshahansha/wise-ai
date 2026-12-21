import { chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app';
import { loadConfig } from './config';
import { openDatabase } from './database/db';
import { loadPushSenders } from './push/senders';
import { noLlm, ollamaClient } from './ai/ollama';

const config = loadConfig();
mkdirSync(config.FLATMATE_DATA_DIR, { recursive: true, mode: 0o700 });
// Money data and backups: readable only by the user running the host.
try { chmodSync(config.FLATMATE_DATA_DIR, 0o700); } catch { /* Windows or not owner */ }
const db = openDatabase(join(config.FLATMATE_DATA_DIR, 'flatmate.sqlite'));
try { chmodSync(join(config.FLATMATE_DATA_DIR, 'flatmate.sqlite'), 0o600); } catch { /* ignore */ }

const defaultWebRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../web/dist');
const webRoot = config.FLATMATE_WEB_ROOT ?? (existsSync(join(defaultWebRoot, 'index.html')) ? defaultWebRoot : undefined);
const https = config.FLATMATE_TLS_CERT && config.FLATMATE_TLS_KEY
  ? { cert: readFileSync(config.FLATMATE_TLS_CERT), key: readFileSync(config.FLATMATE_TLS_KEY) }
  : undefined;

const llm = config.FLATMATE_AI === 'off' ? noLlm : ollamaClient(config.FLATMATE_OLLAMA_URL, config.FLATMATE_OLLAMA_MODEL);
const push = loadPushSenders(config.FLATMATE_DATA_DIR, https ? config.FLATMATE_PUSH_SUBJECT : undefined);
const app = buildApp(db, { push, dataDir: config.FLATMATE_DATA_DIR, webRoot, https, ai: { llm, tesseract: config.FLATMATE_TESSERACT } });
app
  .listen({ host: config.FLATMATE_HOST, port: config.FLATMATE_PORT })
  .then((address) => {
    console.log(`FlatMate host listening on ${address}`);
    console.log(webRoot ? `Serving the web app from ${webRoot}` : 'Web app not built: API only (run pnpm --filter web build)');
    console.log(`Device alerts: browsers ${push.web ? 'on' : 'off'}, mobile app ${push.fcm ? 'on' : 'off'}${push.web && push.fcm ? '' : ' (see docs/DEVICE_ALERTS.md)'}`);
    if (!https) console.log('HTTPS is off. Phones need HTTPS to install the app: see docs/HOST_SETUP.md');
  })
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    void app.close().then(() => { db.close(); process.exit(0); });
  });
}
