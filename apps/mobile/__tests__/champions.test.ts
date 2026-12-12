import { buildChampions, DEMO_TEAM } from '../src/champions/rules';

describe('champion rules (mobile copy)', () => {
  it('matches the web rules on the demo team', () => {
    const team = buildChampions(DEMO_TEAM);
    expect(team.map((c) => c.state)).toEqual(['ready', 'damaged', 'ready', 'critical', 'defeated']);
    expect(team.find((c) => c.weakest)?.name).toBe('Ishaan');
  });
});
