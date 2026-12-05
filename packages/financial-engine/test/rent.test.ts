import { describe, expect, it } from 'vitest';
import { daysInMonth, overlapDays, paise, splitRoomRent } from '../src';

describe('room rent', () => {
  it('different rooms, different rent; shared room split equally', () => {
    const master = splitRoomRent(paise(600000), 31, [{ memberId: 'A', days: 31, shareType: 'EQUAL' }]);
    const shared = splitRoomRent(paise(700000), 31, [
      { memberId: 'B', days: 31, shareType: 'EQUAL' },
      { memberId: 'C', days: 31, shareType: 'EQUAL' },
    ]);
    expect(master.shares).toEqual([{ memberId: 'A', amount: 600000 }]);
    expect(shared.shares.map((s) => s.amount)).toEqual([350000, 350000]);
  });
  it('custom fixed share inside a shared room', () => {
    const r = splitRoomRent(paise(700000), 31, [
      { memberId: 'B', days: 31, shareType: 'FIXED', fixedShare: 300000 },
      { memberId: 'C', days: 31, shareType: 'EQUAL' },
    ]);
    expect(r.shares.map((s) => s.amount)).toEqual([300000, 400000]);
  });
  it('all-fixed must equal rent', () => {
    expect(() => splitRoomRent(paise(700000), 31, [{ memberId: 'B', days: 31, shareType: 'FIXED', fixedShare: 300000 }])).toThrow(/Fixed shares total/);
    expect(() => splitRoomRent(paise(100), 31, [{ memberId: 'B', days: 31, shareType: 'FIXED', fixedShare: 300 }])).toThrow(/exceed/);
  });
  it('mid-month move pro-rates and reports vacancy', () => {
    const r = splitRoomRent(paise(310000), 31, [{ memberId: 'A', days: 16, shareType: 'EQUAL' }]);
    expect(r.shares[0]!.amount).toBe(160000);
    expect(r.unallocated).toBe(150000);
  });
  it('vacant room is fully unallocated', () => {
    expect(splitRoomRent(paise(500000), 30, [])).toEqual({ shares: [], unallocated: 500000 });
  });
  it('totals are always exact', () => {
    const r = splitRoomRent(paise(1000001), 31, [
      { memberId: 'A', days: 31, shareType: 'EQUAL' },
      { memberId: 'B', days: 10, shareType: 'EQUAL' },
      { memberId: 'C', days: 7, shareType: 'EQUAL' },
    ]);
    expect(r.shares.reduce((a, s) => a + s.amount, 0) + r.unallocated).toBe(1000001);
  });
  it('date helpers', () => {
    expect(daysInMonth('2028-02')).toBe(29);
    expect(overlapDays('2026-12', '2026-11-15', null)).toBe(31);
    expect(overlapDays('2026-12', '2026-12-16', null)).toBe(16);
    expect(overlapDays('2026-12', '2026-11-01', '2026-12-10')).toBe(10);
    expect(overlapDays('2026-12', '2027-01-01', null)).toBe(0);
  });
});
