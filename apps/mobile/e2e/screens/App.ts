import { byTestId, byTestIdPrefix, isWeb } from '../helpers/selectors';
import { TEST_USER } from '../helpers/seed';

export const el = (id: string) => $(byTestId(id));

/** Type into a field, replacing what is there. */
export async function fill(id: string, value: string) {
  const f = el(id);
  await f.waitForDisplayed({ timeout: 15_000 });
  await f.clearValue();
  await f.setValue(value);
}

export async function tap(id: string) {
  const b = el(id);
  await b.waitForEnabled({ timeout: 15_000 });
  await b.click();
}

/** First element whose testID starts with a prefix (chips such as `cat-<id>`). */
export async function tapFirst(prefix: string) {
  const first = $$(byTestIdPrefix(prefix))[0];
  await first.waitForDisplayed({ timeout: 15_000, timeoutMsg: `Nothing with testID starting ${prefix}` });
  await first.click();
}

/** Fresh start: web clears this browser's saved app data; native relies on a fresh install per run. */
export async function freshStart() {
  if (isWeb()) {
    await browser.url('/');
    await browser.execute(() => localStorage.clear());
    await browser.url('/');
  }
}

export async function connectHost() {
  await el('screen-host').waitForDisplayed({ timeout: 30_000 });
  await fill('input-host', process.env.E2E_HOST_URL ?? '');
  await tap('btn-connect');
  await el('screen-login').waitForDisplayed({ timeout: 15_000 });
}

export async function signIn(user = TEST_USER) {
  await fill('input-username', user.username);
  await fill('input-password', user.password);
  await tap('btn-login');
  await el('screen-home').waitForDisplayed({ timeout: 20_000 });
}

export async function freshSignedIn() {
  await freshStart();
  await connectHost();
  await signIn();
}
