import { el, fill, freshSignedIn, tap } from '../screens/App';

describe('Groups', () => {
  before(freshSignedIn);

  it('creates a group with chosen flatmates and adds an expense to it', async () => {
    await tap('tab-profile');
    await tap('btn-open-groups');
    await tap('btn-new-group');
    await fill('input-group-name', 'Goa Trip');
    await tap('group-kind-TRIP');
    const people = $$('[data-testid^="group-people-"]');
    await browser.waitUntil(async () => (await people.length) > 0, { timeout: 15_000 });
    await people[0]!.click();
    await tap('btn-create-group');
    await el('screen-group').waitForDisplayed({ timeout: 15_000 });
    await tap('btn-group-expense');
    await fill('input-group-title', 'Villa');
    await fill('input-group-amount', '900');
    await tap('btn-save-group-expense');
    await browser.waitUntil(async () => (await el('screen-group').getText()).includes('₹900.00'), { timeout: 15_000 });
  });
});
