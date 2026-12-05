import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { askRequest, scanBillRequest, yearMonth, type AiStatusDto, type BillDraftDto, type InsightsDto } from '@flatmate/shared';
import { all, get, run, type DB } from '../database/db';
import { AppError } from '../errors';
import { requireActor } from '../core/context';
import { nowIso } from '../utils';
import { ask } from '../ai/assistant';
import { analyse } from '../ai/insights';
import type { LlmClient } from '../ai/ollama';
import { extractBill, ocr, ocrAvailable, sha256 } from '../ai/scan';
import { expensesInRange } from './expenses';
import { shiftMonth, trend } from './reports';

export interface AiOptions { llm: LlmClient; tesseract: string }

const SCANS_PER_MINUTE = 6;
const scanLog = new Map<string, number[]>();
function limitScans(memberId: string): void {
  const now = Date.now();
  const recent = (scanLog.get(memberId) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= SCANS_PER_MINUTE) throw new AppError('RATE_LIMITED', 'Too many scans. Try again in a minute.', 429);
  recent.push(now);
  scanLog.set(memberId, recent);
}

/** PNG, JPEG or WebP by magic bytes; the declared type is not trusted. */
function isImage(b: Buffer): boolean {
  return (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)
    || (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)
    || (b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP');
}

export function registerAiRoutes(app: FastifyInstance, db: DB, ai: AiOptions): void {
  const today = () => new Date().toISOString().slice(0, 10);
  const categories = (flatId: string) => all<{ id: string; name: string; icon: string }>(db, 'SELECT id, name, icon FROM expense_categories WHERE flat_id = ? ORDER BY name', flatId);

  app.get('/api/v1/ai/status', async (req): Promise<AiStatusDto> => {
    requireActor(req);
    const [llm, ocrOk] = await Promise.all([ai.llm.available(), ocrAvailable(ai.tesseract)]);
    return { llm, model: llm ? ai.llm.model : null, ocr: ocrOk };
  });

  app.get('/api/v1/ai/insights', async (req): Promise<InsightsDto> => {
    const actor = requireActor(req);
    const q = z.object({ month: yearMonth.optional() }).parse(req.query);
    const current = today().slice(0, 7);
    const month = q.month ?? current;
    const from = shiftMonth(month, -6);
    return analyse(month, trend(from, month, expensesInRange(db, actor.flatId, from, month), categories(actor.flatId)), month >= current);
  });

  app.post('/api/v1/ai/ask', async (req) => {
    const actor = requireActor(req);
    const { question } = askRequest.parse(req.body);
    return ask(question, { db, actor, today: today() }, ai.llm);
  });

  app.post('/api/v1/ai/scan-bill', { bodyLimit: 8_000_000 }, async (req): Promise<BillDraftDto> => {
    const actor = requireActor(req);
    limitScans(actor.memberId);
    const body = scanBillRequest.parse(req.body);
    const image = Buffer.from(body.image, 'base64');
    if (image.length > 5_000_000) throw new AppError('VALIDATION', 'Image is larger than 5 MB', 400);
    if (!isImage(image)) throw new AppError('VALIDATION', 'Upload a PNG, JPEG or WebP photo of the bill', 400);
    if (!(await ocrAvailable(ai.tesseract))) throw new AppError('VALIDATION', 'Bill scanning needs Tesseract on the host. See docs/HOST_SETUP.md.', 400);

    const hash = sha256(image);
    const seen = get<{ scanned_at: string }>(db, 'SELECT scanned_at FROM ai_scans WHERE flat_id = ? AND sha256 = ?', actor.flatId, hash);
    let text: string;
    try { text = await ocr(ai.tesseract, image); } catch { throw new AppError('VALIDATION', 'Could not read the image. Try a sharper, well-lit photo.', 400); }
    const cats = categories(actor.flatId);
    const draft = await extractBill(text, cats, ai.llm);
    if (!seen) run(db, 'INSERT INTO ai_scans (sha256, flat_id, member_id, scanned_at) VALUES (?,?,?,?)', hash, actor.flatId, actor.memberId, nowIso());

    // Possible duplicate: same picture scanned before, or an expense with the same category and amount in that month.
    let duplicateOf: BillDraftDto['duplicateOf'] = null;
    const ym = (draft.expenseDate ?? draft.billingTo ?? today()).slice(0, 7);
    if (draft.total !== null && draft.categoryId) {
      const same = expensesInRange(db, actor.flatId, shiftMonth(ym, -1), shiftMonth(ym, 1))
        .find((e) => e.categoryId === draft.categoryId && e.total === draft.total);
      if (same) duplicateOf = { expenseId: same.id, title: same.title, reason: `“${same.title}” has the same category and amount (${same.periodYm}).` };
    }
    if (!duplicateOf && seen) duplicateOf = { expenseId: '', title: '', reason: `This exact image was scanned on ${seen.scanned_at.slice(0, 10)}.` };
    return { ...draft, duplicateOf, rawText: text.slice(0, 4000) };
  });
}
