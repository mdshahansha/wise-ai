import type { ComputedExpense } from './sampleData';

/** Aggregates computed expenses. All values are integer paise. */
export function summarise(expenses: readonly ComputedExpense[], meId: string, today: string) {
  let total = 0, rent = 0, paid = 0, overdueCount = 0;
  const cats = new Map<string, number>();
  const members = new Map<string, { share: number; paid: number }>();
  const mine = { share: 0, paid: 0, rent: 0 };
  for (const e of expenses) {
    total += e.total;
    if (e.category === 'Room Rent') rent += e.total;
    cats.set(e.category, (cats.get(e.category) ?? 0) + e.total);
    for (const s of e.shares) {
      const p = Math.min(e.paidShares[s.memberId] ?? 0, s.amount);
      paid += p;
      const m = members.get(s.memberId) ?? { share: 0, paid: 0 };
      m.share += s.amount; m.paid += p;
      members.set(s.memberId, m);
      if (p < s.amount && today > e.dueDate) overdueCount++;
      if (s.memberId === meId) {
        mine.share += s.amount; mine.paid += p;
        if (e.category === 'Room Rent') mine.rent += s.amount;
      }
    }
  }
  return {
    total, rent, paid, overdueCount, mine,
    byCategory: [...cats].map(([category, t]) => ({ category, total: t })).sort((a, b) => b.total - a.total),
    members: [...members].map(([memberId, v]) => ({ memberId, ...v })),
  };
}
