export function currentYearMonth(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + delta;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

const fmt = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' });
const short = new Intl.DateTimeFormat('en-IN', { month: 'short' });

export function formatMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  return fmt.format(new Date(y, m - 1, 1));
}

export function formatMonthShort(ym: string): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  return short.format(new Date(y, m - 1, 1));
}
