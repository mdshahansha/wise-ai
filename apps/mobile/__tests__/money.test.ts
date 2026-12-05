import { equalSplit, formatRupees, parseRupees } from '../src/utils/money';
import { formatMonth, isIsoDate, shiftMonth } from '../src/utils/date';
import { uuidv4 } from '../src/utils/id';

describe('money', () => {
  it('parses rupees to integer paise with string maths', () => {
    expect(parseRupees('1,234.5')).toBe(123450);
    expect(parseRupees('₹ 666.67')).toBe(66667);
    expect(parseRupees('0.1')).toBe(10);
    expect(parseRupees('12.345')).toBeNull();
    expect(parseRupees('-5')).toBeNull();
    expect(parseRupees('abc')).toBeNull();
  });
  it('formats with Indian grouping', () => {
    expect(formatRupees(1950000)).toBe('₹19,500.00');
    expect(formatRupees(123456789)).toBe('₹12,34,567.89');
    expect(formatRupees(-5)).toBe('-₹0.05');
  });
  it('equal split always adds up to the total', () => {
    const s = equalSplit(100000, 3);
    expect(s).toEqual([33334, 33333, 33333]);
    expect(s.reduce((a, b) => a + b, 0)).toBe(100000);
  });
});

describe('dates and ids', () => {
  it('shifts months across years', () => { expect(shiftMonth('2026-01', -1)).toBe('2025-12'); expect(shiftMonth('2026-12', 1)).toBe('2027-01'); });
  it('formats months', () => expect(formatMonth('2026-12')).toBe('Dec 2026'));
  it('validates ISO dates', () => { expect(isIsoDate('2026-02-29')).toBe(false); expect(isIsoDate('2028-02-29')).toBe(true); });
  it('makes v4 uuids', () => expect(uuidv4()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/));
});
