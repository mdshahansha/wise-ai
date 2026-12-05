import { all, get, run, type DB } from '../database/db';
import { newId, nowIso } from '../utils';

/**
 * A payment "counts" when it is VERIFIED and has not been reversed by a VERIFIED reversal.
 * Allocations of payments that stop counting are ignored, never deleted from history.
 */
export const COUNTING_PAYMENT = `p.status = 'VERIFIED' AND p.kind = 'PAYMENT'
  AND NOT EXISTS (SELECT 1 FROM payments r WHERE r.reverses_payment_id = p.id AND r.status = 'VERIFIED')`;

/** Amount of a share already covered: the member's own payment toward that expense plus allocated payments. */
export function sharePaid(db: DB, shareId: string): number {
  const row = get<{ share: number; self: number; alloc: number }>(db, `
    SELECT s.share_paise AS share,
           COALESCE((SELECT paid_paise FROM expense_payers ep WHERE ep.expense_id = s.expense_id AND ep.member_id = s.member_id), 0) AS self,
           COALESCE((SELECT SUM(a.amount_paise) FROM payment_allocations a JOIN payments p ON p.id = a.payment_id
                     WHERE a.expense_share_id = s.id AND ${COUNTING_PAYMENT}), 0) AS alloc
      FROM expense_shares s WHERE s.id = ?`, shareId);
  if (!row) return 0;
  return Math.min(row.share, row.self + row.alloc);
}

/**
 * Allocate a member's unallocated verified payments to their oldest unpaid shares on expenses
 * where the payment's receiver was a payer. Deterministic (oldest due first). Leftover stays as credit.
 */
export function allocateOutstanding(db: DB, memberId: string): void {
  const payments = all<{ id: string; to_member_id: string; remaining: number }>(db, `
    SELECT p.id, p.to_member_id,
           p.amount_paise - COALESCE((SELECT SUM(a.amount_paise) FROM payment_allocations a
                                       JOIN expense_shares s ON s.id = a.expense_share_id
                                       JOIN expenses e ON e.id = s.expense_id
                                      WHERE a.payment_id = p.id AND e.status = 'CONFIRMED'), 0) AS remaining
      FROM payments p WHERE p.from_member_id = ? AND ${COUNTING_PAYMENT}
     ORDER BY p.paid_on, p.created_at, p.id`, memberId);
  for (const pay of payments) {
    let left = pay.remaining;
    if (left <= 0) continue;
    const shares = all<{ id: string }>(db, `
      SELECT s.id FROM expense_shares s JOIN expenses e ON e.id = s.expense_id
       WHERE s.member_id = ? AND e.status = 'CONFIRMED'
         AND EXISTS (SELECT 1 FROM expense_payers ep WHERE ep.expense_id = e.id AND ep.member_id = ?)
       ORDER BY COALESCE(e.due_date, e.expense_date), e.expense_date, e.created_at, s.id`, memberId, pay.to_member_id);
    for (const s of shares) {
      if (left <= 0) break;
      const shareRow = get<{ share: number }>(db, 'SELECT share_paise AS share FROM expense_shares WHERE id = ?', s.id)!;
      const owed = shareRow.share - sharePaid(db, s.id);
      if (owed <= 0) continue;
      const amt = Math.min(owed, left);
      run(db, 'INSERT INTO payment_allocations (id, payment_id, expense_share_id, amount_paise, created_at) VALUES (?,?,?,?,?)', newId(), pay.id, s.id, amt, nowIso());
      left -= amt;
    }
  }
}

/**
 * Allocations are derived bookkeeping. When an expense's shares are rewritten or voided, its
 * allocations are released and the affected members' payments re-allocated. Payments themselves never change.
 */
export function releaseAllocations(db: DB, expenseId: string): string[] {
  const members = all<{ member_id: string }>(db, `SELECT DISTINCT p.from_member_id AS member_id FROM payment_allocations a
      JOIN payments p ON p.id = a.payment_id JOIN expense_shares s ON s.id = a.expense_share_id WHERE s.expense_id = ?`, expenseId)
    .map((r) => r.member_id);
  run(db, 'DELETE FROM payment_allocations WHERE expense_share_id IN (SELECT id FROM expense_shares WHERE expense_id = ?)', expenseId);
  return members;
}
