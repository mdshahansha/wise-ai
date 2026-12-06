# FlatMate mobile E2E (Appium 2)

Phase 1 sets up the structure and a navigation smoke test. Later phases add
`authentication`, `dashboard`, `expenses`, `payments`, `rentomojo`, `rtl` and `offline-sync` tests.

## Setup (once)

```bash
cd apps/mobile/e2e
npm install --save-dev appium @wdio/cli @wdio/local-runner @wdio/mocha-framework @wdio/spec-reporter webdriverio typescript ts-node
npx appium driver install uiautomator2
npx appium driver install xcuitest
```

## Run

1. Build a debug app (`npm run android` or `npm run ios` in `apps/mobile`) and start an emulator or simulator.
2. In one terminal run `npx appium`.
3. In another run `npm run test:android` or `npm run test:ios`.

Selectors use React Native `testID`s (`tab-home`, `screen-home`, …), never visible text, so tests work in every language.

## Run on the web preview (no emulator needed)

```bash
cd apps/mobile/e2e
npm install
npm run test:web
```

Starts a throwaway FlatMate host and the react-native-web preview, seeds test data, runs every spec
in headless Chrome, then stops both. Set `E2E_HEADED=1` to watch. Native modules use browser stand-ins,
so this complements the Android and iOS runs; it does not replace them.

Native runs need `E2E_HOST_URL` set to a test host the device can reach.
