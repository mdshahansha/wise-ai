import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { seed } from '../helpers/seed';
import { shared } from './wdio.shared.conf';

/**
 * Runs the same specs against the react-native-web preview in Chrome, so the flows can be checked
 * without an emulator or simulator. Starts its own FlatMate host on a throwaway database and its
 * own preview server, seeds test data, and removes both afterwards. Not a substitute for the
 * Android/iOS runs: native modules (Keychain, SQLite, notifications) use browser stand-ins here.
 */
const HOST_PORT = 8797;
const PREVIEW_PORT = 8082;
const mobileDir = path.resolve(__dirname, '../..');
const serverDir = path.resolve(mobileDir, '../server');
let host: ChildProcess | undefined;
let preview: ChildProcess | undefined;
let dataDir = '';

async function waitFor(url: string, ms = 60_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.status < 500) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

process.env.E2E_TARGET = 'web';
process.env.E2E_HOST_URL = `http://127.0.0.1:${PREVIEW_PORT}`;

export const config = {
  ...shared,
  port: undefined,
  baseUrl: `http://127.0.0.1:${PREVIEW_PORT}`,
  capabilities: [{
    browserName: 'chrome',
    'goog:chromeOptions': { args: [...(process.env.E2E_HEADED ? [] : ['--headless=new']), '--window-size=430,900'] },
  }],
  async onPrepare() {
    dataDir = mkdtempSync(path.join(tmpdir(), 'flatmate-e2e-'));
    host = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
      cwd: serverDir, stdio: 'ignore',
      env: { ...process.env, FLATMATE_HOST: '127.0.0.1', FLATMATE_PORT: String(HOST_PORT), FLATMATE_DATA_DIR: dataDir, FLATMATE_AI: 'off', FLATMATE_TLS_CERT: '', FLATMATE_TLS_KEY: '' },
    });
    await waitFor(`http://127.0.0.1:${HOST_PORT}/api/v1/health`);
    await seed(`http://127.0.0.1:${HOST_PORT}/api/v1`);
    preview = spawn('npx', ['vite', '--config', 'web/vite.config.ts', '--port', String(PREVIEW_PORT), '--strictPort', '--bypass-lock'], {
      cwd: mobileDir, stdio: 'ignore', env: { ...process.env, FLATMATE_PREVIEW_HOST: `http://127.0.0.1:${HOST_PORT}` },
    });
    await waitFor(`http://127.0.0.1:${PREVIEW_PORT}/`);
  },
  async onComplete() {
    preview?.kill(); host?.kill();
    if (dataDir) rmSync(dataDir, { recursive: true, force: true });
  },
};
