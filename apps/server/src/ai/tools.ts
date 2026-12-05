import { formatRupees } from '@flatmate/financial-engine';
import { yearMonth } from '@flatmate/shared';
import { z } from 'zod';
import { all, type DB } from '../database/db';
import type { Actor } from '../core/context';
import { balances } from '../modules/payments';
import { expensesInRange } from '../modules/expenses';
import { shiftMonth, summariseMonth, trend } from '../modules/reports';
import { analyse } from './insights';
import { formatMonthName } from './months';

/**
 * Whitelisted, read-only functions the assistant may call. They run with the caller's flat and
 * identity, return figures from the ledger, and produce the answer text themselves, so a model can
 * choose a tool but can never invent a number or run its own query.
 */
export interface ToolContext { db: DB; actor: Actor; today: string }
export interface ToolResult { answer: string; data: unknown }
interface Tool<A extends z.ZodTypeAny> { description: string; args: A; run: (ctx: ToolContext, args: z.infer<A>) => ToolResult }

const categoriesOf = (db: DB, flatId: string) => all<{ id: string; name: string; icon: string }>(db, 'SELECT id, name, icon FROM expense_categories WHERE flat_id = ? ORDER BY name', flatId);
const membersOf = (db: DB, flatId: string) => all<{ id: string; name: string }>(db, 'SELECT id, display_name AS name FROM members WHERE flat_id = ? ORDER BY created_at, id', flatId);
const thisMonth = (today: string) => today.slice(0, 7);

function findCategory(db: DB, flatId: string, name: string | undefined) {
  if (!name) return undefined;
  const n = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  return categoriesOf(db, flatId).find((c) => { const k = c.name.toLowerCase().replace(/[^a-z0-9]/g, ''); return k === n || k.includes(n) || n.includes(k); });
}

const month = yearMonth.optional();

export const TOOLS = {
  getMyBalance: {
    description: 'The caller\'s overall balance with the flat and their share for a month. Args: month (YYYY-MM, optional).',
    args: z.object({ month }),
    run: ({ db, actor, today }, a) => {
      const m = a.month ?? thisMonth(today);
      const b = balances(db, actor.flatId, m);
      const mine = b.members.find((x) => x.memberId === actor.memberId)!;
      const r = summariseMonth(m, expensesInRange(db, actor.flatId, m, m), categoriesOf(db, actor.flatId), today).members.find((x) => x.memberId === actor.memberId);
      const overall = mine.net === 0 ? 'You are settled up overall.'
        : mine.net < 0 ? `Overall you owe the flat ${formatRupees(-mine.net)}.` : `Overall the flat owes you ${formatRupees(mine.net)}.`;
      const monthLine = r ? ` In ${formatMonthName(m)} your share is ${formatRupees(r.share)}, of which ${formatRupees(r.paid)} is covered.` : ` You have no shares in ${formatMonthName(m)}.`;
      const pending = mine.pendingVerification ? ` ${formatRupees(mine.pendingVerification)} of your payments is waiting for confirmation.` : '';
      return { answer: overall + monthLine + pending, data: { month: m, net: mine.net, share: r?.share ?? 0, covered: r?.paid ?? 0, pendingVerification: mine.pendingVerification } };
    },
  },
  getCategoryTotal: {
    description: 'Total spent on one category over a range. Args: category (name), from, to (YYYY-MM, optional; default this month).',
    args: z.object({ category: z.string().min(1), from: month, to: month }),
    run: ({ db, actor, today }, a) => {
      const cat = findCategory(db, actor.flatId, a.category);
      if (!cat) return { answer: `I could not find a category called “${a.category}”.`, data: null };
      const to = a.to ?? a.from ?? thisMonth(today);
      const from = a.from ?? to;
      const t = trend(from, to, expensesInRange(db, actor.flatId, from, to), categoriesOf(db, actor.flatId));
      const per = t.months.map((m) => ({ month: m.month, total: m.byCategory[cat.id] ?? 0 }));
      const total = per.reduce((s, m) => s + m.total, 0);
      const span = from === to ? `in ${formatMonthName(from)}` : `from ${formatMonthName(from)} to ${formatMonthName(to)}`;
      const detail = per.length > 1 ? ` (${per.map((p) => `${formatMonthName(p.month, true)} ${formatRupees(p.total)}`).join(', ')})` : '';
      return { answer: `The flat spent ${formatRupees(total)} on ${cat.name} ${span}${detail}.`, data: { category: cat.name, from, to, total, months: per } };
    },
  },
  getUnpaidMembers: {
    description: 'Who still has unpaid shares in a month, optionally for one category. Args: month (optional), category (optional).',
    args: z.object({ month, category: z.string().optional() }),
    run: ({ db, actor, today }, a) => {
      const m = a.month ?? thisMonth(today);
      const cat = findCategory(db, actor.flatId, a.category);
      if (a.category && !cat) return { answer: `I could not find a category called “${a.category}”.`, data: null };
      const names = new Map(membersOf(db, actor.flatId).map((x) => [x.id, x.name]));
      const due = new Map<string, number>();
      for (const e of expensesInRange(db, actor.flatId, m, m)) {
        if (e.status !== 'CONFIRMED' || (cat && e.categoryId !== cat.id)) continue;
        for (const s of e.shares) if (s.paid < s.amount) due.set(s.memberId, (due.get(s.memberId) ?? 0) + s.amount - s.paid);
      }
      const what = cat ? `${cat.name} in ${formatMonthName(m)}` : formatMonthName(m);
      const rows = [...due].sort((x, y) => y[1] - x[1]).map(([id, amount]) => ({ member: names.get(id) ?? 'Former member', amount }));
      if (!rows.length) return { answer: `Everyone has covered their shares for ${what}.`, data: { month: m, unpaid: [] } };
      return { answer: `Still unpaid for ${what}: ${rows.map((r) => `${r.member} ${formatRupees(r.amount)}`).join(', ')}.`, data: { month: m, category: cat?.name ?? null, unpaid: rows } };
    },
  },
  comparePeriods: {
    description: 'Compare two months: totals and the categories that changed most. Args: a, b (YYYY-MM; default last month vs this month).',
    args: z.object({ a: month, b: month }),
    run: ({ db, actor, today }, x) => {
      const b = x.b ?? thisMonth(today);
      const a = x.a ?? shiftMonth(b, -1);
      const [from, to] = a < b ? [a, b] : [b, a];
      const t = trend(from, to, expensesInRange(db, actor.flatId, from, to), categoriesOf(db, actor.flatId));
      const ma = t.months.find((m) => m.month === a)!;
      const mb = t.months.find((m) => m.month === b)!;
      const diff = mb.total - ma.total;
      const changes = t.categories.map((c) => ({ category: c.name, a: ma.byCategory[c.id] ?? 0, b: mb.byCategory[c.id] ?? 0 }))
        .map((r) => ({ ...r, change: r.b - r.a })).filter((r) => r.change !== 0).sort((p, q) => Math.abs(q.change) - Math.abs(p.change));
      const head = diff === 0 ? `${formatMonthName(b)} and ${formatMonthName(a)} both total ${formatRupees(mb.total)}.`
        : `${formatMonthName(b)} is ${formatRupees(mb.total)}, ${diff > 0 ? 'up' : 'down'} ${formatRupees(Math.abs(diff))} from ${formatMonthName(a)} (${formatRupees(ma.total)}).`;
      const top = changes.slice(0, 3).map((r) => `${r.category} ${r.change > 0 ? '+' : '−'}${formatRupees(Math.abs(r.change))}`);
      return { answer: head + (top.length ? ` Biggest changes: ${top.join(', ')}.` : ''), data: { a: { month: a, total: ma.total }, b: { month: b, total: mb.total }, changes } };
    },
  },
  getOutstandingByMember: {
    description: 'What each member still owes for a month. Args: month (optional).',
    args: z.object({ month }),
    run: ({ db, actor, today }, a) => {
      const m = a.month ?? thisMonth(today);
      const names = new Map(membersOf(db, actor.flatId).map((x) => [x.id, x.name]));
      const r = summariseMonth(m, expensesInRange(db, actor.flatId, m, m), categoriesOf(db, actor.flatId), today);
      const rows = r.members.map((x) => ({ member: names.get(x.memberId) ?? 'Former member', share: x.share, due: x.share - x.paid })).sort((p, q) => q.due - p.due);
      if (!rows.length) return { answer: `Nothing confirmed for ${formatMonthName(m)} yet.`, data: { month: m, members: [] } };
      return { answer: `${formatMonthName(m)}: ${formatRupees(r.outstanding)} of ${formatRupees(r.total)} still due. ${rows.map((x) => `${x.member} ${formatRupees(x.due)}`).join(', ')}.`, data: { month: m, outstanding: r.outstanding, members: rows } };
    },
  },
  getForecast: {
    description: 'Expected spending for next month from recent history, with a range. Args: category (optional).',
    args: z.object({ category: z.string().optional() }),
    run: ({ db, actor, today }, a) => {
      const now = thisMonth(today);
      const from = shiftMonth(now, -6);
      const t = trend(from, now, expensesInRange(db, actor.flatId, from, now), categoriesOf(db, actor.flatId));
      const f = analyse(now, t, true).forecast;
      if (f.categories.length === 0) return { answer: `Not enough history to forecast yet. ${f.limitations[0]}`, data: f };
      const cat = a.category ? findCategory(db, actor.flatId, a.category) : undefined;
      const row = cat ? f.categories.find((c) => c.categoryId === cat.id) : undefined;
      if (a.category && !row) return { answer: `${cat?.name ?? a.category} does not recur often enough to forecast.`, data: f };
      const r = row ?? f.total;
      const name = row ? row.name : 'Recurring spending';
      return { answer: `${name} for ${formatMonthName(f.month)} is likely about ${formatRupees(r.expected)} (range ${formatRupees(r.low)}–${formatRupees(r.high)}), based on ${formatMonthName(f.window.from)}–${formatMonthName(f.window.to)}.`, data: f };
    },
  },
} satisfies Record<string, Tool<z.ZodTypeAny>>;

export type ToolName = keyof typeof TOOLS;
export const TOOL_NAMES = Object.keys(TOOLS) as ToolName[];

export function runTool(name: ToolName, rawArgs: unknown, ctx: ToolContext): ToolResult & { args: Record<string, unknown> } {
  const tool = TOOLS[name] as Tool<z.ZodTypeAny>;
  const args = tool.args.parse(rawArgs ?? {}) as Record<string, unknown>;
  return { ...tool.run(ctx, args), args };
}
