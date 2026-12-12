import { isWeb } from '../helpers/selectors';
import { el, freshSignedIn, tap } from '../screens/App';

describe('Arabic and right-to-left', () => {
  before(freshSignedIn);

  it('switches to Arabic, restarts, and lays out right to left', async () => {
    await tap('tab-profile');
    await tap('language-ar');
    await tap('btn-restart');
    await el('screen-home').waitForDisplayed({ timeout: 30_000 });
    expect(await el('tab-home').getText()).toContain('الرئيسية');
    if (isWeb()) {
      const dir = await browser.execute(() => {
        const n = document.querySelector('[data-testid="screen-home"]');
        return n ? getComputedStyle(n).direction : 'missing';
      });
      expect(dir).toBe('rtl');
    }
  });

  it('switches back to English', async () => {
    await tap('tab-profile');
    await tap('language-en');
    await tap('btn-restart');
    await el('screen-home').waitForDisplayed({ timeout: 30_000 });
    // The tab bar shows labels in capitals, so compare without case.
    expect((await el('tab-home').getText()).toLowerCase()).toContain('home');
  });
});
