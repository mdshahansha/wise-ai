import { describe, expect, it } from 'vitest';
import { buildChampions, DEMO_TEAM } from '../src/components/champions/rules';

describe('champion rules', () => {
  it('gives each flatmate a champion in a fixed order', () => {
    expect(buildChampions(DEMO_TEAM).map((c) => c.kind)).toEqual(['TITAN', 'PHANTOM', 'SOLARIS', 'VORTEX', 'INFERNO']);
  });

  it('keeps full armour when nothing is owed', () => {
    const [c] = buildChampions([{ id: 'a', name: 'A', debt: 0, overdueDays: 9 }]);
    expect(c).toMatchObject({ armour: 1, energy: 1, cracks: 0, state: 'ready', weakest: false });
  });

  it('cracks more and loses energy as debt grows', () => {
    const [lo, hi] = buildChampions([
      { id: 'a', name: 'A', debt: 1000_00, overdueDays: 0 },
      { id: 'b', name: 'B', debt: 8000_00, overdueDays: 0 },
    ]);
    expect(hi!.cracks).toBeGreaterThan(lo!.cracks);
    expect(hi!.energy).toBeLessThan(lo!.energy);
  });

  it('gives the biggest debtor the weakest shield', () => {
    const team = buildChampions(DEMO_TEAM.map((d) => ({ ...d, overdueDays: 0 })));
    const weakest = team.find((c) => c.weakest)!;
    expect(weakest.name).toBe('Ishaan');
    for (const c of team) if (c !== weakest) expect(weakest.shield).toBeLessThan(c.shield);
  });

  it('is defeated when severely overdue and restored once paid', () => {
    const [down] = buildChampions([{ id: 'a', name: 'A', debt: 500_00, overdueDays: 30 }]);
    expect(down).toMatchObject({ state: 'defeated', shield: 0 });
    const [up] = buildChampions([{ id: 'a', name: 'A', debt: 0, overdueDays: 30 }]);
    expect(up!.state).toBe('ready');
  });
});
