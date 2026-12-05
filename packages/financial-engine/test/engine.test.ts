import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  allocateByWeights,
  computeNetBalances,
  computeShares,
  formatRupees,
  MoneyError,
  paise,
  parseRupees,
  shareStatus,
  suggestSettlements,
  validatePayers,
} from '../src';

describe('money parsing and formatting', () => {
  it('parses rupee strings without floating point', () => {
    expect(parseRupees('666.67')).toBe(66667);
    expect(parseRupees('₹ 1,234.5')).toBe(123450);
    expect(parseRupees('0.1')).toBe(10);
    expect(parseRupees('18000')).toBe(1800000);
    expect(parseRupees('-5.05')).toBe(-505);
  });
  it('rejects invalid amounts', () => {
    for (const bad of ['', 'abc', '1.234', '1.2.3', '--1']) expect(() => parseRupees(bad)).toThrow(MoneyError);
  });
  it('formats with Indian grouping', () => {
    expect(formatRupees(180000000)).toBe('₹18,00,000.00');
    expect(formatRupees(66667)).toBe('₹666.67');
    expect(formatRupees(5)).toBe('₹0.05');
    expect(formatRupees(-505)).toBe('-₹5.05');
  });
});

describe('equal split with excluded member (party example)', () => {
  it('₹2,000 among A,B,C gives 666.67 / 666.67 / 666.66 and D nothing', () => {
    const shares = computeShares(paise(200000), { method: 'EQUAL', participants: ['A', 'B', 'C'] });
    expect(shares).toEqual([
      { memberId: 'A', amount: 66667 },
      { memberId: 'B', amount: 66667 },
      { memberId: 'C', amount: 66666 },
    ]);
    expect(shares.find((s) => s.memberId === 'D')).toBeUndefined();
  });
  it('₹7,200 shared bills among four = ₹1,800 each', () => {
    const shares = computeShares(paise(720000), { method: 'EQUAL', participants: ['A', 'B', 'C', 'D'] });
    expect(shares.every((s) => s.amount === 180000)).toBe(true);
  });
});

describe('other methods', () => {
  it('custom amounts must sum to total', () => {
    expect(() =>
      computeShares(paise(1000), { method: 'CUSTOM', amounts: [{ memberId: 'A', amount: 400 }, { memberId: 'B', amount: 500 }] }),
    ).toThrow(/total/);
    const ok = computeShares(paise(1000), {
      method: 'CUSTOM',
      amounts: [{ memberId: 'A', amount: 400 }, { memberId: 'B', amount: 600 }],
    });
    expect(ok.map((s) => s.amount)).toEqual([400, 600]);
  });
  it('percentages must total 100%', () => {
    expect(() =>
      computeShares(paise(1000), { method: 'PERCENT', basisPoints: [{ memberId: 'A', basisPoints: 5000 }] }),
    ).toThrow(/100%/);
    const s = computeShares(paise(100), {
      method: 'PERCENT',
      basisPoints: [
        { memberId: 'A', basisPoints: 3333 },
        { memberId: 'B', basisPoints: 3333 },
        { memberId: 'C', basisPoints: 3334 },
      ],
    });
    expect(s.reduce((a, x) => a + x.amount, 0)).toBe(100);
  });
  it('rent example: unequal weights', () => {
    const s = computeShares(paise(1800000), {
      method: 'WEIGHTED',
      weights: [
        { memberId: 'A', weight: 5 },
        { memberId: 'B', weight: 3 },
        { memberId: 'C', weight: 6 },
        { memberId: 'D', weight: 4 },
      ],
    });
    expect(s.map((x) => x.amount)).toEqual([500000, 300000, 600000, 400000]);
  });
  it('rejects empty, duplicate and zero-weight inputs', () => {
    expect(() => computeShares(paise(100), { method: 'EQUAL', participants: [] })).toThrow();
    expect(() => computeShares(paise(100), { method: 'EQUAL', participants: ['A', 'A'] })).toThrow(/Duplicate/);
    expect(() => allocateByWeights(paise(100), [{ key: 'A', weight: 0 }])).toThrow(/greater than zero/);
  });
  it('zero total gives zero shares', () => {
    expect(computeShares(paise(0), { method: 'EQUAL', participants: ['A', 'B'] }).map((s) => s.amount)).toEqual([0, 0]);
  });
});

describe('allocation properties', () => {
  it('always sums to total, never negative, differs by at most 1 paise on equal split', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000_000 }), fc.integer({ min: 1, max: 4 }), (total, n) => {
        const ids = ['A', 'B', 'C', 'D'].slice(0, n);
        const shares = computeShares(paise(total), { method: 'EQUAL', participants: ids });
        const amounts = shares.map((s) => s.amount);
        expect(amounts.reduce((a, b) => a + b, 0)).toBe(total);
        expect(Math.min(...amounts)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...amounts) - Math.min(...amounts)).toBeLessThanOrEqual(1);
      }),
    );
  });
  it('weighted allocation sums exactly and is deterministic', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000_000 }),
        fc.array(fc.integer({ min: 1, max: 100_000 }), { minLength: 1, maxLength: 4 }),
        (total, weights) => {
          const items = weights.map((weight, i) => ({ key: `m${i}`, weight }));
          const a = allocateByWeights(paise(total), items);
          const b = allocateByWeights(paise(total), items);
          expect([...a.values()].reduce((x, y) => x + y, 0)).toBe(total);
          expect([...a]).toEqual([...b]);
        },
      ),
    );
  });
});

describe('payers and balances', () => {
  it('payer tracked independently of participants', () => {
    const shares = computeShares(paise(200000), { method: 'EQUAL', participants: ['A', 'B', 'C'] });
    const payers = validatePayers(paise(200000), [{ memberId: 'A', amount: 200000 }]);
    const net = computeNetBalances(['A', 'B', 'C', 'D'], [{ shares, payers }], []);
    expect(net.get('A')).toBe(200000 - 66667);
    expect(net.get('B')).toBe(-66667);
    expect(net.get('C')).toBe(-66666);
    expect(net.get('D')).toBe(0);
    expect([...net.values()].reduce((a, b) => a + b, 0)).toBe(0);
  });
  it('multiple payers must sum to total', () => {
    expect(() => validatePayers(paise(1000), [{ memberId: 'A', amount: 500 }])).toThrow(/Payers total/);
    expect(validatePayers(paise(1000), [{ memberId: 'A', amount: 400 }, { memberId: 'B', amount: 600 }])).toHaveLength(2);
  });
  it('partial payment reduces outstanding; reversal restores it', () => {
    const shares = computeShares(paise(10000), { method: 'EQUAL', participants: ['A', 'B'] });
    const payers = validatePayers(paise(10000), [{ memberId: 'A', amount: 10000 }]);
    const partial = { fromMemberId: 'B', toMemberId: 'A', amount: 2000, kind: 'PAYMENT' as const };
    let net = computeNetBalances(['A', 'B'], [{ shares, payers }], [partial]);
    expect(net.get('B')).toBe(-3000);
    net = computeNetBalances(['A', 'B'], [{ shares, payers }], [partial, { ...partial, kind: 'REVERSAL' }]);
    expect(net.get('B')).toBe(-5000);
  });
  it('settlement suggestions clear all balances', () => {
    const net = new Map([['A', 3000], ['B', -1000], ['C', -2000], ['D', 0]]);
    const t = suggestSettlements(net);
    const after = new Map(net);
    for (const x of t) {
      after.set(x.fromMemberId, after.get(x.fromMemberId)! + x.amount);
      after.set(x.toMemberId, after.get(x.toMemberId)! - x.amount);
    }
    expect([...after.values()].every((v) => v === 0)).toBe(true);
  });
  it('share status', () => {
    expect(shareStatus(100, 100, null, '2026-12-05')).toBe('PAID');
    expect(shareStatus(100, 50, '2026-12-10', '2026-12-05')).toBe('PARTIALLY_PAID');
    expect(shareStatus(100, 0, '2026-12-10', '2026-12-05')).toBe('PENDING');
    expect(shareStatus(100, 50, '2026-12-01', '2026-12-05')).toBe('OVERDUE');
  });
});
