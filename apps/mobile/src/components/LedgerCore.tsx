import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Path, Polygon, RadialGradient, Stop } from 'react-native-svg';
import { haptics } from '../feedback/haptics';
import { EASE, useReducedMotion } from '../theme/motion';

/**
 * 2.5D Ledger Core for phones (react-native-svg). Same layout as the web 3D core:
 * the core in the middle, each flatmate on a tilted orbit sized by balance (emerald when
 * owed, orange when owing), open settlements as electric-blue arcs.
 * Drag sideways to turn the system; tap a body to select it. Static between gestures, so
 * it costs nothing while you read the screen.
 */

export interface CoreMember { id: string; name: string; net: number }
export interface CoreFlow { from: string; to: string; amount: number }

const RINGS = [1.7, 2.15, 2.6];
const TILTS = [0.32, -0.22, 0.12];
const C = { emerald: '#2FB672', deep: '#1F5C3A', gold: '#E0A93F', energy: '#4DA8FF', owe: '#F97316', even: '#B9C6BD' };

function place(members: CoreMember[], turn: number) {
  const biggest = Math.max(1, ...members.map((m) => Math.abs(m.net)));
  return members.map((m, i) => {
    const ring = i % RINGS.length;
    const r = RINGS[ring]!;
    const tilt = TILTS[ring]! + 0.35;
    const a = (i / Math.max(1, members.length)) * Math.PI * 2 + ring * 0.6 + turn;
    // Flat projection of a tilted orbit; z decides draw order and size.
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    return { ...m, x, y: z * Math.sin(tilt), z, size: 0.12 + 0.2 * (Math.abs(m.net) / biggest) };
  });
}

export function LedgerCore({ members, flows, selected = null, onSelect, size = 300, assemble = false, testID }: {
  members: CoreMember[]; flows: CoreFlow[]; selected?: string | null; onSelect?: (id: string | null) => void;
  size?: number; assemble?: boolean; testID?: string;
}) {
  const reduce = useReducedMotion();
  const [turn, setTurn] = useState(0);
  const start = useRef(0);
  const intro = useRef(new Animated.Value(assemble ? 0 : 1)).current;

  useEffect(() => {
    if (!assemble) return;
    Animated.timing(intro, { toValue: 1, duration: reduce ? 120 : 1200, easing: EASE, useNativeDriver: true }).start();
  }, [assemble, intro, reduce]);

  const pan = useMemo(() => PanResponder.create({
    // Only claim clearly horizontal drags, so vertical scrolling keeps working.
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderGrant: () => { start.current = turnRef.current; },
    onPanResponderMove: (_, g) => setTurn(start.current + g.dx * 0.01),
  }), []);
  const turnRef = useRef(turn);
  turnRef.current = turn;

  const S = 46;
  const cx = 160;
  const cy = 150;
  const placed = place(members, turn);
  const pt = new Map(placed.map((p) => [p.id, { x: cx + p.x * S, y: cy - p.y * S }]));
  const front = [...placed].sort((a, b) => a.z - b.z);

  return (
    <Animated.View testID={testID} {...pan.panHandlers} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[{ width: size, height: size * 0.94, opacity: intro,
        transform: reduce ? [] : [{ scale: intro.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) }] }]}>
      <Svg width="100%" height="100%" viewBox="0 0 320 300">
        <Defs>
          <RadialGradient id="heart" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#7FE3B0" />
            <Stop offset="0.45" stopColor={C.emerald} />
            <Stop offset="0.8" stopColor={C.deep} stopOpacity="0.6" />
            <Stop offset="1" stopColor={C.deep} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="halo" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={C.emerald} stopOpacity="0.22" />
            <Stop offset="1" stopColor={C.emerald} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx={cx} cy={cy} r={95} fill="url(#halo)" />
        {RINGS.map((r, i) => (
          <Ellipse key={r} cx={cx} cy={cy} rx={r * S} ry={r * S * Math.abs(Math.sin(TILTS[i]! + 0.35))} fill="none" stroke="#93A199" strokeOpacity={0.3} />
        ))}
        {/* Bodies behind the core first, then the core, then bodies in front. */}
        {front.filter((p) => p.z < 0).map((p) => <Body key={p.id} p={p} at={pt.get(p.id)!} S={S} selected={selected} onSelect={onSelect} />)}
        <Circle cx={cx} cy={cy} r={42} fill="url(#heart)" />
        <Polygon points={`${cx},${cy - 40} ${cx + 35},${cy - 20} ${cx + 35},${cy + 20} ${cx},${cy + 40} ${cx - 35},${cy + 20} ${cx - 35},${cy - 20}`}
          fill="#3C8A62" fillOpacity={0.35} stroke={C.gold} strokeOpacity={0.55} />
        <Polygon points={`${cx},${cy - 52} ${cx + 45},${cy - 26} ${cx + 45},${cy + 26} ${cx},${cy + 52} ${cx - 45},${cy + 26} ${cx - 45},${cy - 26}`}
          fill="none" stroke={C.gold} strokeOpacity={0.25} strokeDasharray="3 4" />
        {flows.map((f) => {
          const a = pt.get(f.from); const b = pt.get(f.to);
          if (!a || !b) return null;
          const on = !selected || selected === f.from || selected === f.to;
          return <Path key={`${f.from}-${f.to}`} d={`M${a.x},${a.y} Q${(a.x + b.x) / 2},${(a.y + b.y) / 2 - 48} ${b.x},${b.y}`}
            fill="none" stroke={C.energy} strokeOpacity={on ? 0.85 : 0.15} strokeWidth={selected && on ? 2.2 : 1.4} />;
        })}
        {front.filter((p) => p.z >= 0).map((p) => <Body key={p.id} p={p} at={pt.get(p.id)!} S={S} selected={selected} onSelect={onSelect} />)}
      </Svg>
    </Animated.View>
  );
}

function Body({ p, at, S, selected, onSelect }: {
  p: CoreMember & { z: number; size: number }; at: { x: number; y: number }; S: number;
  selected: string | null; onSelect?: (id: string | null) => void;
}) {
  const fill = p.net > 0 ? C.emerald : p.net < 0 ? C.owe : C.even;
  const depth = 0.85 + (p.z / 2.6) * 0.15;
  const r = p.size * S * depth * (selected === p.id ? 1.3 : 1);
  return (
    <G onPress={onSelect ? () => { haptics.select(); onSelect(selected === p.id ? null : p.id); } : undefined}>
      <Circle cx={at.x} cy={at.y} r={r + 6} fill={fill} fillOpacity={selected === p.id ? 0.25 : 0.12} />
      <Circle cx={at.x} cy={at.y} r={r} fill={fill} opacity={selected && selected !== p.id ? 0.35 : 1} />
    </G>
  );
}

