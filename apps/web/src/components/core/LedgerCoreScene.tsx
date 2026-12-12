import { Environment, Lightformer, PerformanceMonitor, QuadraticBezierLine, Sparkles } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { placeMembers, positionOf, RINGS, TILTS, type CoreFlow, type CoreMember, type PlacedMember } from './layout';

export interface SceneProps {
  members: CoreMember[];
  flows: CoreFlow[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Light or dark palette. */
  dark: boolean;
  /** Stop rendering when the scene is off-screen or the tab is hidden. */
  active: boolean;
}

const C = {
  emerald: '#2fb672',
  emeraldDeep: '#1f5c3a',
  gold: '#e0a93f',
  energy: '#4da8ff',
  owe: '#f97316',
};

/** The core: dark emerald metal, a gold lattice shell and a glowing heart. */
function Core({ calm }: { calm: boolean }) {
  const shell = useRef<THREE.Mesh>(null);
  const heart = useRef<THREE.MeshStandardMaterial>(null);
  useFrame((state, dt) => {
    if (shell.current) shell.current.rotation.y -= dt * 0.08;
    if (heart.current) heart.current.emissiveIntensity = (calm ? 0.6 : 1.1) + Math.sin(state.clock.elapsedTime * 1.4) * 0.15;
  });
  return (
    <group>
      {/* Metal plates with open seams, so the heart's light leaks through. */}
      <mesh>
        <icosahedronGeometry args={[0.8, 0]} />
        <meshStandardMaterial color="#3c8a62" metalness={0.95} roughness={0.22} flatShading transparent opacity={0.82} />
      </mesh>
      <mesh>
        <sphereGeometry args={[1.25, 32, 32]} />
        <meshBasicMaterial color={C.emerald} transparent opacity={0.07} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.5, 32, 32]} />
        <meshStandardMaterial ref={heart} color={C.emerald} emissive={C.emerald} emissiveIntensity={1} toneMapped={false} />
      </mesh>
      <mesh ref={shell}>
        <icosahedronGeometry args={[1.1, 1]} />
        <meshBasicMaterial color={C.gold} wireframe transparent opacity={0.28} />
      </mesh>
    </group>
  );
}

function Rings({ dark }: { dark: boolean }) {
  return (
    <>
      {RINGS.map((r, i) => (
        <mesh key={r} rotation={[Math.PI / 2 - TILTS[i]!, 0, 0]}>
          <torusGeometry args={[r, 0.006, 8, 160]} />
          <meshBasicMaterial color={dark ? '#93a199' : '#4f5c55'} transparent opacity={0.35} />
        </mesh>
      ))}
    </>
  );
}

function Body({ p, selected, dimmed, onSelect }: { p: PlacedMember; selected: boolean; dimmed: boolean; onSelect: (id: string) => void }) {
  const ref = useRef<THREE.Mesh>(null);
  const [hover, setHover] = useState(false);
  const color = p.net > 0 ? C.emerald : p.net < 0 ? C.owe : '#b9c6bd';
  useFrame((_, dt) => {
    if (!ref.current) return;
    const target = selected || hover ? 1.35 : 1;
    ref.current.scale.lerp(new THREE.Vector3(target, target, target), Math.min(1, dt * 8));
  });
  return (
    <mesh
      ref={ref}
      position={positionOf(p)}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { setHover(false); document.body.style.cursor = ''; }}
      onClick={(e) => { e.stopPropagation(); onSelect(p.id); }}
    >
      <sphereGeometry args={[p.size, 24, 24]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={selected || hover ? 1.4 : 0.55}
        metalness={0.6} roughness={0.3} transparent opacity={dimmed ? 0.35 : 1} toneMapped={false} />
    </mesh>
  );
}

/** Debt as light: an arc from the member who owes to the member who is owed, with a pulse travelling along it. */
function Flow({ from, to, highlight, dimmed }: { from: [number, number, number]; to: [number, number, number]; highlight: boolean; dimmed: boolean }) {
  const pulse = useRef<THREE.Mesh>(null);
  const mid = useMemo<[number, number, number]>(() => [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + 0.9, (from[2] + to[2]) / 2], [from, to]);
  const curve = useMemo(() => new THREE.QuadraticBezierCurve3(new THREE.Vector3(...from), new THREE.Vector3(...mid), new THREE.Vector3(...to)), [from, mid, to]);
  const offset = useMemo(() => Math.random(), []);
  useFrame((state) => {
    if (!pulse.current) return;
    const t = (state.clock.elapsedTime * 0.25 + offset) % 1;
    pulse.current.position.copy(curve.getPoint(t));
  });
  return (
    <>
      <QuadraticBezierLine start={from} end={to} mid={mid} color={C.energy} lineWidth={highlight ? 2.2 : 1.1}
        transparent opacity={dimmed ? 0.12 : highlight ? 0.95 : 0.5} />
      {!dimmed && (
        <mesh ref={pulse}>
          <sphereGeometry args={[0.045, 12, 12]} />
          <meshBasicMaterial color={C.energy} toneMapped={false} />
        </mesh>
      )}
    </>
  );
}

/** Whole system: slow drift, tilts toward the pointer, horizontal drag to turn it. */
function System({ members, flows, selected, onSelect, dark }: Omit<SceneProps, 'active'>) {
  const group = useRef<THREE.Group>(null);
  const drag = useRef<{ x: number; spin: number } | null>(null);
  const spin = useRef(0);
  const { gl } = useThree();
  const placed = useMemo(() => placeMembers(members), [members]);
  const pos = useMemo(() => new Map(placed.map((p) => [p.id, positionOf(p)])), [placed]);

  useEffect(() => {
    const el = gl.domElement;
    const down = (e: PointerEvent) => { drag.current = { x: e.clientX, spin: spin.current }; };
    const move = (e: PointerEvent) => { if (drag.current) spin.current = drag.current.spin + (e.clientX - drag.current.x) * 0.008; };
    const up = () => { drag.current = null; };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { el.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, [gl]);

  useFrame((state, dt) => {
    const g = group.current;
    if (!g) return;
    if (!drag.current) spin.current += dt * 0.06;
    const k = Math.min(1, dt * 3);
    g.rotation.y += (spin.current + state.pointer.x * 0.25 - g.rotation.y) * k;
    g.rotation.x += (0.18 - state.pointer.y * 0.12 - g.rotation.x) * k;
  });

  const calm = flows.length === 0;
  return (
    <group ref={group}>
      <Core calm={calm} />
      <Rings dark={dark} />
      {placed.map((p) => (
        <Body key={p.id} p={p} selected={selected === p.id} dimmed={!!selected && selected !== p.id} onSelect={onSelect} />
      ))}
      {flows.map((f) => {
        const a = pos.get(f.from);
        const b = pos.get(f.to);
        if (!a || !b) return null;
        const involved = !selected || selected === f.from || selected === f.to;
        return <Flow key={`${f.from}-${f.to}`} from={a} to={b} highlight={!!selected && involved} dimmed={!involved} />;
      })}
    </group>
  );
}

export default function LedgerCoreScene(props: SceneProps) {
  const [embers, setEmbers] = useState(40);
  return (
    <Canvas
      dpr={[1, 1.5]}
      frameloop={props.active ? 'always' : 'never'}
      camera={{ position: [0, 0.6, 6.4], fov: 42 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
      onPointerMissed={() => props.onSelect(null)}
      style={{ touchAction: 'pan-y' }}
      aria-hidden="true"
    >
      <PerformanceMonitor onDecline={() => setEmbers(12)} />
      {/* Torchlight from both upper corners, cold rim light from behind. */}
      <ambientLight intensity={props.dark ? 0.15 : 0.5} />
      <pointLight position={[-4, 3, 2]} intensity={28} color={C.gold} distance={14} />
      <pointLight position={[4, 3, 2]} intensity={28} color={C.gold} distance={14} />
      <directionalLight position={[0, 1, -5]} intensity={1.6} color={C.energy} />
      <Environment resolution={64}>
        <Lightformer form="rect" intensity={2} color={C.gold} position={[-3, 2, 3]} scale={[2, 4, 1]} />
        <Lightformer form="rect" intensity={2} color={C.gold} position={[3, 2, 3]} scale={[2, 4, 1]} />
        <Lightformer form="ring" intensity={1.5} color={C.energy} position={[0, 0, -4]} scale={3} />
      </Environment>
      <System {...props} />
      <Sparkles count={embers} scale={[8, 5, 4]} size={2.2} speed={0.25} color={C.gold} opacity={0.6} />
    </Canvas>
  );
}
