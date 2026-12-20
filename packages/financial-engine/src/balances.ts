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

export type ShareStatus = 'PAID' | 'PARTIALLY_PAID' | 'PENDING' | 'OVERDUE';

export function shareStatus(share: number, allocatedPaid: number, dueDate: string | null, today: string): ShareStatus {
  if (allocatedPaid >= share) return 'PAID';
  if (dueDate !== null && today > dueDate) return 'OVERDUE';
  return allocatedPaid > 0 ? 'PARTIALLY_PAID' : 'PENDING';
}
