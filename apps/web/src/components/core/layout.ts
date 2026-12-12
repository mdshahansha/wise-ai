/** Shared layout for the Ledger Core: used by the 3D scene and the still SVG fallback. */

export interface CoreMember { id: string; name: string; /** Net balance in paise: positive is owed money, negative owes. */ net: number }
export interface CoreFlow { from: string; to: string; amount: number }

export interface PlacedMember extends CoreMember {
  /** Orbit radius in scene units. */
  radius: number;
  /** Angle on the orbit, radians. */
  angle: number;
  /** Orbit tilt, radians, so orbits cross like a gyroscope instead of lying flat. */
  tilt: number;
  /** Body size in scene units, from 0.12 to 0.32 by share of the largest balance. */
  size: number;
}

const RINGS = [1.7, 2.15, 2.6];
const TILTS = [0.32, -0.22, 0.12];

export function placeMembers(members: CoreMember[]): PlacedMember[] {
  const biggest = Math.max(1, ...members.map((m) => Math.abs(m.net)));
  return members.map((m, i) => {
    const ring = i % RINGS.length;
    return {
      ...m,
      radius: RINGS[ring]!,
      tilt: TILTS[ring]!,
      angle: (i / Math.max(1, members.length)) * Math.PI * 2 + ring * 0.6,
      size: 0.12 + 0.2 * (Math.abs(m.net) / biggest),
    };
  });
}

/** Position of a member in scene space (x right, y up, z toward the viewer). */
export function positionOf(p: PlacedMember): [number, number, number] {
  const x = Math.cos(p.angle) * p.radius;
  const zFlat = Math.sin(p.angle) * p.radius;
  return [x, Math.sin(p.tilt) * zFlat, Math.cos(p.tilt) * zFlat];
}

export { RINGS, TILTS };
