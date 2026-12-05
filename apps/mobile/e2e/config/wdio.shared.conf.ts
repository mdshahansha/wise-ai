/** Shared WebdriverIO settings. Install deps first (see e2e/README.md); not part of the app bundle. */
export const shared = {
  runner: 'local',
  specs: ['../tests/**/*.test.ts'],
  maxInstances: 1,
  framework: 'mocha',
  mochaOpts: { timeout: 120_000 },
  reporters: ['spec'],
  port: 4723,
  logLevel: 'warn',
};
