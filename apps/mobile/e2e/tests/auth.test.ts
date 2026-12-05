import { TEST_USER } from '../helpers/seed';
import { connectHost, el, fill, freshStart, signIn, tap } from '../screens/App';

describe('Host setup and sign-in', () => {
  before(freshStart);

  it('rejects an address that is not a web address', async () => {
    await el('screen-host').waitForDisplayed({ timeout: 30_000 });
    await fill('input-host', 'not a url');
    await tap('btn-connect');
    await el('host-error').waitForDisplayed();
  });

  it('connects to the host', connectHost);

  it('shows the host message for a wrong password', async () => {
    await fill('input-username', TEST_USER.username);
    await fill('input-password', 'wrong-password-123');
    await tap('btn-login');
    await el('login-error').waitForDisplayed();
    expect(await el('login-error').getText()).toContain('Incorrect username or password');
  });

  it('signs in and lands on Home', async () => {
    await signIn();
    await browser.waitUntil(async () => (await el('home-hero').getText()).includes('₹2,000.00'), { timeout: 15_000 });
  });

  it('signs out back to the sign-in screen', async () => {
    await tap('tab-profile');
    await tap('btn-logout');
    await el('screen-login').waitForDisplayed({ timeout: 15_000 });
  });
});
