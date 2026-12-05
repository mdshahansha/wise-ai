const long = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const short = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' });

export function formatMonthName(ym: string, brief = false): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  return (brief ? short : long).format(new Date(Date.UTC(y, m - 1, 1)));
}

const NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** Months mentioned in plain words: "this month", "last month", "November", "nov 2026", "2026-11". In order of mention. */
export function monthsIn(text: string, today: string): string[] {
  const t = text.toLowerCase();
  const [ty, tm] = today.slice(0, 7).split('-').map(Number) as [number, number];
  const found: { at: number; ym: string }[] = [];
  const ym = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;
  const prev = (k: number) => { const i = ty * 12 + tm - 1 - k; return ym(Math.floor(i / 12), (i % 12) + 1); };
  for (const m of t.matchAll(/\b(20\d\d)-(0[1-9]|1[0-2])\b/g)) found.push({ at: m.index!, ym: `${m[1]}-${m[2]}` });
  for (const m of t.matchAll(/\bthis month\b/g)) found.push({ at: m.index!, ym: prev(0) });
  for (const m of t.matchAll(/\b(last|previous) month\b/g)) found.push({ at: m.index!, ym: prev(1) });
  for (const m of t.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?(?:\s+(20\d\d))?\b/g)) {
    const idx = NAMES.findIndex((n) => n.startsWith(m[1]!.slice(0, 3)));
    if (idx < 0) continue;
    // "may" is also a verb; only take it with a year.
    if (m[1] === 'may' && !m[2]) continue;
    const y = m[2] ? Number(m[2]) : idx + 1 > tm ? ty - 1 : ty; // a bare month means its latest occurrence
    found.push({ at: m.index!, ym: ym(y, idx + 1) });
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.ym).filter((v, i, a) => a.indexOf(v) === i);
}
