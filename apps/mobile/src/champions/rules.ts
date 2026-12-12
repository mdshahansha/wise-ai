/**
 * Champions arena rules (phase 8). Display only: these turn numbers the app already has
 * (what a flatmate owes, how many days it is overdue) into how their champion looks.
 * Nothing here changes balances, splits or any other financial calculation.
 *
 * The same rules live in apps/web/src/components/champions/rules.ts; keep the two in step.
 */

export type ChampionKind = 'TITAN' | 'PHANTOM' | 'SOLARIS' | 'VORTEX' | 'INFERNO';
export const CHAMPION_ORDER: ChampionKind[] = ['TITAN', 'PHANTOM', 'SOLARIS', 'VORTEX', 'INFERNO'];

export const CHAMPION_INFO: Record<ChampionKind, { title: string; trait: string; color: string; glow: string }> = {
  TITAN: { title: 'Titan', trait: 'Strength and protection', color: '#8c96a0', glow: '#2fb672' },
  PHANTOM: { title: 'Phantom', trait: 'Stealth and adaptive armour', color: '#23272f', glow: '#9b7bff' },
  SOLARIS: { title: 'Solaris', trait: 'Radiant solar energy', color: '#c9962e', glow: '#ffd166' },
  VORTEX: { title: 'Vortex', trait: 'Advanced tech, electric energy', color: '#26364a', glow: '#4da8ff' },
  INFERNO: { title: 'Inferno', trait: 'Fire-forged crimson armour', color: '#8e1d1d', glow: '#ff6a2a' },
};

export interface ChampionInput {
  id: string;
  name: string;
  /** Amount this flatmate owes, in paise (as everywhere in the app); 0 or less means nothing owed. */
  debt: number;
  /** Days the oldest unpaid share is past due; 0 when nothing is overdue. */
  overdueDays: number;
}

export type ChampionState = 'ready' | 'damaged' | 'critical' | 'defeated';

export interface Champion extends ChampionInput {
  kind: ChampionKind;
  /** Armour integrity 0..1; 1 is untouched. */
  armour: number;
  /** Energy 0..1; drains with debt and with time overdue. */
  energy: number;
  /** Shield strength 0..1. */
  shield: number;
  /** Visible cracks, 0..12. */
  cracks: number;
  state: ChampionState;
  /** True for the champion with the largest debt (the weakest shield). */
  weakest: boolean;
}

/** Debt at which armour is fully broken: ₹12,000, in paise. */
export const ARMOUR_BREAK = 12_000_00;
/** Days overdue that count as severely overdue (defeated). */
export const DEFEAT_DAYS = 30;
const CRITICAL_DAYS = 14;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export function buildChampions(inputs: ChampionInput[]): Champion[] {
  const maxDebt = Math.max(0, ...inputs.map((i) => i.debt));
  const out = inputs.map((i, idx): Champion => {
    const debt = Math.max(0, i.debt);
    const overdue = debt > 0 ? Math.max(0, i.overdueDays) : 0;
    const armour = clamp01(1 - debt / ARMOUR_BREAK);
    const energy = clamp01(armour * (1 - Math.min(0.6, overdue / 50)));
    const state: ChampionState =
      debt === 0 ? 'ready'
        : overdue >= DEFEAT_DAYS ? 'defeated'
          : armour < 0.35 || overdue >= CRITICAL_DAYS ? 'critical'
            : 'damaged';
    return {
      ...i, debt, overdueDays: overdue,
      kind: CHAMPION_ORDER[idx % CHAMPION_ORDER.length]!,
      armour, energy,
      shield: state === 'defeated' ? 0 : energy,
      cracks: Math.round((1 - armour) * 12),
      state,
      weakest: false,
    };
  });
  if (maxDebt > 0) {
    const w = out.find((c) => c.debt === maxDebt)!;
    w.weakest = true;
    // The biggest debtor always has the weakest shield of the team.
    const others = out.filter((c) => c !== w).map((c) => c.shield);
    if (others.length) w.shield = Math.max(0, Math.min(w.shield, Math.min(...others) - 0.05));
  }
  return out;
}

export function stateLabel(s: ChampionState): string {
  return s === 'ready' ? 'Full power' : s === 'damaged' ? 'Armour damaged' : s === 'critical' ? 'Critical' : 'Defeated';
}

/** Fictional demo team for the dummy app. Names and numbers are made up. */
export const DEMO_TEAM: ChampionInput[] = [
  { id: 'demo-1', name: 'Aarav', debt: 0, overdueDays: 0 },
  { id: 'demo-2', name: 'Meera', debt: 2400_00, overdueDays: 3 },
  { id: 'demo-3', name: 'Kabir', debt: 0, overdueDays: 0 },
  { id: 'demo-4', name: 'Zoya', debt: 6800_00, overdueDays: 16 },
  { id: 'demo-5', name: 'Ishaan', debt: 11200_00, overdueDays: 41 },
];
