import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { formatRupees } from '@flatmate/financial-engine';
import {
  yearMonth, type CategoryTotalDto, type ExpenseDto, type ExpenseSource, type MonthlyReportDto, type TrendReportDto,
} from '@flatmate/shared';
import { all, type DB } from '../database/db';
import { requireActor } from '../core/context';
import { expensesInRange } from './expenses';

interface Category { id: string; name: string; icon: string }

const emptySources = (): Record<ExpenseSource, number> => ({ RENT: 0, SHARED: 0, RENTOMOJO: 0, EXTRA: 0 });

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

/**
 * One month's numbers from its expenses. Only CONFIRMED expenses count (drafts such as an
 * unconfirmed Rentomojo bill are not money owed yet). All values are integer paise.
 */
export function summariseMonth(month: string, expenses: readonly ExpenseDto[], categories: readonly Category[], today: string): MonthlyReportDto {
  const confirmed = expenses.filter((e) => e.status === 'CONFIRMED' && e.periodYm === month);
  const bySource = emptySources();
  const cats = new Map<string, number>();
  const members = new Map<string, { share: number; paid: number; rent: number }>();
  let total = 0, collected = 0, overdueShares = 0;
  for (const e of confirmed) {
    total += e.total;
    bySource[e.source] += e.total;
    cats.set(e.categoryId, (cats.get(e.categoryId) ?? 0) + e.total);
    for (const s of e.shares) {
      const paid = Math.min(s.paid, s.amount);
      collected += paid;
      const m = members.get(s.memberId) ?? { share: 0, paid: 0, rent: 0 };
      m.share += s.amount; m.paid += paid;
      if (e.source === 'RENT') m.rent += s.amount;
      members.set(s.memberId, m);
      if (paid < s.amount && e.dueDate !== null && today > e.dueDate) overdueShares++;
    }
  }
  const byId = new Map(categories.map((c) => [c.id, c]));
  const byCategory: CategoryTotalDto[] = [...cats]
    .map(([categoryId, t]) => ({ categoryId, name: byId.get(categoryId)?.name ?? 'Other', icon: byId.get(categoryId)?.icon ?? 'receipt', total: t }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return {
    month, expenseCount: confirmed.length, total, collected, outstanding: total - collected, overdueShares, bySource, byCategory,
    members: [...members].map(([memberId, v]) => ({ memberId, ...v })),
  };
}

/** Month-by-month totals, for trends such as electricity, Wi-Fi or Rentomojo over time. */
export function trend(from: string, to: string, expenses: readonly ExpenseDto[], categories: readonly Category[]): TrendReportDto {
  const months: TrendReportDto['months'] = [];
  for (let m = from; m <= to; m = shiftMonth(m, 1)) months.push({ month: m, total: 0, bySource: emptySources(), byCategory: {} });
  const idx = new Map(months.map((m, i) => [m.month, i]));
  const used = new Set<string>();
  for (const e of expenses) {
    if (e.status !== 'CONFIRMED') continue;
    const i = idx.get(e.periodYm);
    if (i === undefined) continue;
    const row = months[i]!;
    row.total += e.total;
    row.bySource[e.source] += e.total;
    row.byCategory[e.categoryId] = (row.byCategory[e.categoryId] ?? 0) + e.total;
    used.add(e.categoryId);
  }
  return { months, categories: categories.filter((c) => used.has(c.id)) };
}

/** Cell text safe for spreadsheets: quoted, and formula-looking text neutralised. */
export function csvCell(v: string | number): string {
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) || s !== String(v) ? `"${s.replace(/"/g, '""')}"` : s;
}

const rupees = (p: number) => (p / 100).toFixed(2);

export function expensesCsv(expenses: readonly ExpenseDto[], categories: readonly Category[], members: readonly { id: string; name: string }[]): string {
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  const head = ['Date', 'Month', 'Title', 'Category', 'Type', 'Status', 'Total (INR)', 'Paid by',
    ...members.flatMap((m) => [`${m.name} share`, `${m.name} paid`])];
  const nameOf = new Map(members.map((m) => [m.id, m.name]));
  const rows = expenses.map((e) => {
    const share = new Map(e.shares.map((s) => [s.memberId, s]));
    return [
      e.expenseDate, e.periodYm, e.title, cat.get(e.categoryId) ?? 'Other', e.source, e.status, rupees(e.total),
      e.payers.map((p) => `${nameOf.get(p.memberId) ?? 'Former member'} ${formatRupees(p.amount)}`).join('; ') || 'Not paid yet',
      ...members.flatMap((m) => { const s = share.get(m.id); return s ? [rupees(s.amount), rupees(Math.min(s.paid, s.amount))] : ['', '']; }),
    ];
  });
  // BOM so Excel opens UTF-8 (₹, names) correctly.
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const MAX_MONTHS = 36;

export function registerReportRoutes(app: FastifyInstance, db: DB): void {
  const categories = (flatId: string) => all<Category>(db, 'SELECT id, name, icon FROM expense_categories WHERE flat_id = ? ORDER BY name', flatId);
  const today = () => new Date().toISOString().slice(0, 10);
  const range = z.object({ from: yearMonth, to: yearMonth }).refine((v) => v.from <= v.to, { message: '"from" must not be after "to"' })
    .refine((v) => shiftMonth(v.from, MAX_MONTHS - 1) >= v.to, { message: `At most ${MAX_MONTHS} months at a time` });

  app.get('/api/v1/reports/monthly', async (req): Promise<MonthlyReportDto> => {
    const actor = requireActor(req);
    const { month } = z.object({ month: yearMonth }).parse(req.query);
    return summariseMonth(month, expensesInRange(db, actor.flatId, month, month), categories(actor.flatId), today());
  });

  app.get('/api/v1/reports/trend', async (req): Promise<TrendReportDto> => {
    const actor = requireActor(req);
    const { from, to } = range.parse(req.query);
    return trend(from, to, expensesInRange(db, actor.flatId, from, to), categories(actor.flatId));
  });

  app.get('/api/v1/reports/export.csv', async (req, reply) => {
    const actor = requireActor(req);
    const { from, to } = range.parse(req.query);
    const members = all<{ id: string; name: string }>(db, 'SELECT id, display_name AS name FROM members WHERE flat_id = ? ORDER BY created_at, id', actor.flatId);
    const csv = expensesCsv(expensesInRange(db, actor.flatId, from, to), categories(actor.flatId), members);
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="flatmate-expenses-${from}${from === to ? '' : `-to-${to}`}.csv"`)
      .send(csv);
  });
}
