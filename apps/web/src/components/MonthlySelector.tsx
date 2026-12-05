import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatMonth, shiftMonth } from '../utils/month';

export function MonthlySelector({ value, onChange, max }: { value: string; onChange: (ym: string) => void; max?: string }) {
  const atMax = max !== undefined && value >= max;
  return (
    <div className="month" role="group" aria-label="Select month">
      <button aria-label="Previous month" onClick={() => onChange(shiftMonth(value, -1))}><ChevronLeft size={16} /></button>
      <span aria-live="polite">{formatMonth(value)}</span>
      <button aria-label="Next month" disabled={atMax} onClick={() => onChange(shiftMonth(value, 1))}><ChevronRight size={16} /></button>
    </div>
  );
}
