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
/* op-sqlite is native. Under Jest, run the same SQL on Node's built-in SQLite (in memory). */
jest.mock('@op-engineering/op-sqlite', () => {
  const { DatabaseSync } = require('node:sqlite');
  return {
    openAsync: async () => {
      const db = new DatabaseSync(':memory:');
      return {
        execute: async (sql, params = []) => {
          const st = db.prepare(sql);
          if (/^\s*select/i.test(sql)) return { rows: st.all(...params), rowsAffected: 0 };
          const r = st.run(...params);
          return { rows: [], rowsAffected: Number(r.changes), insertId: Number(r.lastInsertRowid) };
        },
      };
    },
  };
});
jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {
    requestPermission: jest.fn(async () => ({ authorizationStatus: 1 })),
    createChannel: jest.fn(async (c) => c.id),
    displayNotification: jest.fn(async () => 'id'),
  },
  AndroidImportance: { DEFAULT: 3 },
  AuthorizationStatus: { DENIED: 0, AUTHORIZED: 1, PROVISIONAL: 2 },
}));
/* Firebase is native. By default behave like a build without the Firebase files. */
jest.mock('@react-native-firebase/messaging', () => ({
  getMessaging: jest.fn(() => { throw new Error('no app'); }), getToken: jest.fn(async () => 'fcm-token'), deleteToken: jest.fn(async () => undefined),
  onTokenRefresh: jest.fn(() => () => undefined), onNotificationOpenedApp: jest.fn(() => () => undefined), getInitialNotification: jest.fn(async () => null),
}));
jest.mock('react-native-haptic-feedback', () => ({ __esModule: true, default: { trigger: jest.fn() } }));
