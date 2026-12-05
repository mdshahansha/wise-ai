# FlatMate mobile (React Native CLI)

Android and iOS app for FlatMate. React Native **0.88.1**, CLI (no Expo), TypeScript strict.
It talks to the existing FlatMate host (Fastify, `/api/v1`) over Tailscale, exactly like the web app.

This folder is **not** part of the pnpm workspace: React Native's Metro bundler and native autolinking
need a flat `node_modules`, so it uses its own `npm install`.

## Status: Phase 1 (foundation)

| Area | State |
|---|---|
| Project scaffold, Android (`com.flatmate.app`) and iOS targets | Done |
| Bottom tabs: Home, Expenses, Add, Payments, Profile | Done (placeholder screens, no mock data) |
| Supernova tokens (colours, type, spacing, radius, icons, touch target) | Done in `src/theme/tokens.ts` |
| Light / dark / system theme | Done in memory; persisted in Phase 2 |
| English, Arabic, Urdu with RTL switching | Done in `src/localization/`; restart flow in Phase 2 |
| API client for the existing host | Done in `src/services/api.ts`; login in Phase 2 |
| Appium 2 suite structure + navigation smoke test | Done in `e2e/`; not run yet |
| Android / iOS builds | **Blocked** by this Mac's toolchain (see below) |

## Run

```bash
cd apps/mobile
npm install
npm start          # Metro
npm run android    # needs Android SDK + emulator
npm run ios        # needs Xcode selected + CocoaPods (cd ios && pod install)
```

## Checks

```bash
npx tsc --noEmit
npx eslint .
npx jest
```

## Toolchain needed for native builds

- Xcode selected: `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`
- CocoaPods: `brew install cocoapods`
- Android Studio → SDK Manager: Android SDK Platform, Build-Tools, an emulator image; set `ANDROID_HOME`.
