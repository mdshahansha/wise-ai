import { el, fill, freshSignedIn, tap, tapFirst } from '../screens/App';

describe('Settle up', () => {
  before(freshSignedIn);

  it('suggests who pays whom', async () => {
    await tap('tab-payments');
    await el('settle-0').waitForDisplayed({ timeout: 15_000 });
  });

  it('records a payment; an admin payment is verified at once', async () => {
    await tap('btn-open-payment');
    await tapFirst('pay-to-');
    await fill('input-pay-amount', '250');
    await tap('btn-save-payment');
    await el('pay-message').waitForDisplayed({ timeout: 15_000 });
    expect(await el('pay-message').getText()).toContain('Payment recorded.');
    await browser.waitUntil(async () => (await el('screen-payments').getText()).includes('₹250.00'), { timeout: 15_000 });
  });
});
