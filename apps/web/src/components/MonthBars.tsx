import { formatRupees } from '@flatmate/financial-engine';
import { formatMonth, formatMonthShort } from '../utils/month';

export interface BarSegment { key: string; label: string; value: number; color: string }
export interface MonthBar { month: string; segments: BarSegment[] }

/**
 * Hand-rolled bar chart (no chart library, D6). One bar per month; segments stack.
 * The accessible name lists every value, so screen readers get the numbers, not the picture.
 */
export function MonthBars({ data, highlight, height = 180, onSelect }: {
  data: MonthBar[]; highlight?: string; height?: number; onSelect?: (month: string) => void;
}) {
  const totals = data.map((d) => d.segments.reduce((a, s) => a + s.value, 0));
  const max = Math.max(1, ...totals);
  const label = data.map((d, i) => `${formatMonth(d.month)}: ${formatRupees(totals[i]!)}`).join('; ');
  if (totals.every((t) => t === 0)) {
    return <div className="bars-empty" style={{ height }}>No confirmed expenses in these months yet.</div>;
  }
  return (
    <div className="bars" role="img" aria-label={label} style={{ height }}>
      {data.map((d, i) => {
        const total = totals[i]!;
        const title = [`${formatMonth(d.month)} · ${formatRupees(total)}`, ...d.segments.filter((s) => s.value > 0).map((s) => `${s.label}: ${formatRupees(s.value)}`)].join('\n');
        const Col = onSelect ? 'button' : 'div';
        return (
          <Col key={d.month} className={`bar-col${onSelect ? ' bar-col-btn' : ''}`} title={title} {...(onSelect ? { type: 'button' as const, onClick: () => onSelect(d.month), 'aria-label': `Show ${formatMonth(d.month)}` } : {})}>
            <div className={`bar-stack${d.month === highlight ? ' current' : ''}`} style={{ height: `${(total / max) * 100}%` }}>
              {d.segments.filter((s) => s.value > 0).map((s) => (
                <div key={s.key} style={{ flex: s.value, background: s.color }} />
              ))}
            </div>
            <span className="bar-label">{formatMonthShort(d.month)}</span>
          </Col>
        );
      })}
    </div>
  );
}

/** Colours for expense types, shared by dashboard and reports. */
export const SOURCE_META = {
  RENT: { label: 'Room rent', color: 'var(--chart-1)' },
  SHARED: { label: 'Household bills', color: 'var(--chart-2)' },
  RENTOMOJO: { label: 'Rentomojo', color: 'var(--chart-3)' },
  EXTRA: { label: 'Extra expenses', color: 'var(--chart-4)' },
} as const;
export const SOURCES = ['RENT', 'SHARED', 'RENTOMOJO', 'EXTRA'] as const;

/** Category colours: six distinct chart hues from the active look, then softer repeats. */
export const shade = (i: number) => (i < 6 ? `var(--chart-${i + 1})` : `color-mix(in srgb, var(--chart-${(i % 6) + 1}) 55%, var(--c-surface-2))`);
