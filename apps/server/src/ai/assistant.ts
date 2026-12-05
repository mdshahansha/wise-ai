import type { AskResponse } from '@flatmate/shared';
import { z } from 'zod';
import { all } from '../database/db';
import type { LlmClient } from './ollama';
import { monthsIn } from './months';
import { runTool, TOOL_NAMES, TOOLS, type ToolContext, type ToolName } from './tools';

interface Plan { tool: ToolName; args: Record<string, unknown> }

/** Words people use for categories that differ from the category names. */
const ALIASES: Record<string, string> = {
  electric: 'Electricity', power: 'Electricity', light: 'Electricity', current: 'Electricity', eb: 'Electricity',
  wifi: 'Wi-Fi', internet: 'Wi-Fi', broadband: 'Wi-Fi',
  rent: 'Room Rent', furniture: 'Rentomojo', grocery: 'Groceries', food: 'Food & Dining', party: 'Party & Celebration',
};

function categoryIn(q: string, names: string[]): string | undefined {
  const t = q.toLowerCase().replace(/[^a-z0-9 ]/g, ' ');
  const direct = names.find((n) => t.includes(n.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').trim()) || t.replace(/ /g, '').includes(n.toLowerCase().replace(/[^a-z0-9]/g, '')));
  if (direct) return direct;
  const alias = Object.keys(ALIASES).find((k) => new RegExp(`\\b${k}`).test(t));
  return alias ? ALIASES[alias] : undefined;
}

/** Keyword planner. Works with no model; also the fallback when the model's choice is invalid. */
export function planByRules(question: string, categoryNames: string[], today: string): Plan | null {
  const q = question.toLowerCase().replace(/[\u2018\u2019]/g, "'");
  const months = monthsIn(q, today);
  const category = categoryIn(q, categoryNames);
  const month = months[0];
  if (/\b(forecast|predict|expect|next month|upcoming|estimate)\b/.test(q)) return { tool: 'getForecast', args: { category } };
  if (/\b(compare|vs\.?|versus|than|difference|change[ds]?)\b/.test(q) && !category) {
    const [a, b] = months.length >= 2 ? [months[0], months[1]] : [undefined, months[0]];
    return { tool: 'comparePeriods', args: a && b && a > b ? { a: b, b: a } : { a, b } };
  }
  if (/\b(who|which member|anyone|everyone)\b.*\b(not|n't|hasn't|haven't|yet to|unpaid|pending|owe)/.test(q) || /\bunpaid\b/.test(q)) {
    return { tool: 'getUnpaidMembers', args: { month, category } };
  }
  if (/\b(i|me|my)\b/.test(q) && /\b(owe|balance|due|pay|paid|share|settle)\b/.test(q)) return { tool: 'getMyBalance', args: { month } };
  if (/\b(outstanding|due|owe|owes|pending)\b/.test(q)) return { tool: 'getOutstandingByMember', args: { month } };
  if (category && /\b(how much|spent|spend|total|cost|bill|paid)\b/.test(q)) {
    const sorted = [...months].sort();
    return { tool: 'getCategoryTotal', args: { category, from: sorted[0], to: sorted.at(-1) } };
  }
  if (category) return { tool: 'getCategoryTotal', args: { category, from: month, to: month } };
  return null;
}

const llmPlan = z.object({ tool: z.enum(TOOL_NAMES as [ToolName, ...ToolName[]]), args: z.record(z.unknown()).default({}) });

async function planByLlm(llm: LlmClient, question: string, categoryNames: string[], today: string): Promise<Plan | null> {
  const tools = TOOL_NAMES.map((n) => `- ${n}: ${TOOLS[n].description}`).join('\n');
  const system = `You route questions about a shared flat's money to exactly one read-only tool.
Today is ${today}. Months are YYYY-MM. Categories: ${categoryNames.join(', ')}.
Tools:
${tools}
Reply with JSON only: {"tool": "<name>", "args": {...}}. Omit args you do not know. Never answer the question yourself.`;
  const out = llmPlan.safeParse(await llm.json(system, question));
  return out.success ? out.data : null;
}

const HELP = 'I can answer things like: “What do I owe?”, “How much did we spend on electricity in November?”, '
  + '“Who hasn’t paid the Wi-Fi bill?”, “Compare this month with last month”, or “Forecast next month”.';

/**
 * Answers a question using one whitelisted read-only tool. The model (if any) only chooses the tool;
 * the answer text and every figure come from the tool, so they always match the ledger.
 */
export async function ask(question: string, ctx: ToolContext, llm: LlmClient): Promise<AskResponse> {
  const names = all<{ name: string }>(ctx.db, 'SELECT name FROM expense_categories WHERE flat_id = ? AND archived = 0', ctx.actor.flatId).map((r) => r.name);
  let plan = planByRules(question, names, ctx.today);
  let via: AskResponse['via'] = 'rules';
  if (!plan && (await llm.available())) {
    plan = await planByLlm(llm, question, names, ctx.today);
    via = 'llm';
  }
  if (!plan) return { answer: `I’m not sure how to answer that. ${HELP}`, tool: null, args: {}, data: null, via: 'rules' };
  try {
    const r = runTool(plan.tool, plan.args, ctx);
    return { answer: r.answer, tool: plan.tool, args: r.args, data: r.data, via };
  } catch {
    return { answer: `I couldn’t work that out. ${HELP}`, tool: plan.tool, args: plan.args, data: null, via };
  }
}
