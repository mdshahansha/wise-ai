import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

interface Props { label: string; value: string; hint?: ReactNode; icon: LucideIcon }

export function SummaryCard({ label, value, hint, icon: Icon }: Props) {
  return (
    <section className="card summary" aria-label={label}>
      <div className="summary-top">
        <span>{label}</span>
        <span className="summary-icon" aria-hidden><Icon size={16} strokeWidth={1.75} /></span>
      </div>
      <div className="summary-value num">{value}</div>
      {hint && <div className="summary-hint">{hint}</div>}
    </section>
  );
}
