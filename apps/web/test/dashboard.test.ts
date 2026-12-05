import { describe, expect, it } from 'vitest';
import { computeSample, SAMPLE_EXPENSES } from '../src/features/dashboard/sampleData';
import { summarise } from '../src/features/dashboard/summarise';
import { shiftMonth } from '../src/utils/month';

describe('dashboard preview aggregation', () => {
  it('every sample expense splits exactly to its total', () => {
    for (const e of computeSample()) expect(e.shares.reduce((a, s) => a + s.amount, 0)).toBe(e.total);
  });
  it('excluded member gets no share in the party expense', () => {
    const party = computeSample().find((e) => e.id === 'e5')!;
    expect(party.shares.map((s) => s.memberId)).toEqual(['m1', 'm3', 'm4']);
    expect(party.shares.map((s) => s.amount)).toEqual([66667, 66667, 66666]);
  });
  it('totals equal sum of member shares', () => {
    const s = summarise(computeSample(), 'm1', '2026-12-05');
    expect(s.total).toBe(SAMPLE_EXPENSES.reduce((a, e) => a + e.total, 0));
    expect(s.members.reduce((a, m) => a + m.share, 0)).toBe(s.total);
    expect(s.paid).toBeLessThanOrEqual(s.total);
  });
  it('month arithmetic crosses year boundaries', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });
});
