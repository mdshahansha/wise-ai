/* eslint-env jest */
/* Native modules are not available under Jest; use the libraries' official mocks. */
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('react-native-keychain', () => {
  const vault = new Map();
  return {
    ACCESSIBLE: { AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AfterFirstUnlockThisDeviceOnly' },
    getGenericPassword: jest.fn(async ({ service }) => (vault.has(service) ? { username: 'device', password: vault.get(service), service } : false)),
    setGenericPassword: jest.fn(async (_u, p, { service }) => { vault.set(service, p); return { service }; }),
  };
});
jest.mock('react-native-mmkv', () => {
  const data = new Map();
  return {
    createMMKV: () => ({
      getString: (k) => data.get(k),
      set: (k, v) => data.set(k, v),
      remove: (k) => data.delete(k),
      clearAll: () => data.clear(),
    }),
  };
});
jest.mock('react-native-restart', () => ({ restart: jest.fn() }));
