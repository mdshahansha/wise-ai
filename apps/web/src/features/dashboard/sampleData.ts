import { computeShares, paise, type Share, type SplitInput } from '@flatmate/financial-engine';
import type { CategoryIcon, PaymentStatus } from '@flatmate/shared';

/**
 * PREVIEW DATA ONLY (Phase 2). Replaced by Dexie-backed live data in Phase 5/7.
 * Amounts are integer paise; shares are computed by the real financial engine.
 */
export const SAMPLE_MEMBERS = [
  { id: 'm1', name: 'Aarav Shah', room: 'Master Bedroom' },
  { id: 'm2', name: 'Riya Menon', room: 'Bedroom 2' },
  { id: 'm3', name: 'Kabir Rao', room: 'Bedroom 2' },
  { id: 'm4', name: 'Neha Iyer', room: 'Study Room' },
] as const;

export const CURRENT_USER_ID = 'm1';

interface SampleExpense {
  id: string; title: string; category: string; icon: CategoryIcon; date: string; dueDate: string;
  total: number; paidBy: string; split: SplitInput; paidShares: Record<string, number>;
}

const all = SAMPLE_MEMBERS.map((m) => m.id);

export const SAMPLE_EXPENSES: SampleExpense[] = [
  { id: 'e1', title: 'December rent', category: 'Room Rent', icon: 'bed-double', date: '2026-12-01', dueDate: '2026-12-05', total: 1800000, paidBy: 'm1',
    split: { method: 'CUSTOM', amounts: [{ memberId: 'm1', amount: 600000 }, { memberId: 'm2', amount: 400000 }, { memberId: 'm3', amount: 400000 }, { memberId: 'm4', amount: 400000 }] },
    paidShares: { m1: 600000, m2: 400000, m3: 200000 } },
  { id: 'e2', title: 'Rentomojo — December', category: 'Rentomojo', icon: 'sofa', date: '2026-12-01', dueDate: '2026-12-07', total: 250000, paidBy: 'm1',
    split: { method: 'EQUAL', participants: all }, paidShares: { m1: 62500, m2: 62500 } },
  { id: 'e3', title: 'Electricity — November', category: 'Electricity', icon: 'zap', date: '2026-12-02', dueDate: '2026-12-12', total: 240000, paidBy: 'm2',
    split: { method: 'EQUAL', participants: all }, paidShares: { m2: 60000 } },
  { id: 'e4', title: 'Airtel Fiber', category: 'Wi-Fi', icon: 'wifi', date: '2026-12-03', dueDate: '2026-12-10', total: 80000, paidBy: 'm4',
    split: { method: 'EQUAL', participants: all }, paidShares: { m4: 20000, m1: 20000 } },
  { id: 'e5', title: "Riya's birthday dinner", category: 'Party & Celebration', icon: 'party-popper', date: '2026-12-04', dueDate: '2026-12-14', total: 200000, paidBy: 'm1',
    split: { method: 'EQUAL', participants: ['m1', 'm3', 'm4'] }, paidShares: { m1: 66667 } },
  { id: 'e6', title: 'Weekly groceries', category: 'Groceries', icon: 'shopping-basket', date: '2026-12-04', dueDate: '2026-12-11', total: 184550, paidBy: 'm3',
    split: { method: 'EQUAL', participants: all }, paidShares: { m3: 46138 } },
];

/** Household totals for the last six months (paise), current month last. */
export const SAMPLE_MONTHLY_TOTALS: { ym: string; total: number }[] = [
  { ym: '2026-07', total: 2412000 }, { ym: '2026-08', total: 2498500 }, { ym: '2026-09', total: 2380250 },
  { ym: '2026-10', total: 2556000 }, { ym: '2026-11', total: 2621300 }, { ym: '2026-12', total: 2754550 },
];

export interface ComputedExpense extends SampleExpense { shares: Share[] }

export function computeSample(): ComputedExpense[] {
  return SAMPLE_EXPENSES.map((e) => ({ ...e, shares: computeShares(paise(e.total), e.split) }));
}

export function statusFor(share: number, paid: number, due: string, today: string): PaymentStatus {
  if (paid >= share) return 'PAID';
  if (today > due) return 'OVERDUE';
  return paid > 0 ? 'PARTIALLY_PAID' : 'PENDING';
}
