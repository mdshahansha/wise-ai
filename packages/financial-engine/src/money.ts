/**
 * Money is always an integer number of paise. Never use floating point for money.
 */
export type Paise = number & { readonly __brand: 'Paise' };

export class MoneyError extends Error {
  override name = 'MoneyError';
}

export function paise(value: number): Paise {
  if (!Number.isSafeInteger(value)) throw new MoneyError(`Not an integer paise value: ${value}`);
  return value as Paise;
}

const RUPEE_PATTERN = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

/** Parse a user-entered rupee string ("1,234.5", "₹ 666.67") into paise using string math only. */
export function parseRupees(input: string): Paise {
  const cleaned = input.replace(/[₹,\s]/g, '');
  const match = RUPEE_PATTERN.exec(cleaned);
  if (!match) throw new MoneyError(`Invalid amount: "${input}"`);
  const [, sign, whole = '0', fraction = ''] = match;
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return paise(sign ? -value : value);
}

const grouping = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** Format paise for display using integer math only (Indian digit grouping). */
export function formatRupees(amount: Paise | number): string {
  const abs = Math.abs(amount);
  const whole = Math.trunc(abs / 100);
  const fraction = String(abs % 100).padStart(2, '0');
  return `${amount < 0 ? '-' : ''}₹${grouping.format(whole)}.${fraction}`;
}

export function sum(values: readonly number[]): Paise {
  let total = 0;
  for (const v of values) total += v;
  return paise(total);
}
