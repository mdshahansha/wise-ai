import { TABS, TabBar } from '../screens/TabBar';

describe('Phase 1: app launch and navigation', () => {
  it('launches on Home', async () => {
    await TabBar.screen('home').waitForDisplayed({ timeout: 30_000 });
  });

  for (const name of TABS) {
    it(`opens the ${name} tab`, async () => {
      await TabBar.open(name);
    });
  }
});
