import { Environment, Lightformer, OrbitControls, PerformanceMonitor, RoundedBox, Sparkles } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { CHAMPION_INFO, type Champion, type ChampionKind } from './rules';

/**
 * Phase 8: the Champions arena. Every champion is built from code (no model files), so
 * the scene stays small and loads with the rest of the 3D chunk. Designs are original.
 */

export interface ArenaProps {
  champions: Champion[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  active: boolean;
}

/** Per-champion silhouette: bulk widens the frame, height stretches it. */
const BUILD: Record<ChampionKind, { bulk: number; height: number; metal: number; rough: number }> = {
  TITAN: { bulk: 1.28, height: 1.08, metal: 1, rough: 0.32 },
  PHANTOM: { bulk: 0.86, height: 1.02, metal: 0.7, rough: 0.45 },
  SOLARIS: { bulk: 1, height: 1, metal: 1, rough: 0.18 },
  VORTEX: { bulk: 0.96, height: 1.04, metal: 0.95, rough: 0.25 },
  INFERNO: { bulk: 1.08, height: 1, metal: 0.95, rough: 0.3 },
};

const SCORCH = new THREE.Color('#1a1512');

/** Cheap seeded random, so cracks stay in the same place between renders. */
function seeded(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

function hash(id: string) {
  let h = 7;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 2147483647;
  return h || 1;
}

/** Glowing fractures across the armour. Count follows the champion's cracks. */
function Cracks({ id, count, glow }: { id: string; count: number; glow: string }) {
  const lines = useMemo(() => {
    const r = seeded(hash(id));
    return Array.from({ length: 12 }, () => ({
      pos: [(r() - 0.5) * 0.5, 0.55 + r() * 1.2, 0.19 + r() * 0.02] as [number, number, number],
      rot: (r() - 0.5) * 2.4,
      len: 0.08 + r() * 0.16,
    }));
  }, [id]);
  return (
    <group>
      {lines.slice(0, count).map((l, i) => (
        <mesh key={i} position={l.pos} rotation={[0, 0, l.rot]}>
          <boxGeometry args={[l.len, 0.012, 0.01]} />
          <meshBasicMaterial color={glow} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

function Limb({ from, to, radius, material }: { from: [number, number, number]; to: [number, number, number]; radius: number; material: THREE.Material }) {
  const { pos, quat, len } = useMemo(() => {
    const a = new THREE.Vector3(...from); const b = new THREE.Vector3(...to);
    const d = b.clone().sub(a);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    return { pos: a.add(b).multiplyScalar(0.5), quat: q, len: d.length() };
  }, [from, to]);
  return (
    <mesh position={pos} quaternion={quat} material={material} castShadow>
      <capsuleGeometry args={[radius, Math.max(0.01, len - radius * 2), 6, 12]} />
    </mesh>
  );
}

function ChampionModel({ c, position, facing, selected, onSelect, quality }: {
  c: Champion; position: [number, number, number]; facing: number; selected: boolean;
  onSelect: (id: string | null) => void; quality: 'high' | 'low';
}) {
  const info = CHAMPION_INFO[c.kind];
  const b = BUILD[c.kind];
  const w = b.bulk;

  const armour = useMemo(() => {
    const col = new THREE.Color(info.color).lerp(SCORCH, (1 - c.armour) * 0.55);
    return new THREE.MeshPhysicalMaterial({
      color: col, metalness: b.metal, roughness: b.rough + (1 - c.armour) * 0.35,
      clearcoat: c.kind === 'PHANTOM' ? 0.2 : 0.8, clearcoatRoughness: 0.2,
      iridescence: c.kind === 'PHANTOM' ? 1 : 0, iridescenceIOR: 1.6,
    });
  }, [c.kind, c.armour, info.color, b.metal, b.rough]);
  const under = useMemo(() => new THREE.MeshStandardMaterial({ color: '#111418', metalness: 0.6, roughness: 0.6 }), []);
  const trim = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: c.kind === 'SOLARIS' ? '#fff1c1' : c.kind === 'PHANTOM' ? '#3a3f4a' : '#c9cfd6', metalness: 1, roughness: 0.15, clearcoat: 1,
  }), [c.kind]);
  const glow = useMemo(() => new THREE.MeshStandardMaterial({ color: info.glow, emissive: info.glow, emissiveIntensity: 2, toneMapped: false }), [info.glow]);
  useEffect(() => () => { armour.dispose(); under.dispose(); trim.dispose(); glow.dispose(); }, [armour, under, trim, glow]);

  const root = useRef<THREE.Group>(null);
  const pose = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const extra = useRef<THREE.Group>(null);
  const shield = useRef<THREE.MeshBasicMaterial>(null);
  const shieldMesh = useRef<THREE.Mesh>(null);
  const beam = useRef<THREE.MeshBasicMaterial>(null);
  const kneel = useRef(c.state === 'defeated' ? 1 : 0);
  const restoring = useRef(0);
  const wasDefeated = useRef(c.state === 'defeated');
  const phase = useMemo(() => (hash(c.id) % 100) / 16, [c.id]);

  // Defeated, then paid: play the restoration (light pillar, champion rises).
  useEffect(() => {
    if (wasDefeated.current && c.state !== 'defeated') restoring.current = 1;
    wasDefeated.current = c.state === 'defeated';
  }, [c.state]);

  useFrame((s, dt) => {
    const t = s.clock.elapsedTime + phase;
    const target = c.state === 'defeated' ? 1 : 0;
    const speed = target > kneel.current ? 2.2 : restoring.current > 0 ? 0.9 : 2;
    kneel.current += (target - kneel.current) * Math.min(1, dt * speed);
    const k = kneel.current;
    const hurt = c.state === 'critical' ? 1 : 0;

    if (pose.current) {
      pose.current.position.y = -0.42 * k + Math.sin(t * 1.3) * 0.012 * (1 - k);
      pose.current.rotation.x = 0.32 * k + hurt * 0.06;
      pose.current.rotation.z = Math.sin(t * 0.9) * 0.01 + hurt * Math.sin(t * 7) * 0.006;
    }
    if (torso.current) torso.current.scale.set(1 + Math.sin(t * 1.6) * 0.012, 1 + Math.sin(t * 1.6) * 0.018, 1 + Math.sin(t * 1.6) * 0.015);
    if (head.current) head.current.rotation.x = 0.45 * k + Math.sin(t * 0.7) * 0.03;
    if (armL.current) armL.current.rotation.z = -0.1 - Math.sin(t * 1.6) * 0.03 - 0.35 * k;
    if (armR.current) armR.current.rotation.z = 0.1 + Math.sin(t * 1.6) * 0.03 + 0.35 * k;

    // Energy drives every glow; Phantom phases, Inferno flickers.
    let e = 0.25 + c.energy * 2.2;
    if (c.kind === 'PHANTOM') e *= Math.sin(t * 3.1) > 0.93 ? 0.15 : 1;
    if (c.kind === 'INFERNO') e *= 0.8 + Math.random() * 0.4;
    if (c.kind === 'TITAN') e *= 0.85 + Math.sin(t * 1.1) * 0.15;
    glow.emissiveIntensity = c.state === 'defeated' ? 0.15 : e;

    if (extra.current) {
      if (c.kind === 'SOLARIS') extra.current.rotation.z += dt * 0.6;
      if (c.kind === 'VORTEX') extra.current.rotation.y += dt * 2.4;
      if (c.kind === 'PHANTOM') extra.current.rotation.x = 0.08 + Math.sin(t * 1.4) * 0.06;
    }
    if (shield.current && shieldMesh.current) {
      shield.current.opacity = c.shield * (0.16 + Math.sin(t * 2) * 0.04) + (selected ? 0.05 : 0);
      shieldMesh.current.rotation.y += dt * 0.25;
      shieldMesh.current.visible = c.shield > 0.02;
    }
    if (restoring.current > 0) restoring.current = Math.max(0, restoring.current - dt / 2.2);
    if (beam.current) beam.current.opacity = Math.sin(restoring.current * Math.PI) * 0.55;
    if (root.current) {
      const sc = selected ? 1.06 : 1;
      root.current.scale.lerp(new THREE.Vector3(sc, sc, sc), Math.min(1, dt * 6));
    }
  });

  const shoulderX = 0.36 * w;
  const H = b.height;
  return (
    <group ref={root} position={position} rotation={[0, facing, 0]}
      onClick={(e) => { e.stopPropagation(); onSelect(selected ? null : c.id); }}
      onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { document.body.style.cursor = ''; }}>
      <group scale={[1, H, 1]}>
        <group ref={pose}>
          {/* Legs */}
          {[-1, 1].map((sx) => (
            <group key={sx}>
              <Limb from={[sx * 0.14 * w, 0.92, 0]} to={[sx * 0.15 * w, 0.52, 0.02]} radius={0.095 * w} material={under} />
              <RoundedBox args={[0.2 * w, 0.26, 0.2]} radius={0.05} position={[sx * 0.15 * w, 0.72, 0.03]} material={armour} castShadow />
              <Limb from={[sx * 0.15 * w, 0.5, 0.02]} to={[sx * 0.15 * w, 0.12, 0]} radius={0.085 * w} material={armour} />
              <RoundedBox args={[0.1, 0.1, 0.06]} radius={0.02} position={[sx * 0.15 * w, 0.5, 0.11]} material={trim} />
              <RoundedBox args={[0.19 * w, 0.1, 0.32]} radius={0.04} position={[sx * 0.15 * w, 0.05, 0.05]} material={armour} castShadow />
            </group>
          ))}
          {/* Hips */}
          <RoundedBox args={[0.5 * w, 0.2, 0.3]} radius={0.06} position={[0, 0.98, 0]} material={under} castShadow />
          <RoundedBox args={[0.22 * w, 0.16, 0.06]} radius={0.03} position={[0, 0.98, 0.15]} material={armour} />

          <group ref={torso} position={[0, 1.36, 0]}>
            <RoundedBox args={[0.6 * w, 0.62, 0.34]} radius={0.1} material={under} castShadow />
            {/* Chest plate, abdominal plates and the energy reactor */}
            <RoundedBox args={[0.62 * w, 0.34, 0.12]} radius={0.06} position={[0, 0.12, 0.13]} material={armour} castShadow />
            {[0, 1, 2].map((i) => (
              <RoundedBox key={i} args={[0.3 * w, 0.07, 0.06]} radius={0.02} position={[0, -0.1 - i * 0.085, 0.16]} material={armour} />
            ))}
            <mesh position={[0, 0.12, 0.2]} rotation={[Math.PI / 2, 0, 0]} material={glow}>
              <cylinderGeometry args={[0.065, 0.065, 0.02, c.kind === 'VORTEX' ? 6 : 24]} />
            </mesh>
            <mesh position={[0, 0.12, 0.195]} rotation={[Math.PI / 2, 0, 0]} material={trim}>
              <torusGeometry args={[0.085, 0.014, 8, 24]} />
            </mesh>
            {/* Shoulders */}
            {[-1, 1].map((sx) => (
              <mesh key={sx} position={[sx * shoulderX, 0.25, 0]} scale={[1.15 * w, 0.8, 1]} material={armour} castShadow>
                <sphereGeometry args={[0.15, 18, 14]} />
              </mesh>
            ))}
            {c.kind === 'TITAN' && [-1, 1].map((sx) => (
              <RoundedBox key={sx} args={[0.18, 0.05, 0.3]} radius={0.02} position={[sx * shoulderX * 1.08, 0.36, 0]} rotation={[0, 0, sx * -0.35]} material={trim} />
            ))}
          </group>

          {/* Arms */}
          {[-1, 1].map((sx) => (
            <group key={sx} ref={sx < 0 ? armL : armR} position={[sx * shoulderX, 1.6, 0]}>
              <Limb from={[sx * 0.04, -0.04, 0]} to={[sx * 0.1, -0.36, 0.02]} radius={0.075 * w} material={under} />
              <Limb from={[sx * 0.1, -0.38, 0.02]} to={[sx * 0.12, -0.68, 0.08]} radius={0.08 * w} material={armour} />
              <RoundedBox args={[0.15 * w, 0.14, 0.15]} radius={0.04} position={[sx * 0.12, -0.76, 0.08]} material={c.kind === 'TITAN' ? trim : armour} castShadow />
              <mesh position={[sx * 0.12, -0.58, 0.16]} material={glow}>
                <boxGeometry args={[0.04, 0.12, 0.01]} />
              </mesh>
              {c.kind === 'VORTEX' && (
                <mesh position={[sx * 0.12, -0.55, 0.06]} rotation={[Math.PI / 2, 0, 0]} material={glow}>
                  <torusGeometry args={[0.12, 0.008, 6, 32]} />
                </mesh>
              )}
            </group>
          ))}

          {/* Head */}
          <group ref={head} position={[0, 1.78, 0]}>
            <Limb from={[0, -0.12, 0]} to={[0, 0, 0]} radius={0.06} material={under} />
            <mesh position={[0, 0.1, 0]} scale={[1, 1.18, 1.08]} material={armour} castShadow>
              <sphereGeometry args={[0.15, 24, 18]} />
            </mesh>
            <RoundedBox args={[0.22, 0.12, 0.08]} radius={0.03} position={[0, 0.03, 0.11]} material={trim} />
            <mesh position={[0, 0.12, 0.148]} material={glow}>
              <boxGeometry args={[c.kind === 'PHANTOM' ? 0.2 : 0.17, c.kind === 'PHANTOM' ? 0.018 : 0.035, 0.01]} />
            </mesh>
            {c.kind === 'VORTEX' && [-1, 1].map((sx) => (
              <RoundedBox key={sx} args={[0.03, 0.16, 0.12]} radius={0.01} position={[sx * 0.15, 0.16, -0.02]} rotation={[0.3, 0, sx * -0.2]} material={trim} />
            ))}
            {c.kind === 'TITAN' && <RoundedBox args={[0.05, 0.1, 0.26]} radius={0.02} position={[0, 0.27, 0]} material={trim} />}
            {c.kind === 'INFERNO' && [-1, 0, 1].map((i) => (
              <mesh key={i} position={[i * 0.07, 0.26, -0.03]} rotation={[-0.4, 0, i * -0.3]} material={glow}>
                <coneGeometry args={[0.025, 0.14, 6]} />
              </mesh>
            ))}
          </group>

          {/* Character pieces */}
          {c.kind === 'SOLARIS' && (
            <group position={[0, 1.9, -0.18]}>
              <group ref={extra}>
                <mesh material={glow}><torusGeometry args={[0.32, 0.012, 8, 64]} /></mesh>
                {Array.from({ length: 12 }, (_, i) => (
                  <mesh key={i} rotation={[0, 0, (i / 12) * Math.PI * 2]} position={[Math.cos((i / 12) * Math.PI * 2) * 0.4, Math.sin((i / 12) * Math.PI * 2) * 0.4, 0]} material={glow}>
                    <boxGeometry args={[0.1, 0.012, 0.005]} />
                  </mesh>
                ))}
              </group>
            </group>
          )}
          {c.kind === 'PHANTOM' && (
            <group ref={extra} position={[0, 1.62, -0.19]}>
              <mesh position={[0, -0.55, -0.04]} material={under}>
                <planeGeometry args={[0.6, 1.15, 1, 8]} />
              </mesh>
            </group>
          )}
          {c.kind === 'VORTEX' && (
            <group ref={extra} position={[0, 1.36, 0]}>
              <mesh rotation={[Math.PI / 2.3, 0, 0]} material={glow}><torusGeometry args={[0.55, 0.006, 6, 64]} /></mesh>
            </group>
          )}
          {c.kind === 'INFERNO' && quality === 'high' && c.state !== 'defeated' && (
            <>
              <Sparkles count={14} scale={[0.25, 0.5, 0.25]} size={4} speed={1.4} color="#ff7a2a" position={[-shoulderX, 1.85, 0]} />
              <Sparkles count={14} scale={[0.25, 0.5, 0.25]} size={4} speed={1.4} color="#ffb347" position={[shoulderX, 1.85, 0]} />
            </>
          )}
          <Cracks id={c.id} count={c.cracks} glow={c.state === 'ready' ? info.glow : '#ff6a2a'} />
        </group>
      </group>

      {/* Energy shield */}
      <mesh ref={shieldMesh} position={[0, 1.02 * H, 0]} scale={[1, 1.45, 1]}>
        <icosahedronGeometry args={[0.72 * Math.max(1, w * 0.92), 2]} />
        <meshBasicMaterial ref={shield} color={c.weakest ? '#ff8a3d' : info.glow} wireframe transparent opacity={0.15} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      {/* Energy ring at the feet: the arc shows how much energy is left */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[0.55, 0.6, 48, 1, 0, Math.max(0.05, c.energy) * Math.PI * 2]} />
        <meshBasicMaterial color={c.state === 'defeated' ? '#ef4444' : info.glow} toneMapped={false} transparent opacity={0.9} />
      </mesh>
      {selected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
          <ringGeometry args={[0.66, 0.7, 48]} />
          <meshBasicMaterial color="#e0a93f" toneMapped={false} />
        </mesh>
      )}
      {/* Restoration pillar */}
      <mesh position={[0, 2, 0]}>
        <cylinderGeometry args={[0.5, 0.7, 4, 24, 1, true]} />
        <meshBasicMaterial ref={beam} color={info.glow} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
      </mesh>
      {c.state === 'defeated' && quality === 'high' && (
        <Sparkles count={18} scale={[1, 1.2, 1]} size={3} speed={0.3} color="#ef4444" position={[0, 0.7, 0]} opacity={0.6} />
      )}
    </group>
  );
}

function Floor() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[6, 64]} />
        <meshStandardMaterial color="#0a0e0c" metalness={0.6} roughness={0.55} />
      </mesh>
      {[2.2, 3.4, 4.6].map((r) => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
          <ringGeometry args={[r, r + 0.015, 96]} />
          <meshBasicMaterial color="#2fb672" transparent opacity={0.35} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Stand the team on an arc that faces the camera. */
function arcPositions(n: number): { pos: [number, number, number]; facing: number }[] {
  if (n === 1) return [{ pos: [0, 0, 0], facing: 0 }];
  const spread = Math.min(Math.PI * 0.8, 0.5 * (n - 1));
  const r = Math.max(3.4, n * 0.75);
  return Array.from({ length: n }, (_, i) => {
    const a = -spread / 2 + (spread * i) / (n - 1);
    return { pos: [Math.sin(a) * r, 0, -(r - Math.cos(a) * r)], facing: -a * 0.5 };
  });
}

/** On narrow screens, step the camera back so the whole team fits. */
function FitCamera() {
  const { camera, size } = useThree();
  useEffect(() => {
    const k = Math.min(2, Math.max(1, 1.45 / (size.width / size.height)));
    camera.position.set(0, 1.9 + (k - 1) * 0.8, -0.9 + 7.5 * k);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height]);
  return null;
}

export default function ChampionArenaScene({ champions, selected, onSelect, active }: ArenaProps) {
  const [quality, setQuality] = useState<'high' | 'low'>(() => (window.innerWidth < 640 ? 'low' : 'high'));
  const spots = arcPositions(champions.length);
  return (
    <Canvas
      shadows={quality === 'high'}
      dpr={quality === 'high' ? [1, 1.5] : 1}
      frameloop={active ? 'always' : 'never'}
      camera={{ position: [0, 1.9, 6.6], fov: 38 }}
      gl={{ antialias: quality === 'high', powerPreference: 'high-performance' }}
      onPointerMissed={() => onSelect(null)}
    >
      <PerformanceMonitor onDecline={() => setQuality('low')} />
      <color attach="background" args={['#050806']} />
      <fog attach="fog" args={['#050806', 9, 18]} />
      <ambientLight intensity={0.18} />
      <spotLight position={[0, 7, 5]} angle={0.55} penumbra={0.8} intensity={60} color="#ffd9a0" castShadow
        shadow-mapSize-width={1024} shadow-mapSize-height={1024} shadow-bias={-0.0004} />
      <pointLight position={[-5, 3.5, -4]} intensity={10} color="#4da8ff" distance={12} />
      <pointLight position={[5, 3.5, -4]} intensity={10} color="#2fb672" distance={12} />
      <pointLight position={[0, 1.2, 4]} intensity={4} color="#e0a93f" />
      <Environment resolution={64}>
        <Lightformer form="rect" intensity={2.5} color="#e0a93f" position={[-4, 3, 4]} scale={[3, 5, 1]} />
        <Lightformer form="rect" intensity={2} color="#ffffff" position={[4, 4, 3]} scale={[3, 5, 1]} />
        <Lightformer form="ring" intensity={1.5} color="#4da8ff" position={[0, 2, -5]} scale={4} />
      </Environment>
      <FitCamera />
      <Floor />
      {champions.map((c, i) => (
        <ChampionModel key={c.id} c={c} position={spots[i]!.pos} facing={spots[i]!.facing}
          selected={selected === c.id} onSelect={onSelect} quality={quality} />
      ))}
      <Sparkles count={quality === 'high' ? 80 : 24} scale={[12, 5, 8]} size={2.5} speed={0.25} color="#e0a93f" position={[0, 2.5, -1]} opacity={0.7} />
      <OrbitControls target={[0, 1.05, -0.9]} enablePan={false} enableZoom={false} 
        minPolarAngle={Math.PI / 3.2} maxPolarAngle={Math.PI / 2.05} minAzimuthAngle={-Math.PI / 3} maxAzimuthAngle={Math.PI / 3}
        enableDamping dampingFactor={0.08} rotateSpeed={0.6} />
    </Canvas>
  );
}
