import type { ExpenseDto, PaymentDto } from '../types/api';
import { formatRupees } from '../utils/money';

export interface Reminder { key: string; kind: 'verify' | 'overdue' | 'dueSoon'; params: Record<string, string> }

const DAY = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

/**
 * What this member should be reminded about, from data the app already has:
 * - payments sent to them (or any, for an admin) waiting for verification
 * - their own unpaid shares that are overdue, or due within DUE_SOON_DAYS
 * Each reminder has a stable key so it is shown once, not on every sync.
 */
export const DUE_SOON_DAYS = 2;
export function computeReminders(p: {
  meId: string; isAdmin: boolean; today: string; payments: PaymentDto[]; expenses: ExpenseDto[]; nameOf: (id: string) => string;
}): Reminder[] {
  const out: Reminder[] = [];
  for (const pay of p.payments) {
    if (pay.kind !== 'PAYMENT' || pay.status !== 'PENDING_VERIFICATION') continue;
    if (pay.toMemberId !== p.meId && !p.isAdmin) continue;
    out.push({ key: `verify:${pay.id}`, kind: 'verify', params: { from: p.nameOf(pay.fromMemberId), amount: formatRupees(pay.amount) } });
  }
  for (const e of p.expenses) {
    if (e.status !== 'CONFIRMED' || !e.dueDate) continue;
    const share = e.shares.find((s) => s.memberId === p.meId);
    if (!share || share.paid >= share.amount) continue;
    const left = daysBetween(p.today, e.dueDate);
    const params = { title: e.title, amount: formatRupees(share.amount - share.paid), date: e.dueDate };
    if (left < 0) out.push({ key: `overdue:${e.id}`, kind: 'overdue', params });
    else if (left <= DUE_SOON_DAYS) out.push({ key: `dueSoon:${e.id}`, kind: 'dueSoon', params });
  }
  return out;
}
