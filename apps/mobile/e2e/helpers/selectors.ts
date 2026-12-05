/** testID → Appium selector. React Native exposes testID as resource-id (Android) and accessibility id (iOS). */
export const byTestId = (id: string) => `~${id}`;
