import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useThemeStore } from '../../theme/themeStore';
import { placeMembers, positionOf, RINGS, TILTS, type CoreFlow, type CoreMember } from './layout';

const Scene = lazy(() => import('./LedgerCoreScene'));

/**
 * Whether this device should get the live 3D core. Everyone else gets the still SVG core,
 * which shows the same members and flows.
 */
export function canRender3d(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  if (nav.connection?.saveData) return false;
  if ((nav.hardwareConcurrency ?? 4) < 4) return false;
  if (nav.deviceMemory !== undefined && nav.deviceMemory < 2) return false;
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

/** Renders the scene only while it is on screen and the tab is visible. */
export function useActive(ref: React.RefObject<HTMLElement>) {
  const [onScreen, setOnScreen] = useState(true);
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOnScreen(!!e?.isIntersecting));
    io.observe(el);
    const onVis = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, [ref]);
  return onScreen && visible;
}

/** Still core: same layout as the 3D scene, projected flat. Used as fallback and while the 3D chunk loads. */
export function StillCore({ members, flows, selected }: { members: CoreMember[]; flows: CoreFlow[]; selected: string | null }) {
  const placed = placeMembers(members);
  const pos = new Map(placed.map((p) => [p.id, positionOf(p)]));
  const S = 52;
  const pt = (id: string) => {
    const p = pos.get(id);
    return p ? { x: 160 + p[0] * S, y: 150 - p[1] * S + p[2] * 8 } : null;
  };
  return (
    <svg viewBox="0 0 320 300" className="still-core" aria-hidden="true">
      <defs>
        <radialGradient id="still-heart"><stop offset="0" stopColor="#4fd08f" /><stop offset=".55" stopColor="#1f5c3a" /><stop offset="1" stopColor="#0c110f" stopOpacity="0" /></radialGradient>
      </defs>
      {RINGS.map((r, i) => (
        <ellipse key={r} cx="160" cy="150" rx={r * S} ry={r * S * Math.abs(Math.sin(TILTS[i]! + 0.35))} fill="none" stroke="currentColor" strokeOpacity=".3" />
      ))}
      <circle cx="160" cy="150" r="60" fill="url(#still-heart)" />
      <polygon points="160,104 200,127 200,173 160,196 120,173 120,127" fill="none" stroke="#e0a93f" strokeOpacity=".45" />
      {flows.map((f) => {
        const a = pt(f.from); const b = pt(f.to);
        if (!a || !b) return null;
        const on = !selected || selected === f.from || selected === f.to;
        return <path key={`${f.from}-${f.to}`} d={`M${a.x},${a.y} Q${(a.x + b.x) / 2},${(a.y + b.y) / 2 - 50} ${b.x},${b.y}`} fill="none" stroke="#4da8ff" strokeOpacity={on ? 0.8 : 0.15} strokeWidth="1.5" />;
      })}
      {placed.map((p) => {
        const c = pt(p.id)!;
        const fill = p.net > 0 ? '#2fb672' : p.net < 0 ? '#f97316' : '#b9c6bd';
        return <circle key={p.id} cx={c.x} cy={c.y} r={p.size * S * (selected === p.id ? 1.3 : 1)} fill={fill} opacity={selected && selected !== p.id ? 0.35 : 1} />;
      })}
    </svg>
  );
}

export interface LedgerCoreProps {
  members: CoreMember[];
  flows: CoreFlow[];
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  className?: string;
}

/** The Ledger Core: live 3D when the device can afford it, otherwise the still core. */
export function LedgerCore({ members, flows, selected = null, onSelect = () => undefined, className }: LedgerCoreProps) {
  const ref = useRef<HTMLDivElement>(null);
  const active = useActive(ref);
  const dark = useThemeStore((s) => s.resolved) === 'dark';
  const live = useMemo(canRender3d, []);
  return (
    <div ref={ref} className={`ledger-core ${className ?? ''}`}>
      {live ? (
        <Suspense fallback={<StillCore members={members} flows={flows} selected={selected} />}>
          <Scene members={members} flows={flows} selected={selected} onSelect={onSelect} dark={dark} active={active} />
        </Suspense>
      ) : (
        <StillCore members={members} flows={flows} selected={selected} />
      )}
    </div>
  );
}
