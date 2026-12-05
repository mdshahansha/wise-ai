import { parseRupees } from '@flatmate/financial-engine';
import type { InputHTMLAttributes } from 'react';

/** Parse rupee text to paise; null when empty or invalid. String math only. */
export function toPaise(text: string): number | null {
  if (!text.trim()) return null;
  try { const v = parseRupees(text); return v >= 0 ? v : null; } catch { return null; }
}

export function MoneyInput({ value, onChange, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & { value: string; onChange: (v: string) => void }) {
  return (
    <input {...rest} className={`input num ${rest.className ?? ''}`} inputMode="decimal" placeholder={rest.placeholder ?? '0.00'}
      value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.,₹\s]/g, ''))} />
  );
}
