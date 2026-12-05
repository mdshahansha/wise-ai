import { describe, expect, it } from 'vitest';
import { currentYearMonth, shiftMonth } from '../src/utils/month';

describe('month helpers used by dashboard and reports', () => {
  it('month arithmetic crosses year boundaries', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-12', -5)).toBe('2026-07');
  });
  it('current month is YYYY-MM', () => {
    expect(currentYearMonth(new Date(2026, 11, 5))).toBe('2026-12');
  });
});
