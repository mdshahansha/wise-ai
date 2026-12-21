# Device alerts

Alerts tell people about payments while FlatMate is closed. They are optional: the bell and notification list
inside the app work without any of this.

**Status:** built and covered by automated tests. **Not yet tested on a real phone or a real browser push service.**

## What leaves the host

- The host sends each alert over the internet to Google, Apple, Mozilla or Microsoft, who pass it to the device.
  The host computer must be on and online. The person's phone needs Tailscale on to open the payment.
- By default an alert says only "You have a payment update."
- With **Show names and amounts** on, browser alerts are encrypted so the push service cannot read them. Mobile app
  alerts are **not**: Google (and Apple, on iPhone) can read that text.

## Browsers and the installed web app

1. Set up Tailscale with **MagicDNS** and **HTTPS Certificates** on: see [HOST_SETUP.md](HOST_SETUP.md), step 1.
2. On the host computer, in the project folder:

   ```bash
   pnpm host:setup
   ```

   This gets the HTTPS certificate and writes `FLATMATE_PUSH_SUBJECT` to `apps/server/.env`. If you ran it before
   alerts existed, run it again. It keeps your data.

   ```bash
   pnpm host
   ```

   The start-up text must say `Device alerts: browsers on`. The host makes its own alert key at
   `data/push/vapid.json` the first time. Never share or commit it. If it is lost, everyone turns alerts on again.
3. On each device, open the `https://…ts.net:8443` address (not `localhost`) and sign in.
   - **iPhone/iPad (iOS 16.4 or later):** Share → **Add to Home Screen**, then open FlatMate from the new icon.
     Alerts do not work in a normal Safari tab.
   - **Android/desktop:** Chrome, Edge or Firefox. Installing is optional but recommended.
4. In FlatMate: **Settings → Alerts on this device → Send alerts to this device**. Allow notifications.
5. Tap **Send a test alert**, with the app closed or in the background.

Certificates last 90 days. Run `pnpm host:setup` again to renew.

## Mobile app: what you must create yourself

| What | Where | Put it here |
|---|---|---|
| Firebase project | <https://console.firebase.google.com> (free) | – |
| Android app `com.flatmate.app` in it, `google-services.json` | Project settings → Your apps | `apps/mobile/android/app/google-services.json` |
| Service account key (JSON) | Project settings → Service accounts → Generate new private key | `data/push/firebase-service-account.json` on the host, then `chmod 600` it |
| Android SDK | Android Studio → SDK Manager | – |
| **Xcode 26 or later** | Mac App Store. Firebase's iPhone library does not build with Xcode 16 (checked on this Mac: `firebase-ios-sdk` 13 needs Swift tools 6.2) | – |
| Apple Developer membership (paid, yearly) | <https://developer.apple.com/programs> | – |
| iPhone app `com.flatmate.app` in Firebase, `GoogleService-Info.plist` | Project settings → Your apps | Drag into the FlatMate target in Xcode |
| APNs key (`.p8`), with its Key ID and your Team ID | Apple Developer → Keys → Apple Push Notifications service | Upload in Firebase → Project settings → Cloud Messaging. Do not put it in the project |

These files are in `.gitignore`. Anyone with the service account key can send alerts as your project, so never share it.

Then:

1. Restart the host. The start-up text must say `mobile app on`.
2. **Android:** rebuild and install the app (`npm run android` in `apps/mobile`).
3. **iPhone:** in Xcode, target FlatMate → **Signing & Capabilities**: choose your team, add **Push Notifications**, and
   add **Background Modes → Remote notifications**. In `apps/mobile/ios` run `pod install`, then
   build to a real iPhone. The simulator is not a valid test for alerts.
4. In the app: **Profile → Alerts on this phone → On**, then **Send a test alert**.

Without these files the app still builds, and the switch explains that alerts are not available.

## Turning off

- **Per device:** the same switch. Signing out, or signing a device out from another one, also stops its alerts.
- **For everyone, browsers:** remove `FLATMATE_PUSH_SUBJECT` from `apps/server/.env` and restart.
- **For everyone, mobile:** remove `data/push/firebase-service-account.json` and restart.

## Real-device checklist (nobody has done this yet)

- [ ] Test alert arrives with the app closed: iPhone web app, Android web app, Android app, iPhone app
- [ ] Lock screen shows no name or amount until the setting is turned on
- [ ] Tapping opens the right payment, from closed and from background
- [ ] No alert after signing out, or after another device signs this one out
