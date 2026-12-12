import { formatRupees } from '@flatmate/financial-engine';
import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { canRender3d, useActive } from '../core/LedgerCore';
import { buildChampions, CHAMPION_INFO, DEMO_TEAM, stateLabel, type Champion, type ChampionInput } from './rules';

const Scene = lazy(() => import('./ChampionArenaScene'));

/** Flat fallback emblem: same champion colour and state, no WebGL needed. */
function Emblem({ c }: { c: Champion }) {
  const info = CHAMPION_INFO[c.kind];
  return (
    <svg viewBox="0 0 60 80" className={`champ-emblem is-${c.state}`} aria-hidden="true">
      <circle cx="30" cy="40" r="28" fill="none" stroke={info.glow} strokeOpacity={c.shield * 0.8 + 0.1} strokeDasharray="3 3" />
      <g transform={c.state === 'defeated' ? 'translate(0 12) rotate(14 30 60)' : undefined}>
        <ellipse cx="30" cy="20" rx="7" ry="8" fill={info.color} stroke={info.glow} strokeOpacity=".6" />
        <rect x="25" y="18" width="10" height="2.5" fill={info.glow} />
        <path d="M18 30 h24 l-3 22 h-18 z" fill={info.color} stroke={info.glow} strokeOpacity=".6" />
        <circle cx="30" cy="37" r="3" fill={info.glow} opacity={0.3 + c.energy * 0.7} />
        <path d="M22 52 l-2 22 M38 52 l2 22" stroke={info.color} strokeWidth="6" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export interface ArenaMember { id: string; name: string; owes: number }

/**
 * Phase 8: the Champions arena. "Demo" shows a fictional team (made-up names and numbers)
 * so every state can be tried, including defeat and restoration. "Live" maps what each
 * flatmate owes from the existing balances; live has no overdue-days data, so it never
 * shows defeat. Nothing here changes any money.
 */
export function ChampionArena({ live }: { live: ArenaMember[] }) {
  const [mode, setMode] = useState<'demo' | 'live'>('demo');
  const [paid, setPaid] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const active = useActive(ref);
  const can3d = useMemo(canRender3d, []);

  const inputs: ChampionInput[] = mode === 'demo'
    ? DEMO_TEAM.map((d) => (paid.has(d.id) ? { ...d, debt: 0, overdueDays: 0 } : d))
    : live.map((m) => ({ id: m.id, name: m.name, debt: Math.max(0, m.owes), overdueDays: 0 }));
  const champions = useMemo(() => buildChampions(inputs), [JSON.stringify(inputs)]);
  const pick = champions.find((c) => c.id === selected);

  return (
    <section className="card champ-arena" aria-labelledby="champ-title">
      <div className="card-head">
        <h2 id="champ-title" className="card-title">Champions arena</h2>
        <div className="segmented segmented-lg" role="radiogroup" aria-label="Arena data">
          {(['demo', 'live'] as const).map((m) => (
            <button key={m} role="radio" aria-checked={mode === m} onClick={() => { setMode(m); setSelected(null); }}>
              {m === 'demo' ? 'Demo team' : 'Our flat'}
            </button>
          ))}
        </div>
      </div>
      <div ref={ref} className="champ-stage">
        {can3d ? (
          <Suspense fallback={<div className="champ-loading">Summoning champions…</div>}>
            <Scene champions={champions} selected={selected} onSelect={setSelected} active={active} />
          </Suspense>
        ) : (
          <div className="champ-still">{champions.map((c) => <Emblem key={c.id} c={c} />)}</div>
        )}
        {pick && (
          <div className="champ-focus" aria-live="polite">
            <div className="hero-label">{CHAMPION_INFO[pick.kind].title} · {pick.name}</div>
            <strong>{stateLabel(pick.state)}</strong>
            <div className="champ-sub">{pick.debt > 0 ? `Owes ${formatRupees(pick.debt)}${pick.overdueDays ? ` · ${pick.overdueDays} days overdue` : ''}` : 'Nothing owed'}</div>
          </div>
        )}
        {can3d && <div className="champ-hint" aria-hidden>Drag to turn · tap a champion</div>}
      </div>
      <ul className="champ-roster" role="list">
        {champions.map((c) => {
          const info = CHAMPION_INFO[c.kind];
          return (
            <li key={c.id}>
              <button type="button" className={`champ-card is-${c.state}`} aria-pressed={selected === c.id}
                onClick={() => setSelected(selected === c.id ? null : c.id)} style={{ ['--champ' as string]: info.glow }}>
                <span className="champ-kind">{info.title}</span>
                <span className="champ-name">{c.name}{c.weakest ? ' · weakest shield' : ''}</span>
                <span className="champ-bar" aria-label={`Armour ${Math.round(c.armour * 100)}%`}><i style={{ width: `${c.armour * 100}%` }} /></span>
                <span className="champ-bar is-energy" aria-label={`Energy ${Math.round(c.energy * 100)}%`}><i style={{ width: `${c.energy * 100}%` }} /></span>
                <span className="champ-state">{stateLabel(c.state)}{c.debt > 0 ? ` · ${formatRupees(c.debt)}` : ''}</span>
              </button>
              {mode === 'demo' && c.debt > 0 && (
                <button type="button" className="btn btn-sm champ-pay" onClick={() => setPaid(new Set(paid).add(c.id))}>Pay up (demo)</button>
              )}
            </li>
          );
        })}
      </ul>
      {mode === 'demo' && paid.size > 0 && (
        <button type="button" className="btn btn-ghost btn-sm champ-reset" onClick={() => setPaid(new Set())}>Reset demo</button>
      )}
    </section>
  );
}
