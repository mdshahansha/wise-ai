import type { PaymentStatus } from '@flatmate/shared';

/** Presentation-only status from server-computed paid amounts. */
export function shareStatus(share: number, paid: number, dueDate: string | null, today: string): PaymentStatus {
  if (paid >= share) return 'PAID';
  if (dueDate !== null && today > dueDate) return 'OVERDUE';
  return paid > 0 ? 'PARTIALLY_PAID' : 'PENDING';
}

export const newKey = (): string => crypto.randomUUID();
