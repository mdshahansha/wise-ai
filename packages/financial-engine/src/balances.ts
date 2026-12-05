import { paise, type Paise } from './money';
import type { Share } from './split';

export interface LedgerExpense {
  shares: readonly Share[];
  payers: readonly Share[];
}

export interface LedgerPayment {
  fromMemberId: string;
  toMemberId: string;
  amount: number;
  /** REVERSAL entries carry the original direction and negate it. */
  kind: 'PAYMENT' | 'REVERSAL' | 'ADJUSTMENT';
}

/**
 * Net position per member. Positive = others owe this member. Negative = member owes.
 * Payers are credited what they paid; participants are debited their share.
 * Verified payments credit the sender and debit the receiver.
 */
export function computeNetBalances(
  memberIds: readonly string[],
  expenses: readonly LedgerExpense[],
  payments: readonly LedgerPayment[],
): Map<string, Paise> {
  const net = new Map<string, number>(memberIds.map((id) => [id, 0]));
  const add = (id: string, delta: number) => net.set(id, (net.get(id) ?? 0) + delta);
  for (const e of expenses) {
    for (const p of e.payers) add(p.memberId, p.amount);
    for (const s of e.shares) add(s.memberId, -s.amount);
  }
  for (const p of payments) {
    const sign = p.kind === 'REVERSAL' ? -1 : 1;
    add(p.fromMemberId, sign * p.amount);
    add(p.toMemberId, -sign * p.amount);
  }
  return new Map([...net].map(([k, v]) => [k, paise(v)]));
}

export interface Transfer {
  fromMemberId: string;
  toMemberId: string;
  amount: Paise;
}

/** Greedy minimum-transfers settlement suggestion from net balances. Deterministic. */
export function suggestSettlements(net: ReadonlyMap<string, number>): Transfer[] {
  const debtors = [...net].filter(([, v]) => v < 0).map(([id, v]) => ({ id, amt: -v }));
  const creditors = [...net].filter(([, v]) => v > 0).map(([id, v]) => ({ id, amt: v }));
  const byAmt = (a: { id: string; amt: number }, b: { id: string; amt: number }) =>
    b.amt - a.amt || a.id.localeCompare(b.id);
  debtors.sort(byAmt);
  creditors.sort(byAmt);
  const out: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i]!;
    const c = creditors[j]!;
    const amt = Math.min(d.amt, c.amt);
    out.push({ fromMemberId: d.id, toMemberId: c.id, amount: paise(amt) });
    d.amt -= amt;
    c.amt -= amt;
    if (d.amt === 0) i++;
    if (c.amt === 0) j++;
  }
  return out;
}

export type ShareStatus = 'PAID' | 'PARTIALLY_PAID' | 'PENDING' | 'OVERDUE';

export function shareStatus(share: number, allocatedPaid: number, dueDate: string | null, today: string): ShareStatus {
  if (allocatedPaid >= share) return 'PAID';
  if (dueDate !== null && today > dueDate) return 'OVERDUE';
  return allocatedPaid > 0 ? 'PARTIALLY_PAID' : 'PENDING';
}
