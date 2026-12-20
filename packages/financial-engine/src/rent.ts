import { allocateByWeights } from './allocate';
import { MoneyError, paise, type Paise } from './money';

export interface RentOccupant {
  memberId: string;
  /** Days the member occupied the room within the period (1..daysInPeriod). */
  days: number;
  shareType: 'EQUAL' | 'FIXED';
  /** Full-month fixed share in paise, required when shareType = FIXED. */
  fixedShare?: number | null;
}

export interface RoomRentResult {
  shares: { memberId: string; amount: Paise }[];
  /** Rent not allocated because the room was vacant for some days. */
  unallocated: Paise;
}

/**
 * Split one room's monthly rent among its occupants for one period.
 * - FIXED occupants pay their fixed share pro-rated by days.
 * - EQUAL occupants split the remainder weighted by days occupied.
 * - If nobody occupied the room the whole period, the vacant portion is reported as unallocated.
 * Totals are exact: Σshares + unallocated = rent.
 */
export function splitRoomRent(rent: Paise, daysInPeriod: number, occupants: readonly RentOccupant[]): RoomRentResult {
  if (!Number.isInteger(daysInPeriod) || daysInPeriod < 28 || daysInPeriod > 31) throw new MoneyError('Invalid period length');
  if (occupants.length === 0) return { shares: [], unallocated: rent };
  const seen = new Set<string>();
  for (const o of occupants) {
    if (seen.has(o.memberId)) throw new MoneyError(`Duplicate occupant ${o.memberId}`);
    seen.add(o.memberId);
    if (!Number.isInteger(o.days) || o.days < 1 || o.days > daysInPeriod) throw new MoneyError(`Invalid days for ${o.memberId}`);
    if (o.shareType === 'FIXED' && (o.fixedShare == null || !Number.isSafeInteger(o.fixedShare) || o.fixedShare < 0)) {
      throw new MoneyError(`Fixed share required for ${o.memberId}`);
    }
  }

  // Room occupancy coverage: the share of the month covered by at least one occupant.
  const coveredDays = Math.max(...occupants.map((o) => o.days));
  const billable = coveredDays === daysInPeriod
    ? rent
    : paise(Number((BigInt(rent) * BigInt(coveredDays)) / BigInt(daysInPeriod)));

  const out = new Map<string, number>();
  let fixedTotal = 0;
  for (const o of occupants.filter((x) => x.shareType === 'FIXED')) {
    const amt = Number((BigInt(o.fixedShare!) * BigInt(o.days)) / BigInt(daysInPeriod));
    out.set(o.memberId, amt);
    fixedTotal += amt;
  }
  if (fixedTotal > billable) throw new MoneyError('Fixed shares exceed room rent');
  const remainder = billable - fixedTotal;
  const equal = occupants.filter((x) => x.shareType === 'EQUAL');
  if (equal.length > 0) {
    const alloc = allocateByWeights(paise(remainder), equal.map((o) => ({ key: o.memberId, weight: o.days })));
    for (const [k, v] of alloc) out.set(k, v);
  } else if (remainder !== 0) {
    throw new MoneyError(`Fixed shares total ${fixedTotal} but room rent is ${billable}; add an EQUAL occupant or fix shares`);
  }
  const shares = occupants.map((o) => ({ memberId: o.memberId, amount: paise(out.get(o.memberId) ?? 0) }));
  return { shares, unallocated: paise(rent - billable) };
}

/** The month after YYYY-MM. Rent and Rentomojo are paid in advance, so a month's bill covers the next month. */
export function nextMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

/** Days in YYYY-MM. */
export function daysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Inclusive overlap in days between [start,end] (end null = open) and the month ym. */
export function overlapDays(ym: string, start: string, end: string | null): number {
  const first = `${ym}-01`;
  const last = `${ym}-${String(daysInMonth(ym)).padStart(2, '0')}`;
  const s = start > first ? start : first;
  const e = end === null || end > last ? last : end;
  if (s > e) return 0;
  const ms = Date.parse(`${e}T00:00:00Z`) - Date.parse(`${s}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}
