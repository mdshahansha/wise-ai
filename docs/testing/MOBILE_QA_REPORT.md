# FlatMate mobile app: QA report (Phase 7)

Date: 2026-12-05 · Branch: `feature/mobile-foundation` · App: React Native 0.88.1 CLI (`apps/mobile`)

## Summary

| Check | Result | How |
|---|---|---|
| TypeScript (strict), app | Pass | `npx tsc --noEmit` |
| TypeScript, e2e specs | Pass | `cd e2e && npm run typecheck` |
| ESLint | Pass, 0 warnings | `npx eslint .` |
| Jest unit and integration | **37 passed, 0 failed** | `npm test` |
| End-to-end, web preview in Chrome | **17 passed, 0 failed** (5 spec files) | `cd e2e && npm run test:web` |
| End-to-end, Android (Appium UiAutomator2) | **Not run** | No Android SDK or emulator on this machine |
| End-to-end, iOS (Appium XCUITest) | **Not run** | `pod install` fails downloading MMKV; no iOS simulator runtime |
| Android and iOS builds | **Not run** | Same toolchain gaps |

Nothing in this report was run on a phone, emulator or simulator.

## What the web end-to-end run covers

The same WebdriverIO specs run against the react-native-web preview. The run starts its own FlatMate
host on a throwaway database, seeds test data through the host API, starts its own preview, and removes
both afterwards. It never touches the real flat database.

| Spec | Checks |
|---|---|
| `auth.test.ts` | Invalid host address rejected; connects; wrong password shows the host's message; signs in to Home with the seeded total; signs out |
| `navigation.test.ts` | All five tabs open |
| `expense.test.ts` | Save stays disabled for an invalid amount; equal-split expense saves and appears in Expenses; Home total updates |
| `payment.test.ts` | Settle-up suggestions show; an admin-recorded payment is saved as verified and listed |
| `rtl.test.ts` | Arabic: restart, Arabic tab labels, right-to-left layout; back to English |

Limits of the web run: Keychain, SQLite, notifications and restart use browser stand-ins
(`apps/mobile/web/shims`). Gestures, keyboard behaviour, safe areas and native performance are not tested.

## Bugs found and fixed in this phase

1. **Home total stayed stale after adding an expense.** Tabs stay mounted, and a successful create did not
   tell other screens to refetch. Fixed: a successful create now marks data as changed. Found by
   `expense.test.ts`; Jest test added.
2. **Right-to-left never applied in the browser preview.** react-native-web ignores `I18nManager.forceRTL`.
   The preview now sets the page direction from the saved language at start-up. Preview only: on a phone,
   React Native applies the direction itself.

Found earlier, in Phase 5 testing: the Add tab could not open offline from a cold start, and the sync
banner stayed on "Sending 0 changes". Both fixed then.

## Jest coverage

Whole `src/`: 49.5% of lines. Screens are mostly covered by the end-to-end specs, not Jest.

Logic modules (offline, store, services, utils, notifications): **92.9% of lines**, 78.8% of branches.

| Module | Lines |
|---|---|
| `offline/localStore.ts` (SQL run on Node's SQLite) | 100% |
| `offline/syncEngine.ts` | 93% |
| `notifications/reminders.ts` | 100% |
| `store/authSlice.ts` | 98% |
| `utils/money.ts` | 100% |
| `services/api.ts` | 67% (CSV download path untested in Jest; checked against the host by hand) |

## Running on devices (when the toolchain is ready)

1. Android: install Android Studio, the SDK and an emulator, then build: `npx react-native run-android`.
2. iOS: install a simulator runtime, then `cd ios && LANG=en_US.UTF-8 pod install`.
3. Install Appium 2 and its drivers: `npm i -g appium`, `appium driver install uiautomator2`, `appium driver install xcuitest`.
4. Start a test host on a throwaway database, then set `E2E_HOST_URL` to its address.
5. Run `cd e2e && npm run test:android` or `npm run test:ios`.
