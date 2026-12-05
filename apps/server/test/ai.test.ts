import { randomUUID } from 'node:crypto';
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { categoryId, setupFlat, type Client } from './harness';
import { planByRules } from '../src/ai/assistant';
import { analyse } from '../src/ai/insights';
import { monthsIn } from '../src/ai/months';
import type { LlmClient } from '../src/ai/ollama';
import { parseBillText, parseDate } from '../src/ai/scan';
import { loadConfig } from '../src/config';

const TODAY = '2026-12-05';
const CATS = ['Room Rent', 'Rentomojo', 'Electricity', 'Wi-Fi', 'Groceries', 'Food & Dining', 'Party & Celebration'];

const BILL = `BESCOM - Bangalore Electricity Supply Company
Bill Date : 02/12/2026
Billing Period: 01/11/2026 to 30/11/2026
Units consumed 312 kWh
Energy charges Rs. 2,180.00
Total Amount Payable : Rs. 2,436.50
Due Date: 15-12-2026`;

/** Fake Tesseract: prints a fixed bill text, ignoring the image. */
function fakeTesseract(text = BILL): string {
  const dir = mkdtempSync(join(tmpdir(), 'fm-ocr-'));
  const bin = join(dir, 'tesseract');
  writeFileSync(join(dir, 'out.txt'), text);
  writeFileSync(bin, `#!/bin/sh\nif [ "$1" = "--version" ]; then echo "tesseract 5"; exit 0; fi\ncat > /dev/null\ncat "${join(dir, 'out.txt')}"\n`);
  chmodSync(bin, 0o755);
  return bin;
}
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]).toString('base64');

function fakeLlm(reply: unknown, available = true): LlmClient & { calls: number } {
  const c = { model: 'fake', calls: 0, available: async () => available, json: async () => { c.calls++; return reply; } };
  return c;
}

async function seeded(llm?: LlmClient, tesseract = fakeTesseract()) {
  const c = await setupFlat({ ai: { llm: llm ?? fakeLlm(null, false), tesseract } });
  const [riya, kabir, neha] = c.members as [Client, Client, Client];
  const everyone = [c.admin, riya, kabir, neha].map((m) => m.memberId);
  const add = async (title: string, cat: string, total: number, date: string) => {
    const r = await c.admin.send('POST', '/api/v1/expenses', {
      source: 'SHARED', categoryId: await categoryId(c.admin, cat), title, total, expenseDate: date, dueDate: date,
      split: { method: 'EQUAL', participants: everyone }, payers: [{ memberId: c.admin.memberId, amount: total }],
    });
    expect(r.statusCode).toBe(201);
  };
  return { ...c, riya, kabir, neha, add };
}

describe('understanding questions without a model', () => {
  it('reads months from plain words', () => {
    expect(monthsIn('what about this month', TODAY)).toEqual(['2026-12']);
    expect(monthsIn('last month', TODAY)).toEqual(['2026-11']);
    expect(monthsIn('electricity in November', TODAY)).toEqual(['2026-11']);
    expect(monthsIn('compare oct 2026 and 2026-12', TODAY)).toEqual(['2026-10', '2026-12']);
    expect(monthsIn('may I know my balance', TODAY)).toEqual([]);
    expect(monthsIn('january', TODAY)).toEqual(['2026-01']);
  });

  it.each([
    ['What do I owe?', 'getMyBalance'],
    ['How much did we spend on electricity in November?', 'getCategoryTotal'],
    ['Who hasn’t paid the wifi bill?', 'getUnpaidMembers'],
    ['Compare this month with last month', 'comparePeriods'],
    ['Forecast next month', 'getForecast'],
    ['What is outstanding this month?', 'getOutstandingByMember'],
  ])('%s → %s', (q, tool) => {
    expect(planByRules(q, CATS, TODAY)?.tool).toBe(tool);
  });

  it('maps aliases and ranges', () => {
    expect(planByRules('internet bill in october', CATS, TODAY)).toEqual({ tool: 'getCategoryTotal', args: { category: 'Wi-Fi', from: '2026-10', to: '2026-10' } });
    expect(planByRules('how much power from september to november', CATS, TODAY)?.args).toEqual({ category: 'Electricity', from: '2026-09', to: '2026-11' });
    expect(planByRules('tell me a joke', CATS, TODAY)).toBeNull();
  });
});

describe('[S23] assistant answers from the ledger', () => {
  it('figures match the reports API', async () => {
    const { admin, riya, add } = await seeded();
    await add('Electricity Nov', 'Electricity', 240000, '2026-11-03');
    await add('Electricity Dec', 'Electricity', 260000, '2026-12-02');
    const r = (await riya.send('POST', '/api/v1/ai/ask', { question: 'How much did we spend on electricity in November?' })).json();
    expect(r.tool).toBe('getCategoryTotal');
    expect(r.data.total).toBe(240000);
    expect(r.answer).toContain('₹2,400.00');
    expect(r.via).toBe('rules');

    const me = (await riya.send('POST', '/api/v1/ai/ask', { question: 'What do I owe?' })).json();
    const bal = (await riya.get(`/api/v1/balances?month=${new Date().toISOString().slice(0, 7)}`)).json();
    expect(me.data.net).toBe(bal.members.find((m: { memberId: string }) => m.memberId === riya.memberId).net);
    expect(me.answer).toMatch(/owe the flat ₹1,250\.00/);

    const who = (await admin.send('POST', '/api/v1/ai/ask', { question: 'Who has not paid electricity in November?' })).json();
    expect(who.data.unpaid.map((u: { member: string }) => u.member)).toEqual(expect.arrayContaining(['Riya', 'Kabir', 'Neha']));
    expect(who.data.unpaid.map((u: { member: string }) => u.member)).not.toContain('Aarav');
  });

  it('uses the model only to pick a tool; the numbers still come from the tool', async () => {
    const llm = fakeLlm({ tool: 'getCategoryTotal', args: { category: 'Electricity', from: '2026-11', to: '2026-11' } });
    const { riya, add } = await seeded(llm);
    await add('Electricity Nov', 'Electricity', 240000, '2026-11-03');
    const r = (await riya.send('POST', '/api/v1/ai/ask', { question: 'Tell me about that thing from before' })).json();
    expect(llm.calls).toBe(1);
    expect(r.via).toBe('llm');
    expect(r.data.total).toBe(240000);
  });

  it('rejects a model reply naming an unknown tool or bad args', async () => {
    const { riya } = await seeded(fakeLlm({ tool: 'runSql', args: { sql: 'DELETE FROM payments' } }));
    const r = (await riya.send('POST', '/api/v1/ai/ask', { question: 'do something clever' })).json();
    expect(r.tool).toBeNull();
    expect(r.answer).toMatch(/not sure/);
    const bad = await seeded(fakeLlm({ tool: 'getMyBalance', args: { month: '; DROP TABLE' } }));
    const r2 = (await bad.riya.send('POST', '/api/v1/ai/ask', { question: 'hmm something else entirely' })).json();
    expect(r2.data).toBeNull();
  });
});

describe('insights and forecast', () => {
  const cat = { id: 'e', name: 'Electricity', icon: 'zap' };
  const months = (vals: number[], start = 2026 * 12 + 5) => vals.map((v, i) => {
    const idx = start + i;
    return { month: `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`, total: v, bySource: { RENT: 0, SHARED: v, RENTOMOJO: 0, EXTRA: 0 }, byCategory: (v ? { e: v } : {}) as Record<string, number> };
  });

  it('flags an unusual month and forecasts with a range', () => {
    const t = { months: months([200000, 210000, 190000, 205000, 195000, 200000, 420000]), categories: [cat] };
    const r = analyse('2026-12', t, false);
    expect(r.insights[0]).toMatchObject({ kind: 'SPIKE', categoryId: 'e', current: 420000, average: 200000 });
    expect(r.forecast.month).toBe('2027-01');
    expect(r.forecast.categories[0]).toMatchObject({ name: 'Electricity', expected: 200000 });
    expect(r.forecast.categories[0]!.low).toBeLessThan(200000);
    expect(r.forecast.categories[0]!.high).toBeGreaterThan(200000);
    expect(r.forecast.window).toEqual({ from: '2026-06', to: '2026-11' });
  });

  it('says so when history is short, and skips one-offs', () => {
    const r = analyse('2026-12', { months: months([0, 0, 0, 0, 150000, 0, 90000]), categories: [cat] }, true);
    expect(r.forecast.categories).toEqual([]);
    expect(r.insights.some((i) => i.kind === 'SPIKE')).toBe(false);
  });
});

describe('bill scanning', () => {
  it('parses dates in Indian formats', () => {
    expect(parseDate('02/12/2026')).toBe('2026-12-02');
    expect(parseDate('15-12-26')).toBe('2026-12-15');
    expect(parseDate('5 Dec 2026')).toBe('2026-12-05');
    expect(parseDate('Dec 5, 2026')).toBe('2026-12-05');
    expect(parseDate('31/02/2026')).toBeNull();
  });

  it('extracts amount, dates, period and category from bill text', () => {
    const d = parseBillText(BILL, [{ id: 'c1', name: 'Electricity' }, { id: 'c2', name: 'Wi-Fi' }]);
    expect(d).toMatchObject({
      total: 243650, expenseDate: '2026-12-02', dueDate: '2026-12-15', billingFrom: '2026-11-01', billingTo: '2026-11-30',
      categoryId: 'c1', confidence: 'high', title: 'Electricity Dec',
    });
  });

  it('scan endpoint returns a draft, never saves an expense, and flags duplicates', async () => {
    const { admin, add } = await seeded();
    const first = await admin.send('POST', '/api/v1/ai/scan-bill', { image: PNG, mimeType: 'image/png' });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({ total: 243650, dueDate: '2026-12-15', duplicateOf: null, via: 'rules' });
    expect((await admin.get('/api/v1/expenses?month=2026-12')).json()).toHaveLength(0);

    const again = (await admin.send('POST', '/api/v1/ai/scan-bill', { image: PNG, mimeType: 'image/png' })).json();
    expect(again.duplicateOf.reason).toMatch(/scanned on/);

    await add('Electricity Dec', 'Electricity', 243650, '2026-12-02');
    const dup = (await admin.send('POST', '/api/v1/ai/scan-bill', { image: PNG, mimeType: 'image/png' })).json();
    expect(dup.duplicateOf.title).toBe('Electricity Dec');
  });

  it('refuses non-images and reports missing Tesseract', async () => {
    const { admin } = await seeded();
    const txt = await admin.send('POST', '/api/v1/ai/scan-bill', { image: Buffer.alloc(200, 65).toString('base64'), mimeType: 'image/png' });
    expect(txt.statusCode).toBe(400);
    const none = await seeded(undefined, '/nonexistent/tesseract');
    const r = await none.admin.send('POST', '/api/v1/ai/scan-bill', { image: PNG, mimeType: 'image/png' });
    expect(r.json().error.message).toMatch(/Tesseract/);
    expect((await none.admin.get('/api/v1/ai/status')).json()).toEqual({ llm: false, model: null, ocr: false });
  });
});

describe('privacy', () => {
  it('only allows a model on this computer', () => {
    expect(() => loadConfig({ FLATMATE_OLLAMA_URL: 'https://api.example.com' })).toThrow(/this computer/);
    expect(loadConfig({}).FLATMATE_OLLAMA_URL).toBe('http://127.0.0.1:11434');
  });
  it('needs sign-in', async () => {
    const { app } = await seeded();
    expect((await app.inject({ method: 'POST', url: '/api/v1/ai/ask', headers: { 'x-flatmate': '1' }, payload: { question: 'what do I owe' } })).statusCode).toBe(401);
  });
});

void randomUUID;
