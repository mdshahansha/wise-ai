# Cinematic redesign: QA report (phase 7)

Date: 2026-12-13. Branch: `feature/mobile-foundation`. Plan: [CINEMATIC_DIRECTION.md](../design/CINEMATIC_DIRECTION.md).

## Automated checks

| Check | Result | How |
|---|---|---|
| Web typecheck | Pass | `pnpm --filter @flatmate/web typecheck` |
| Web unit tests | **17 passed** | `pnpm --filter @flatmate/web test` |
| Web production build | Pass. The 3D chunk is 249 KB gzip, loaded only on Sign-in and the Dashboard. | `pnpm --filter @flatmate/web build` |
| Mobile typecheck and ESLint | Pass, 0 warnings | `npx tsc --noEmit`, `npx eslint .` |
| Mobile Jest | **37 passed** | `npm test` |
| Mobile end-to-end in the browser preview | **17 passed** in 5 spec files | `cd e2e && npm run test:web` |
| Mobile on Android or iOS | **Not run** | No Android SDK on this Mac, and iOS `pod install` fails |

## Contrast

Every Doomsday text colour was checked against all three background levels (page, panel, raised panel).

- **Dark:** every colour reaches at least 4.5:1, the WCAG AA level for normal text.
- **Light:** four colours first measured 3.97–4.3:1 (subtle text, gold, due-soon orange, success green). They were darkened to 4.8–5.4:1 on web and mobile.
- **Primary buttons:** 7.3:1 in dark and 6.5:1 in light.

## Checked by eye in the browser

| Where | Size | Theme | Result |
|---|---|---|---|
| Web Dashboard with the 3D core | 1280 × 800 | Dark | Core renders with live balances. Picking a member highlights their arcs and lists who pays whom. |
| Web Dashboard | 375 × 812 | Dark | The core stacks under the numbers, with no sideways scroll. |
| Web Dashboard | 768 × 1024 | Light | No sideways scroll. |
| Web Payments, Reports, Expenses (empty month) | 1280 × 800 | Dark and light | Flow lines, tables and the empty state render. One overlap was fixed: names in narrow Settle-up rows ran under the amount. |
| Mobile preview: Home core, member sheet, Profile look picker, tab bar | 390 × 844 | Dark | Renders. The sheet lists who pays whom. |

## Found and fixed in this phase

1. **Light-mode contrast:** four Doomsday colours were below 4.5:1 (see Contrast above). Fixed on web and mobile.
2. **End-to-end test:** the RTL spec compared the Home tab label to "Home", but the new tab bar shows "HOME". The test now ignores case. The capitals are intended.
3. **Settle-up rows:** in the narrow column, names overlapped the amount. Names now shorten with an ellipsis.

## Known limits

- **Reduced motion:** the code paths are written (CSS media queries, `useReducedMotion` on web and mobile, and no 3D scene when reduced motion is on). They were not toggled in a real browser here.
- **Frame rate:**
  - The 3D scene caps device pixel ratio at 1.5 and stops when off-screen or the tab is hidden.
  - It also drops the embers when the frame rate falls.
  - No frame-rate trace was recorded: the browser pane here pauses animation while hidden, so its numbers would be misleading.
- **Browser preview warnings:** in the mobile preview, react-native-svg's web build logs "Unknown event handler property onResponder…" warnings for tappable SVG shapes. These are development-only warnings on web. Nothing breaks.
- **Phones:** nothing was run on a phone or emulator.
