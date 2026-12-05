import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import type { BillDraftDto } from '@flatmate/shared';
import { z } from 'zod';
import type { LlmClient } from './ollama';

const OCR_TIMEOUT_MS = 45_000;

/** Runs the Tesseract CLI on an image from stdin. Nothing is written to disk. */
export function ocr(binary: string, image: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(binary, ['stdin', 'stdout', '-l', 'eng', '--psm', '4'], { stdio: ['pipe', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('OCR timed out')); }, OCR_TIMEOUT_MS);
    p.stdout.on('data', (d: Buffer) => out.push(d));
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => { clearTimeout(timer); code === 0 ? resolve(Buffer.concat(out).toString('utf8')) : reject(new Error(`OCR failed (${code})`)); });
    p.stdin.end(image);
  });
}

export function ocrAvailable(binary: string): Promise<boolean> {
  return new Promise((resolve) => {
    const p = spawn(binary, ['--version'], { stdio: 'ignore' });
    p.on('error', () => resolve(false));
    p.on('close', (code) => resolve(code === 0));
  });
}

export const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Dates like 05/12/2026, 05-12-26, 2026-12-05, 5 Dec 2026, Dec 5, 2026 → YYYY-MM-DD (Indian day-first order). */
export function parseDate(s: string): string | null {
  const t = s.trim().toLowerCase();
  let m = /^(20\d\d)[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t);
  let y: number, mo: number, d: number;
  if (m) { y = +m[1]!; mo = +m[2]!; d = +m[3]!; }
  else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(t))) { d = +m[1]!; mo = +m[2]!; y = +m[3]! < 100 ? 2000 + +m[3]! : +m[3]!; }
  else if ((m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3})[a-z]*[\s,.-]+(\d{2,4})$/.exec(t))) { d = +m[1]!; mo = MONTHS.indexOf(m[2]!) + 1; y = +m[3]! < 100 ? 2000 + +m[3]! : +m[3]!; }
  else if ((m = /^([a-z]{3})[a-z]*[\s-]+(\d{1,2})(?:st|nd|rd|th)?,?[\s-]+(\d{4})$/.exec(t))) { mo = MONTHS.indexOf(m[1]!) + 1; d = +m[2]!; y = +m[3]!; }
  else return null;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? iso : null; // rejects 31 Feb
}

const DATE = String.raw`(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|20\d\d[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}(?:st|nd|rd|th)?[\s-]+[A-Za-z]{3,9}[\s,.-]+\d{2,4}|[A-Za-z]{3,9}[\s-]+\d{1,2},?[\s-]+\d{4})`;
const AMOUNT = String.raw`(?:rs\.?|inr|₹|\?)?\s*([0-9][0-9,]*(?:\.\d{1,2})?)`;

function toPaise(s: string): number | null {
  const v = Number(s.replace(/,/g, ''));
  return Number.isFinite(v) && v > 0 && v < 10_000_000 ? Math.round(v * 100) : null;
}

const PROVIDERS: { re: RegExp; provider: string; category: string }[] = [
  { re: /bescom|tata power|adani electricity|msedcl|mahavitaran|bses|tneb|tangedco|cesc|electricity|kwh|units consumed|power/i, provider: 'Electricity board', category: 'Electricity' },
  { re: /airtel|jio|act fibernet|hathway|excitel|bsnl|broadband|fibre|fiber|wi-?fi|internet/i, provider: 'Internet provider', category: 'Wi-Fi' },
  { re: /rentomojo/i, provider: 'Rentomojo', category: 'Rentomojo' },
  { re: /bigbasket|blinkit|zepto|dmart|grocer|instamart/i, provider: 'Grocery', category: 'Groceries' },
];

/** Heuristic extraction that works without a model. */
export function parseBillText(text: string, categories: { id: string; name: string }[]): Omit<BillDraftDto, 'duplicateOf' | 'rawText' | 'via'> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const find = (label: RegExp, value: string) => {
    for (const l of lines) {
      const m = new RegExp(`${label.source}[^0-9A-Za-z₹]*${value}`, 'i').exec(l);
      if (m) return m[1]!;
    }
    return undefined;
  };
  const totalText = find(/(?:total\s+amount\s+payable|amount\s+payable|net\s+payable|total\s+payable|amount\s+due|total\s+due|bill\s+amount|grand\s+total|total)/, AMOUNT);
  let total = totalText ? toPaise(totalText) : null;
  if (total === null) {
    // Fallback: the largest money-looking number on the bill.
    const nums = [...text.matchAll(/(?:₹|rs\.?|inr)\s*([0-9][0-9,]*\.\d{2})/gi)].map((m) => toPaise(m[1]!)).filter((v): v is number => v !== null);
    total = nums.length ? Math.max(...nums) : null;
  }
  const due = find(/(?:due\s+date|pay\s+by|payment\s+due|last\s+date)/, DATE);
  const billDate = find(/(?:bill\s+date|invoice\s+date|date\s+of\s+issue|issue\s+date|bill\s+generated)/, DATE);
  const period = new RegExp(`(?:billing\\s+period|bill\\s+period|period|from)[^0-9A-Za-z]*${DATE}\\s*(?:to|-|–)\\s*${DATE}`, 'i').exec(text);
  const p = PROVIDERS.find((x) => x.re.test(text));
  const category = p ? categories.find((c) => c.name === p.category) : undefined;
  const expenseDate = billDate ? parseDate(billDate) : null;
  const found = [total !== null, Boolean(due || billDate), Boolean(category)].filter(Boolean).length;
  return {
    title: p ? `${p.category}${expenseDate ? ` ${new Date(`${expenseDate}T00:00:00Z`).toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' })}` : ''}` : null,
    categoryId: category?.id ?? null,
    total, expenseDate, dueDate: due ? parseDate(due) : null,
    billingFrom: period ? parseDate(period[1]!) : null, billingTo: period ? parseDate(period[2]!) : null,
    provider: p?.provider ?? null,
    confidence: found === 3 ? 'high' : found === 2 ? 'medium' : 'low',
  };
}

const llmBill = z.object({
  provider: z.string().nullish(), category: z.string().nullish(), totalRupees: z.number().positive().max(100000).nullish(),
  billDate: z.string().nullish(), dueDate: z.string().nullish(), periodFrom: z.string().nullish(), periodTo: z.string().nullish(),
});

/** Model-assisted extraction; every field is re-validated, and rule results fill any gaps. */
export async function extractBill(text: string, categories: { id: string; name: string }[], llm: LlmClient): Promise<Omit<BillDraftDto, 'duplicateOf' | 'rawText'>> {
  const rules = parseBillText(text, categories);
  if (!(await llm.available())) return { ...rules, via: 'rules' };
  const system = `Extract fields from an Indian utility or service bill (OCR text, may be noisy). Categories: ${categories.map((c) => c.name).join(', ')}.
Reply JSON only: {"provider","category","totalRupees","billDate","dueDate","periodFrom","periodTo"}. Dates as YYYY-MM-DD. Use null when unsure. totalRupees is the amount payable.`;
  const out = llmBill.safeParse(await llm.json(system, text.slice(0, 6000)));
  if (!out.success) return { ...rules, via: 'rules' };
  const d = out.data;
  const date = (s: string | null | undefined) => (s ? parseDate(s) : null);
  const cat = d.category ? categories.find((c) => c.name.toLowerCase() === d.category!.toLowerCase()) : undefined;
  const total = d.totalRupees ? Math.round(d.totalRupees * 100) : null;
  return {
    ...rules,
    provider: d.provider ?? rules.provider,
    categoryId: cat?.id ?? rules.categoryId,
    // When rules and model disagree on the amount, keep the rule value and lower confidence: the user must check.
    total: rules.total ?? total,
    expenseDate: date(d.billDate) ?? rules.expenseDate,
    dueDate: date(d.dueDate) ?? rules.dueDate,
    billingFrom: date(d.periodFrom) ?? rules.billingFrom,
    billingTo: date(d.periodTo) ?? rules.billingTo,
    confidence: rules.total !== null && total !== null && rules.total !== total ? 'low' : rules.confidence,
    via: 'llm',
  };
}
