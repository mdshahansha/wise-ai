import { daysInMonth } from '@flatmate/financial-engine';
import { get, run, type DB } from '../database/db';
import { AppError } from '../errors';
import { newId } from '../utils';

export function yearMonthOf(date: string): string {
  return date.slice(0, 7);
}

/** Due date of an advance bill: the rent due day (default 5th) of the month it covers. */
export function advanceDueDate(db: DB, covers: string): string {
  const s = get<{ value: string }>(db, "SELECT value FROM app_settings WHERE key = 'rent_due_day'");
  const day = Math.min(s ? Number(JSON.parse(s.value)) : 5, daysInMonth(covers));
  return `${covers}-${String(day).padStart(2, '0')}`;
}

/** Get or create the accounting period for a month. Throws if it is closed. */
export function openPeriodId(db: DB, flatId: string, ym: string): string {
  const p = get<{ id: string; status: string }>(db, 'SELECT id, status FROM accounting_periods WHERE flat_id = ? AND year_month = ?', flatId, ym);
  if (p) {
    if (p.status === 'CLOSED') throw new AppError('PERIOD_CLOSED', `${ym} is closed. Record an adjustment in an open month instead.`, 409);
    return p.id;
  }
  const id = newId();
  run(db, 'INSERT INTO accounting_periods (id, flat_id, year_month, status) VALUES (?,?,?,?)', id, flatId, ym, 'OPEN');
  return id;
}
