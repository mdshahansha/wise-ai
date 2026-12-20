import { el, fill, freshSignedIn, tap, tapFirst } from '../screens/App';

describe('Payments', () => {
  before(freshSignedIn);

  it('records a payment; it waits for the receiver', async () => {
    await tap('tab-payments');
    await tap('btn-open-payment');
    await tapFirst('pay-to-');
    await fill('input-pay-amount', '250');
    await tap('btn-save-payment');
    await el('pay-message').waitForDisplayed({ timeout: 15_000 });
    expect(await el('pay-message').getText()).toContain('Waiting for the receiver');
    await browser.waitUntil(async () => (await el('screen-payments').getText()).includes('₹250.00'), { timeout: 15_000 });
  });
});
