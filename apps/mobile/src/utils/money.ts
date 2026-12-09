/**
 * Money is integer paise, same rules as packages/financial-engine/src/money.ts.
 * Copied (the mobile app is outside the pnpm workspace); string maths only, never floats.
 */
const RUPEE_PATTERN = /^(\d+)(?:\.(\d{1,2}))?$/;

/** "1,234.5" or "₹ 666.67" to paise. Null when not a valid non-negative amount. */
export function parseRupees(input: string): number | null {
  const m = RUPEE_PATTERN.exec(input.replace(/[₹,\s]/g, ''));
  if (!m) return null;
  const value = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(value) ? value : null;
}

/** Indian digit grouping (12,34,567) without relying on Intl in the JS engine. */
function groupIndian(whole: number): string {
  const s = String(whole);
  if (s.length <= 3) return s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${last3}`;
}

export function formatRupees(amount: number): string {
  const abs = Math.abs(amount);
  const fraction = String(abs % 100).padStart(2, '0');
  return `${amount < 0 ? '-' : ''}₹${groupIndian(Math.trunc(abs / 100))}.${fraction}`;
}

/** Largest-remainder equal split preview (matches the engine for EQUAL splits). */
export function equalSplit(total: number, n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor(total / n);
  const rem = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < rem ? 1 : 0));
}
