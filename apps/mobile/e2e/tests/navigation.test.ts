import { freshSignedIn } from '../screens/App';
import { TABS, TabBar } from '../screens/TabBar';

describe('Navigation', () => {
  before(freshSignedIn);

  for (const name of TABS) {
    it(`opens the ${name} tab`, async () => {
      await TabBar.open(name);
    });
  }
});
