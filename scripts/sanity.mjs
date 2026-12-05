#!/usr/bin/env node
// FlatMate final sanity run: `pnpm sanity` (add `-- --lighthouse` to include Lighthouse).
// 1. typecheck  2. all automated tests  3. production build + JS budget
// 4. start a real host on a throwaway database with AI switched off, and drive every module over HTTP
// 5. ledger integrity check on that database  6. optional Lighthouse  7. write docs/testing/SANITY_REPORT.md
// Never touches the real data folder.
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8795;
const BASE = `http://127.0.0.1:${PORT}`;
const JS_BUDGET_KB = 150;
const withLighthouse = process.argv.includes('--lighthouse');
const results = [];
const started = Date.now();

const step = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const sh = (cmd, args, opts = {}) => spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', shell: false, ...opts });

// 1. Typecheck
{
  const r = sh('pnpm', ['-r', 'typecheck']);
  step('Typecheck (strict TS, all packages)', r.status === 0, r.status === 0 ? '0 errors' : (r.stdout + r.stderr).split('\n').filter((l) => l.includes('error TS')).slice(0, 3).join(' | '));
}

// 2. Tests
{
  const r = sh('pnpm', ['-r', 'test']);
  const out = r.stdout + r.stderr;
  const counts = [...out.matchAll(/(\S+) test:\s+Tests\s+(\d+) passed(?: \| (\d+) failed)?|(\S+) test:\s+Tests\s+(\d+) failed/g)];
  const lines = out.split('\n').filter((l) => /test:\s+Tests\s/.test(l)).map((l) => l.replace(/\s+/g, ' ').trim());
  step('Automated tests (engine, server, web)', r.status === 0, lines.join('; '));
  void counts;
}

// 3. Build + JS budget
let webRoot;
{
  const r = sh('pnpm', ['--filter', '@flatmate/web', 'build']);
  webRoot = join(ROOT, 'apps/web/dist');
  const ok = r.status === 0 && existsSync(join(webRoot, 'index.html'));
  step('Production build', ok, ok ? '' : (r.stdout + r.stderr).slice(-300));
  if (ok) {
    const html = readFileSync(join(webRoot, 'index.html'), 'utf8');
    const initial = [...html.matchAll(/<script[^>]*src="([^"]+\.js)"|<link[^>]*rel="modulepreload"[^>]*href="([^"]+)"/g)].map((m) => m[1] ?? m[2]);
    const gz = initial.reduce((a, f) => a + gzipSync(readFileSync(join(webRoot, f.replace(/^\//, '')))).length, 0);
    const kb = gz / 1024;
    step(`Initial JS ≤ ${JS_BUDGET_KB} KB gzip`, kb <= JS_BUDGET_KB, `${kb.toFixed(1)} KB across ${initial.length} file(s)`);
    const chunks = readdirSync(join(webRoot, 'assets')).filter((f) => f.endsWith('.js'))
      .map((f) => ({ f, kb: gzipSync(readFileSync(join(webRoot, 'assets', f))).length / 1024 })).sort((a, b) => b.kb - a.kb);
    step('Route chunks lazy-loaded', chunks.length > 5, chunks.slice(0, 6).map((c) => `${c.f.replace(/-[\w]+\.js$/, '')} ${c.kb.toFixed(1)} KB`).join(', '));
  }
}

// 4. Real host on a throwaway database, AI off (acceptance 8: everything else must work without AI)
const dataDir = mkdtempSync(join(tmpdir(), 'flatmate-sanity-'));
const host = spawn('node', ['--import', 'tsx', 'src/main.ts'], {
  cwd: join(ROOT, 'apps/server'),
  env: { ...process.env, FLATMATE_HOST: '127.0.0.1', FLATMATE_PORT: String(PORT), FLATMATE_DATA_DIR: dataDir, FLATMATE_WEB_ROOT: webRoot, FLATMATE_AI: 'off', FLATMATE_TLS_CERT: '', FLATMATE_TLS_KEY: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let hostLog = '';
host.stdout.on('data', (d) => { hostLog += d; });
host.stderr.on('data', (d) => { hostLog += d; });

async function waitForHost() {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${BASE}/api/v1/health`)).ok) return true; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

class Session {
  constructor(name) { this.name = name; this.cookie = ''; }
  async req(method, path, body) {
    const res = await fetch(`${BASE}/api/v1${path}`, {
      method, headers: { cookie: this.cookie, 'X-FlatMate': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, json, headers: res.headers, text };
  }
  get(p) { return this.req('GET', p); }
  post(p, b = {}) { return this.req('POST', p, b); }
}

const expect = (cond, what) => { if (!cond) throw new Error(what); };
async function check(name, fn) {
  try { const detail = await fn(); step(name, true, detail ?? ''); } catch (e) { step(name, false, e instanceof Error ? e.message : String(e)); }
}

const PW = `sanity-${randomUUID().slice(0, 12)}`;
const admin = new Session('Aarav');
const people = { riya: new Session('Riya'), kabir: new Session('Kabir'), neha: new Session('Neha') };
const ids = {};
const ym = new Date().toISOString().slice(0, 7);
const prevYm = (() => { const [y, m] = ym.split('-').map(Number); const i = y * 12 + m - 2; return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`; })();
const day = (d) => `${prevYm}-${String(d).padStart(2, '0')}`;

try {
  step('Host starts (AI off, HTTPS off, throwaway data)', await waitForHost(), BASE);

  await check('Web app served with security headers', async () => {
    const res = await fetch(`${BASE}/payments`);
    const html = await res.text();
    expect(res.status === 200 && html.includes('<div id="root">'), 'SPA route did not return the app shell');
    const csp = res.headers.get('content-security-policy') ?? '';
    expect(csp.includes("script-src 'self' 'sha256-"), 'CSP missing inline-script hash');
    expect(res.headers.get('x-frame-options') === 'DENY', 'X-Frame-Options missing');
    expect((await fetch(`${BASE}/sw.js`)).ok && (await fetch(`${BASE}/manifest.webmanifest`)).ok, 'service worker or manifest missing');
    return 'shell, CSP with script hash, frame denial, SW + manifest';
  });

  await check('First-run setup and four members sign in', async () => {
    expect((await admin.post('/setup', { flatName: 'Sanity Flat', displayName: 'Aarav', username: 'aarav', password: PW })).status === 201, 'setup failed');
    for (const [u, s] of Object.entries(people)) {
      expect((await admin.post('/members', { displayName: s.name, username: u, password: PW })).status === 201, `add ${u}`);
      const r = await s.post('/auth/login', { username: u, password: PW, deviceName: 'Sanity' });
      expect(r.status === 200, `login ${u}`);
      ids[u] = r.json.member.id;
    }
    ids.aarav = (await admin.get('/auth/me')).json.member.id;
    const bad = await people.riya.post('/auth/login', { username: 'riya', password: 'wrong-password-123' });
    expect(bad.status === 401, 'wrong password accepted');
    return '1 admin + 3 members; wrong password rejected';
  });

  await check('Rooms, assignments and rent generation (idempotent)', async () => {
    const room = async (name, rent, members) => {
      const r = await admin.post('/rooms', { name, monthlyRent: rent, effectiveFrom: '2026-01-01' });
      for (const m of members) expect((await admin.post(`/rooms/${r.json.id}/assignments`, { memberId: ids[m], startDate: '2026-01-01' })).status === 201, `assign ${m}`);
    };
    await room('Master', 600000, ['aarav']);
    await room('Shared', 800000, ['riya', 'kabir']);
    await room('Study', 400000, ['neha']);
    const a = await admin.post(`/periods/${prevYm}/generate-rent`);
    const b = await admin.post(`/periods/${prevYm}/generate-rent`);
    expect(a.status === 200 && a.json.expense.total === 1800000, `rent total ${a.json?.expense?.total}`);
    expect(b.json.created === false && b.json.expense.id === a.json.expense.id, 'second generation was not a no-op');
    return `₹18,000 for ${prevYm}; regenerate = no-op`;
  });

  await check('Shared bill, extra expense with selected members and multiple payers', async () => {
    const cats = (await admin.get('/categories')).json;
    ids.cat = Object.fromEntries(cats.map((c) => [c.name, c.id]));
    const all = ['aarav', 'riya', 'kabir', 'neha'].map((m) => ids[m]);
    const elec = await admin.post('/expenses', { idempotencyKey: randomUUID(), source: 'SHARED', categoryId: ids.cat.Electricity, title: 'Electricity', total: 240001, expenseDate: day(3), dueDate: day(12), split: { method: 'EQUAL', participants: all }, payers: [{ memberId: ids.aarav, amount: 240001 }] });
    expect(elec.status === 201, `bill ${elec.status}`);
    expect(elec.json.shares.reduce((a, s) => a + s.amount, 0) === 240001, 'shares do not add up');
    const party = await people.riya.post('/expenses', { source: 'EXTRA', categoryId: ids.cat['Party & Celebration'], title: 'Birthday', total: 200000, expenseDate: day(4), split: { method: 'EQUAL', participants: [ids.aarav, ids.kabir, ids.neha] }, payers: [{ memberId: ids.aarav, amount: 150000 }, { memberId: ids.riya, amount: 50000 }] });
    expect(party.status === 201 && !party.json.shares.some((s) => s.memberId === ids.riya), 'excluded member got a share');
    const forbidden = await people.kabir.post('/expenses', { source: 'SHARED', categoryId: ids.cat['Wi-Fi'], title: 'Wi-Fi', total: 99900, expenseDate: day(5), split: { method: 'EQUAL', participants: all }, payers: [{ memberId: ids.kabir, amount: 99900 }] });
    expect(forbidden.status === 403, 'member added a household bill');
    return '₹2,400.01 split 4 ways to the paisa; party excludes Riya; member blocked from household bills';
  });

  await check('Offline replay safety: same idempotency key creates once', async () => {
    const key = randomUUID();
    const body = { idempotencyKey: key, source: 'EXTRA', categoryId: ids.cat['Food & Dining'], title: 'Snacks', total: 40000, expenseDate: day(6), split: { method: 'EQUAL', participants: [ids.neha] }, payers: [{ memberId: ids.neha, amount: 40000 }] };
    const a = await people.neha.post('/expenses', body);
    const b = await people.neha.post('/expenses', body);
    expect(a.status === 201 && b.status === 200 && a.json.id === b.json.id, `first ${a.status}, replay ${b.status}`);
    return 'replayed create returned the original';
  });

  await check('Payments: record, verify, reverse; balances and settle-up', async () => {
    const pay = await people.kabir.post('/payments', { idempotencyKey: randomUUID(), fromMemberId: ids.kabir, toMemberId: ids.aarav, amount: 60000, paidOn: day(10), method: 'UPI' });
    expect(pay.status === 201 && pay.json.status === 'PENDING_VERIFICATION', 'payment not pending');
    expect((await admin.post(`/payments/${pay.json.id}/verify`, { decision: 'VERIFIED' })).status === 200, 'verify failed');
    const spoof = await people.neha.post('/payments', { idempotencyKey: randomUUID(), fromMemberId: ids.kabir, toMemberId: ids.aarav, amount: 1000, paidOn: day(10), method: 'UPI' });
    expect(spoof.status === 403, 'member recorded a payment for someone else');
    const wrong = await people.riya.post('/payments', { idempotencyKey: randomUUID(), fromMemberId: ids.riya, toMemberId: ids.aarav, amount: 5000, paidOn: day(11), method: 'CASH' });
    await admin.post(`/payments/${wrong.json.id}/verify`, { decision: 'VERIFIED' });
    expect((await admin.post(`/payments/${wrong.json.id}/reverse`, { idempotencyKey: randomUUID(), reason: 'Wrong amount' })).status === 201, 'reverse failed');
    const bal = (await people.kabir.get(`/balances?month=${prevYm}`)).json;
    expect(bal.members.reduce((a, m) => a + m.net, 0) === 0, 'balances do not net to zero');
    return `nets sum to 0; ${bal.settlements.length} settle-up transfer(s)`;
  });

  await check('Rentomojo: inventory, draft bill, confirm (idempotent)', async () => {
    for (const [name, rent] of [['Sofa', 50000], ['Bed', 70000], ['Fridge', 60000]]) {
      expect((await admin.post('/rentomojo/items', { name, category: 'FURNITURE', icon: 'sofa', monthlyRent: rent, startDate: '2026-01-01', memberIds: [] })).status === 201, `item ${name}`);
    }
    const draft = await admin.post(`/rentomojo/months/${prevYm}/generate`);
    expect(draft.json.expense.status === 'DRAFT' && draft.json.expense.total === 180000, 'draft total');
    const body = { version: draft.json.expense.version, payerMemberId: ids.aarav };
    const c1 = await admin.post(`/rentomojo/months/${prevYm}/confirm`, body);
    expect(c1.status === 200, `confirm ${c1.status} ${JSON.stringify(c1.json).slice(0, 120)}`);
    const c2 = await admin.post(`/rentomojo/months/${prevYm}/confirm`, body);
    expect(c2.status === 409, `second confirm ${c2.status}`);
    const regen = await admin.post(`/rentomojo/months/${prevYm}/generate`);
    expect(regen.json.expense.status === 'CONFIRMED' && regen.json.expense.total === 180000, 'regenerate changed a confirmed month');
    return '₹1,800 confirmed; second confirm refused; regenerate leaves it unchanged';
  });

  await check('Reports: monthly = ledger, trend, CSV export', async () => {
    const r = (await people.neha.get(`/reports/monthly?month=${prevYm}`)).json;
    expect(r.members.reduce((a, m) => a + m.share, 0) === r.total, 'member shares ≠ total');
    expect(r.collected + r.outstanding === r.total, 'collected + outstanding ≠ total');
    const t = (await people.neha.get(`/reports/trend?from=${prevYm}&to=${ym}`)).json;
    expect(t.months.length === 2, 'trend months');
    const csv = await people.neha.get(`/reports/export.csv?from=${prevYm}&to=${prevYm}`);
    expect(csv.status === 200 && csv.text.split('\r\n').length > 4, 'csv rows');
    return `${r.expenseCount} expenses, ₹${(r.total / 100).toFixed(2)} total, CSV ok`;
  });

  await check('AI off: assistant, insights and status still answer without a model', async () => {
    const st = (await admin.get('/ai/status')).json;
    expect(st.llm === false, 'model reported on');
    const a = (await people.kabir.post('/ai/ask', { question: `How much did we spend on electricity last month?` })).json;
    expect(a.tool === 'getCategoryTotal' && a.data.total === 240001, `assistant total ${a.data?.total}`);
    expect((await admin.get('/ai/insights')).status === 200, 'insights failed');
    return `rules mode; OCR ${st.ocr ? 'available' : 'not installed'}`;
  });

  await check('Sync feed and live event stream', async () => {
    const head = (await people.riya.get('/sync/pull')).json.nextCursor;
    await people.riya.post('/expenses', { source: 'EXTRA', categoryId: ids.cat['Food & Dining'], title: 'Chai', total: 6000, expenseDate: day(7), split: { method: 'EQUAL', participants: [ids.riya] }, payers: [{ memberId: ids.riya, amount: 6000 }] });
    const next = (await people.kabir.get(`/sync/pull?cursor=${head}`)).json;
    expect(next.changes.some((c) => c.entity === 'expense'), 'change not in feed');
    const ctrl = new AbortController();
    const es = await fetch(`${BASE}/api/v1/sync/events`, { headers: { cookie: people.kabir.cookie }, signal: ctrl.signal });
    const first = new TextDecoder().decode((await es.body.getReader().read()).value);
    ctrl.abort();
    expect(first.includes('event: changed'), 'no SSE event');
    return `${next.changes.length} change(s) after cursor ${head}; SSE ok`;
  });

  await check('Authorization spot checks', async () => {
    const anon = new Session('anon');
    expect((await anon.get('/expenses')).status === 401, 'anonymous read allowed');
    expect((await people.riya.post('/rooms', { name: 'X', monthlyRent: 1, effectiveFrom: '2026-01-01' })).status === 403, 'member created room');
    expect((await people.riya.get('/audit')).status === 403, 'member read audit');
    const noCsrf = await fetch(`${BASE}/api/v1/auth/logout`, { method: 'POST', headers: { cookie: people.riya.cookie } });
    expect(noCsrf.status === 403, 'mutation without CSRF header allowed');
    return 'anonymous 401, member→admin 403, CSRF header enforced (full matrix in automated tests)';
  });

  await check('Backup created by admin', async () => {
    const b = await admin.post('/admin/backups');
    expect(b.status === 201 && b.json.sizeBytes > 0, 'backup failed');
    return `${b.json.name}, ${(b.json.sizeBytes / 1024).toFixed(0)} KB`;
  });
} catch (e) {
  step('Smoke run aborted', false, e instanceof Error ? e.message : String(e));
}

// 5. Integrity
{
  const r = sh('node', ['--import', 'tsx', 'src/cli/check-integrity.ts', join(dataDir, 'flatmate.sqlite')], { cwd: join(ROOT, 'apps/server') });
  step('Ledger integrity check (shares = payers = total, allocations, triggers, FK, SQLite)', r.status === 0, (r.stdout + r.stderr).trim().split('\n').slice(-3).join(' '));
}

// 6. Lighthouse (optional; downloads Lighthouse via npx the first time)
if (withLighthouse) {
  const out = join(dataDir, 'lh.json');
  const r = sh('npx', ['-y', 'lighthouse@12', `${BASE}/`, '--quiet', '--chrome-flags=--headless=new', '--only-categories=performance,accessibility,best-practices', '--output=json', `--output-path=${out}`], { timeout: 180_000 });
  if (r.status === 0 && existsSync(out)) {
    const lh = JSON.parse(readFileSync(out, 'utf8'));
    const s = (k) => Math.round((lh.categories[k]?.score ?? 0) * 100);
    step('Lighthouse performance ≥ 90 (sign-in page, mobile emulation)', s('performance') >= 90, `${s('performance')}`);
    step('Lighthouse accessibility ≥ 95', s('accessibility') >= 95, `${s('accessibility')}`);
    step('Lighthouse best practices', s('best-practices') >= 90, `${s('best-practices')}`);
  } else {
    step('Lighthouse', false, (r.stderr || r.stdout || 'did not run').slice(-200));
  }
  // Lighthouse 12 dropped the PWA category; v11 still checks Chrome's install criteria (needs a working service worker).
  const pwaOut = join(dataDir, 'pwa.json');
  const p = sh('npx', ['-y', 'lighthouse@11', `${BASE}/`, '--quiet', '--chrome-flags=--headless=new', '--only-categories=pwa', '--output=json', `--output-path=${pwaOut}`], { timeout: 180_000 });
  if (p.status === 0 && existsSync(pwaOut)) {
    const a = JSON.parse(readFileSync(pwaOut, 'utf8')).audits;
    step('PWA installable (manifest + service worker, real Chrome)', a['installable-manifest']?.score === 1, a['installable-manifest']?.explanation || 'installable');
  } else {
    step('PWA installable', false, (p.stderr || p.stdout || 'did not run').slice(-200));
  }
}

host.kill('SIGTERM');
await new Promise((r) => host.once('exit', r));
rmSync(dataDir, { recursive: true, force: true });

// 7. Report
const failed = results.filter((r) => !r.ok);
const report = `# FlatMate sanity report

Run: ${new Date().toISOString()} · ${((Date.now() - started) / 1000).toFixed(0)} s · Node ${process.version} · ${process.platform}
Result: **${failed.length === 0 ? 'ALL PASSED' : `${failed.length} FAILED`}** (${results.length - failed.length}/${results.length} checks)

| | Check | Detail |
|---|---|---|
${results.map((r) => `| ${r.ok ? '✅' : '❌'} | ${r.name} | ${String(r.detail).replace(/\|/g, '\\|').replace(/\n/g, ' ')} |`).join('\n')}

Throwaway database, removed after the run. AI was switched off for the HTTP smoke run.
Regenerate with \`pnpm sanity\` (add \`-- --lighthouse\` for Lighthouse).
`;
mkdirSync(join(ROOT, 'docs/testing'), { recursive: true });
writeFileSync(join(ROOT, 'docs/testing/SANITY_REPORT.md'), report);
console.log(`\n${failed.length === 0 ? 'ALL PASSED' : `${failed.length} FAILED`} — report: docs/testing/SANITY_REPORT.md`);
if (failed.length && hostLog) console.log('\nHost log (tail):\n' + hostLog.split('\n').slice(-15).join('\n'));
process.exit(failed.length ? 1 : 0);
