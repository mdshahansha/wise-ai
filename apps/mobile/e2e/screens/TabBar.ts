import { byTestId } from '../helpers/selectors';

export const TABS = ['home', 'expenses', 'add', 'payments', 'profile'] as const;
export type TabName = (typeof TABS)[number];

export const TabBar = {
  tab: (name: TabName) => $(byTestId(`tab-${name}`)),
  screen: (name: TabName) => $(byTestId(`screen-${name}`)),
  async open(name: TabName) {
    await this.tab(name).click();
    await this.screen(name).waitForDisplayed({ timeout: 10_000 });
  },
};
