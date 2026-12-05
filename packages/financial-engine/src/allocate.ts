import { MoneyError, paise, sum, type Paise } from './money';

export interface Weighted<K extends string = string> {
  key: K;
  weight: number;
}

/**
 * Largest-remainder allocation. Splits `total` paise across keys in proportion to
 * integer weights. Result always sums exactly to `total`. Leftover paise go to the
 * largest fractional remainders; ties broken by input order (callers pass a stable order).
 */
export function allocateByWeights<K extends string>(total: Paise, items: readonly Weighted<K>[]): Map<K, Paise> {
  if (total < 0) throw new MoneyError('Total must not be negative');
  if (items.length === 0) throw new MoneyError('At least one participant is required');
  const keys = new Set<K>();
  for (const item of items) {
    if (!Number.isSafeInteger(item.weight) || item.weight < 0) {
      throw new MoneyError(`Weight must be a non-negative integer (${item.key})`);
    }
    if (keys.has(item.key)) throw new MoneyError(`Duplicate participant: ${item.key}`);
    keys.add(item.key);
  }
  const totalWeight = items.reduce((acc, i) => acc + i.weight, 0);
  if (totalWeight === 0) throw new MoneyError('Total weight must be greater than zero');

  const T = BigInt(total);
  const W = BigInt(totalWeight);
  const rows = items.map((item, index) => {
    const numerator = T * BigInt(item.weight);
    return { key: item.key, index, base: numerator / W, remainder: numerator % W };
  });
  let leftover = T - rows.reduce((acc, r) => acc + r.base, 0n);
  const order = [...rows].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  );
  for (const row of order) {
    if (leftover === 0n) break;
    row.base += 1n;
    leftover -= 1n;
  }
  return new Map(rows.map((r) => [r.key, paise(Number(r.base))]));
}

export function allocateEqually<K extends string>(total: Paise, keys: readonly K[]): Map<K, Paise> {
  return allocateByWeights(total, keys.map((key) => ({ key, weight: 1 })));
}

/** Percentages are basis points (100% = 10000) and must sum to exactly 10000. */
export function allocateByBasisPoints<K extends string>(total: Paise, items: readonly Weighted<K>[]): Map<K, Paise> {
  const bp = items.reduce((acc, i) => acc + i.weight, 0);
  if (bp !== 10_000) throw new MoneyError(`Percentages must total 100% (got ${bp / 100}%)`);
  return allocateByWeights(total, items);
}

/** Custom amounts must sum exactly to the total. */
export function validateCustomAmounts<K extends string>(
  total: Paise,
  items: readonly { key: K; amount: number }[],
): Map<K, Paise> {
  if (items.length === 0) throw new MoneyError('At least one participant is required');
  for (const i of items) {
    if (!Number.isSafeInteger(i.amount) || i.amount < 0) throw new MoneyError(`Invalid amount for ${i.key}`);
  }
  const s = sum(items.map((i) => i.amount));
  if (s !== total) throw new MoneyError(`Custom amounts total ${s} paise but expense is ${total} paise`);
  return new Map(items.map((i) => [i.key, paise(i.amount)]));
}
