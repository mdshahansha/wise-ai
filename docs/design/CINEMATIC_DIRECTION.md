# FlatMate "Command" — cinematic direction and plan

Status: proposal, waiting for approval. No code changed yet.
Covers stages 1–4 of the brief. Stage 5 (build) and 6 (QA) start after approval.

## 1. Product discovery

**What it is.** FlatMate is a private, offline-first finance app for one shared flat. A small group (5 members today) uses it every month. They split rent, Rentomojo furniture and bills, record who paid what, and settle up.

**Who uses it.** Flatmates on phones, many times a month, often in short visits. The admin (Rehan) also uses a laptop. Nobody arrives from a search engine: every visit starts at sign-in.

**Core workflows.** These must stay fast:

1. Check "what do I owe / what am I owed" (Dashboard, Payments).
2. Add an expense (Expenses, Extra, mobile Add tab).
3. Record or verify a payment (Payments).
4. Review a month (Reports, Rentomojo, Rooms).

**Web app.** React 18, Vite, PWA, zustand, Radix dialog and lucide icons. There is no animation or 3D library. Routes are:

- Sign-in
- Dashboard
- Members and member detail
- Payments
- Rentomojo
- Rooms
- Expenses and Extra expenses
- Reports
- AI assistant
- Settings

There are three looks (Grand Line, Supernova, Doomsday), each with light and dark, defined as CSS tokens.

**Mobile app.** React Native 0.88 CLI, no Expo. Screens: Host, Login, Offline, Home, Expenses, Add expense, Payments, Profile, Rentomojo, Reports. It uses React Navigation, Redux, MMKV and op-sqlite, has two looks (Supernova, Doomsday), and runs a react-native-web preview.

**Constraints that shape the design.**

- Money must be readable at a glance. Amounts are the hero content, not decoration.
- The web app works offline as a PWA, so fonts and 3D assets must be self-hosted and cached. No CDN.
- The phones the flatmates use are mid-range Android. Battery and heat matter.
- There is no public landing page, and adding one would serve nobody. The "first impression" moment is **sign-in plus the first Dashboard view**.

## 2. Creative direction

**Concept: "The Ledger Core."** The flat's money is a living system. At its centre is a dense metallic core: the month's total. Each flatmate is a body in orbit around it, and each orbit's pull is their balance. Debts are visible as light flowing between bodies. When everyone is settled, the system goes calm and the light comes to rest.

That makes the 3D object *the data itself*, not a decoration. It earns its place.

**Mood: "Throne and Lightning."** The scene is a dark stone hall lit only by two torches. A deep emerald cloak catches the firelight, and cold electric light cuts across it. That gives three kinds of light, each with one job:

- **Torch gold** is warm light: atmosphere, edges and highlights.
- **Emerald metal** is the identity: primary actions and the current selection.
- **Electric blue** is energy: focus, links and anything that moves money.

Type is condensed, heavy and uppercase, like a film title, and sits over machined metal surfaces.

This mood was taken from the lighting and composition of the Avengers: Doomsday film page (marvel.com, added 2026-12-12) and an earlier Pinterest poster reference. Only principles are borrowed. No logos, title lettering, characters, artwork or names from Marvel or any film are used, and the app's own brand stays FlatMate.

**Principles.**

1. **Stillness by default, motion on purpose.** Nothing loops forever except a slow ambient drift under 0.3 px/frame. Motion explains a change: money moved, a screen opened, an item saved.
2. **Light means attention.** Emerald marks the current selection and primary action, electric blue marks focus and money in motion, gold is ambient light only, orange marks "due soon" and red marks "overdue". Nothing glows without a reason.
3. **Depth with only three layers:** environment (background), instrument panels (cards) and the active control. Never more.
4. **Numbers are instruments.** Use tabular, monospaced digits, large and aligned, like gauges.

## 3. Design system

**Colour.** This replaces the current Doomsday colours and keeps the name "Doomsday". The other looks stay selectable. Updated on 2026-12-12 for "Throne and Lightning".

| Token | Dark | Light | Use |
|---|---|---|---|
| bg / obsidian | `#050806` | `#EEEFEA` | Environment |
| surface / graphite | `#0C110F` | `#FFFFFF` | Panels |
| surface-2 / stone | `#121A16` | `#E4E7E0` | Raised panels, inputs |
| border / iron | `#1E2A24` | `#CDD3CB` | Hairlines |
| text / silver | `#E9EEEA` | `#0D1410` | Body |
| muted | `#93A199` | `#4F5C55` | Secondary |
| primary / emerald metal | `#2FB672` | `#146C43` | Primary action, selection |
| accent / torch gold | `#E0A93F` | `#765610` | Warm light, trims, highlights |
| info / electric blue | `#4DA8FF` | `#1D5FD1` | Focus, links, money in motion |
| warning / ember orange | `#F97316` | `#A8380B` | Due soon |
| error / signal red | `#EF4444` | `#B91C1C` | Overdue, destructive |
| success | `#4ADE80` | `#136B34` | Paid, verified |

All text pairs must reach WCAG AA contrast (4.5:1). This gets checked in QA.

**Typography.** Fonts are self-hosted via `@fontsource`, so they work offline.

- **Display: Barlow Condensed 600/700.** Condensed and heavy, like a film title. Used uppercase with +0.04em letter-spacing, in a brushed-metal gradient (silver to emerald), for page titles and the sign-in title.
- **Interface: Inter 400/500/600.** Already in the app, and the most readable choice for forms.
- **Numbers and micro-labels: JetBrains Mono 500.** Tabular digits for every amount. Micro-labels are 11 px uppercase with +0.12em spacing, like "BALANCE · DEC 2026".

**Surfaces.**

- Panels are graphite at 80% with a 12 px blur, a 1 px steel hairline and a 1 px top highlight (a light edge, as if lit from above).
- Corners are 6 px: sharp enough to feel machined. Primary buttons have one clipped corner, like a cut metal plate.
- Instead of drop shadows, panels get a faint gold inner edge on hover and an electric-blue ring on focus.

**Environment layer.** One full-screen background holds three things:

- a dark radial "volumetric" light from the top centre;
- a very faint 2 px scan-line texture at 3% opacity, CSS only;
- two warm torch glows at the upper corners;
- slow embers rising from below, drawn on canvas, about 60 particles, paused when the tab is hidden.

**Motion vocabulary.** These rules are shared by web and mobile.

| Name | Duration | Easing | Used for |
|---|---|---|---|
| reveal | 420 ms | cubic-bezier(.16,1,.3,1) | Screen entry, staggered 40 ms per item, max 8 items |
| shift | 220 ms | same | Hover, selection, tab change |
| commit | 600 ms | spring (stiffness 180, damping 22) | Saving money: the amount "locks in" |
| alert | 2 pulses × 900 ms | ease-in-out | Overdue badge, then still |

With `prefers-reduced-motion` (or the OS setting on mobile), every transition becomes a 120 ms opacity fade. The 3D core becomes a still rendered frame, and particles turn off.

## 4. Experience architecture

### Web

| Screen | What changes | 3D? |
|---|---|---|
| **Sign-in** | Full-bleed environment. The Ledger Core spins up behind a glass sign-in panel. The title reveal is staggered. The core tilts slightly toward the cursor. | Yes (core, no data) |
| **Dashboard** | Hero band: the Ledger Core with live data. Members orbit, sized by balance. Hovering or tapping a member highlights their flows and shows a hotspot card. Below it are instrument panels: my balance, month total, due soon and settle up. | Yes (core, live data) |
| Members, member detail | Member cards get an orbit-ring avatar. Detail page has a mini balance gauge (SVG). | No |
| Expenses, Extra | Instrument-list rows with mono amounts and the "Paid by" line kept. The add-expense dialog slides up as a glass bottom sheet, and saving plays the "commit" lock-in. | No |
| Payments | Settle-up shows as flow lines between member chips (SVG), with an animated dash showing direction. | No |
| Reports | Charts restyled: thin bars with a lit top edge, gridlines in steel and a hover crosshair. | No |
| Rentomojo, Rooms, AI, Settings | Inherit panels, type and motion. Settings → Look shows live mini-previews. | No |
| Empty, loading and error states | Empty: a dim wireframe core with a one-line call to action. Loading: a scanning line across the panel skeleton. Error: amber hairline with a retry button. | No |
| Route changes | 220 ms depth transition: the old screen recedes (scale .98 and fade), the new one rises. | No |

### Mobile

| Screen | What changes |
|---|---|
| **Splash and Host** | A 1.2 s animated splash: the core assembles from rings, drawn in Skia, then hands off to the Host or Login screen. |
| Login | Same composition as web, made for portrait. The 2.5D core (Skia) rotates with a drag gesture. |
| **Home** | The core as the header (Skia, 2.5D). Drag to rotate; tap a member to see their balance in a bottom sheet. Instrument cards below. |
| Expenses, Payments, Reports, Rentomojo | Instrument rows and cards, with Reanimated entry and press feedback. |
| Add expense | Full-height sheet with large amount entry. Saving plays the commit lock-in plus a success haptic. |
| Tab bar | Glass bar with an emerald indicator that slides between tabs. Light haptic on tab change. |

Mobile uses **2.5D (Skia) instead of full WebGL**. On mid-range Android, a real 3D engine in React Native costs battery and startup time for little gain at phone size. Skia draws the same core shape with lighting gradients at 60 fps.

## 5. Implementation plan

### Libraries

| Platform | Add | Why | Not adding |
|---|---|---|---|
| Web | `three`, `@react-three/fiber`, `@react-three/drei` | The Ledger Core. Loaded lazily only on Sign-in and Dashboard (one chunk of about 180 KB gzip). | GSAP, Lenis: the app is a dashboard, not a scrolling story; smooth-scroll hijack hurts forms. Lottie: nothing needs it. |
| Web | `motion` (Framer Motion) | Route transitions, staggered reveals, layout animation | — |
| Web | `@fontsource/barlow-condensed`, `@fontsource/jetbrains-mono` | Offline fonts | — |
| Mobile | React Native's built-in `Animated` (native driver) and `PanResponder` | Transitions, sheets, drag to rotate | Reanimated and Gesture Handler: changed in phase 5 (see below). |
| Mobile | `react-native-svg` | 2.5D core, splash, glow | Skia: changed in phase 5 (see below). Three.js in React Native: too heavy for the gain. |
| Mobile | `react-native-haptic-feedback` | Haptics | — |

**Phase 5 change (2026-12-13).** Mobile uses React Native's built-in `Animated` API with the native driver, plus `PanResponder`, instead of Reanimated and Gesture Handler. The 2.5D core is drawn with `react-native-svg` instead of Skia.

- **Why:** this Mac cannot build or run the native app yet, because the Android SDK is missing and iOS `pod install` fails.
  - Reanimated 4 needs a worklets build and a Babel plugin.
  - Skia needs a large native library, and a WebAssembly download in the browser preview.
  - Neither could be checked on a device here.
- **Trade-off:** the native-driver animations used here (opacity, translate, scale) run on the UI thread, so they still target 60 fps. `react-native-svg` is widely used and also runs in the browser preview. Moving to Reanimated or Skia later only touches `src/theme/motion.ts` and the core component.

### Performance rules

- **The 3D chunk loads only when all of these hold:** WebGL2 works, reduced-motion is off, `navigator.hardwareConcurrency >= 4`, and the save-data option is off. Otherwise a static SVG core is drawn instead.
- **Adaptive quality:** device pixel ratio is capped at 1.5, and drei `PerformanceMonitor` lowers particles and turns off bloom if the frame rate stays under 50.
- **The 3D render loop runs only when needed:** it renders on demand and stops while the tab is hidden or the core is off-screen.
- **Cleanup:** the core's 3D resources are released when the page closes, and the 3D canvas never stays loaded on other screens.
- **Accessibility:** the core is decorative for screen readers. All the same data is in text panels next to it. Every hotspot is also a keyboard-focusable button, and the focus ring is electric blue with 3:1 contrast.

### Build phases

Each phase is committed separately.

1. **Foundation:** new Doomsday tokens (web CSS and mobile tokens), fonts, environment layer and motion tokens.
2. **Web shell:** sidebar, header, panels, route transitions, and empty/loading/error states.
3. **Web Ledger Core:** the 3D scene, sign-in hero, dashboard hero with live data, and the fallback.
4. **Web screens:** expenses, payments flow lines, reports charts and the settings look preview.
5. **Mobile foundation:** install Reanimated, Gesture Handler, Skia and haptics; tab bar; sheets.
6. **Mobile screens:** splash, the Skia core on Login and Home, and the screen polish.
7. **QA:**
   - Typecheck, lint, Jest and web end-to-end.
   - Real-browser checks at 375, 768 and 1440 px.
   - Reduced-motion, keyboard and contrast checks.
   - A frame-rate trace of the Dashboard.

### Known limits, stated now

- The Android SDK is still not installed and iOS `pod install` fails. Mobile phases 5–6 can be built and run in the browser preview, but **not verified on a phone** until those are fixed. Reanimated and Skia both need native builds.
- The full 3D core is web only. On a phone it is 2.5D, by design.
