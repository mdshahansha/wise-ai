import { el, fill, freshSignedIn, tap, tapFirst } from '../screens/App';

describe('Add a shared expense', () => {
  before(freshSignedIn);

  it('keeps Save disabled until the form is valid', async () => {
    await tap('tab-add');
    await el('screen-add').waitForDisplayed();
    expect(await el('btn-save-expense').isEnabled()).toBe(false);
    await fill('input-title', 'Wi-Fi December');
    await fill('input-amount', '12.345');
    await tapFirst('cat-');
    expect(await el('btn-save-expense').isEnabled()).toBe(false);
  });

  it('saves with an equal split and shows it in Expenses', async () => {
    await fill('input-amount', '1000');
    await tap('btn-save-expense');
    await el('screen-expenses').waitForDisplayed({ timeout: 15_000 });
    await browser.waitUntil(async () => (await el('expense-list').getText()).includes('Wi-Fi December'), { timeout: 15_000 });
    expect(await el('expense-list').getText()).toContain('₹1,000.00');
  });

  it('adds it to the household total on Home', async () => {
    await tap('tab-home');
    await browser.waitUntil(async () => (await el('home-hero').getText()).includes('₹3,000.00'), { timeout: 15_000, timeoutMsg: 'Home total did not update' });
  });
});
