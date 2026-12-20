import { all, type DB } from '../database/db';

/**
 * Ledger invariants (acceptance criterion 2). Returns human-readable problems; empty means healthy.
 * Read-only: safe to run against the live database while the host is up.
 */
export function checkLedger(db: DB): string[] {
  const problems: string[] = [];
  const q = <T>(sql: string) => all<T>(db, sql);

  for (const r of q<{ id: string; title: string; source: string; total: number; shares: number | null; payers: number | null }>(`
      SELECT e.id, e.title, e.source, e.total_paise AS total,
             (SELECT SUM(share_paise) FROM expense_shares s WHERE s.expense_id = e.id) AS shares,
             (SELECT SUM(paid_paise) FROM expense_payers p WHERE p.expense_id = e.id) AS payers
        FROM expenses e WHERE e.status != 'VOID'`)) {
    if (r.shares !== r.total) problems.push(`Expense “${r.title}” (${r.id}): shares ${r.shares ?? 0} ≠ total ${r.total}`);
    // Rent and Rentomojo may wait for a payer; every other expense needs one.
    const unpaid = r.payers === null && (r.source === 'RENT' || r.source === 'RENTOMOJO');
    if (r.payers !== r.total && !unpaid) problems.push(`Expense “${r.title}” (${r.id}): payers ${r.payers ?? 0} ≠ total ${r.total}`);
  }
  for (const r of q<{ id: string; amount: number; allocated: number }>(`
      SELECT p.id, p.amount_paise AS amount, SUM(a.amount_paise) AS allocated
        FROM payments p JOIN payment_allocations a ON a.payment_id = p.id GROUP BY p.id HAVING allocated > amount`)) {
    problems.push(`Payment ${r.id}: allocated ${r.allocated} > amount ${r.amount}`);
  }
  for (const r of q<{ id: string; share: number; allocated: number }>(`
      SELECT s.id, s.share_paise AS share, SUM(a.amount_paise) AS allocated
        FROM expense_shares s JOIN payment_allocations a ON a.expense_share_id = s.id GROUP BY s.id HAVING allocated > share`)) {
    problems.push(`Share ${r.id}: allocated ${r.allocated} > share ${r.share}`);
  }
  for (const r of q<{ id: string; status: string }>(`
      SELECT DISTINCT p.id, p.status FROM payments p JOIN payment_allocations a ON a.payment_id = p.id
       WHERE p.status != 'VERIFIED' OR p.kind != 'PAYMENT'
          OR EXISTS (SELECT 1 FROM payments r WHERE r.reverses_payment_id = p.id AND r.status = 'VERIFIED')`)) {
    problems.push(`Payment ${r.id} (${r.status}) has allocations but does not count toward balances`);
  }
  for (const r of q<{ id: string; status: string }>(`
      SELECT DISTINCT e.id, e.status FROM expenses e JOIN expense_shares s ON s.expense_id = e.id
        JOIN payment_allocations a ON a.expense_share_id = s.id WHERE e.status != 'CONFIRMED'`)) {
    problems.push(`Expense ${r.id} (${r.status}) still has payment allocations`);
  }
  const triggers = new Set(q<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'trigger'").map((t) => t.name));
  for (const t of ['audit_no_update', 'audit_no_delete', 'payments_no_delete', 'payments_immutable']) {
    if (!triggers.has(t)) problems.push(`Safety trigger ${t} is missing`);
  }
  const fk = q<{ table: string }>('PRAGMA foreign_key_check');
  if (fk.length) problems.push(`${fk.length} broken foreign key reference(s), first in ${fk[0]!.table}`);
  const ok = q<{ integrity_check: string }>('PRAGMA integrity_check');
  if (ok[0]?.integrity_check !== 'ok') problems.push(`SQLite integrity_check: ${ok.map((r) => r.integrity_check).join('; ')}`);
  return problems;
}
