/**
 * testID to selector. Native: React Native exposes testID as accessibility id (iOS) and
 * resource-id/content-desc (Android), so `~id` works on both. Web preview: react-native-web
 * renders testID as data-testid.
 */
export const isWeb = () => process.env.E2E_TARGET === 'web';
export const byTestId = (id: string) => (isWeb() ? `[data-testid="${id}"]` : `~${id}`);

/** Elements whose testID starts with a prefix. */
export const byTestIdPrefix = (prefix: string) =>
  isWeb() ? `[data-testid^="${prefix}"]`
    : driver.isAndroid ? `android=new UiSelector().resourceIdMatches("^${prefix}.*")`
    : `-ios predicate string:name BEGINSWITH "${prefix}"`;
