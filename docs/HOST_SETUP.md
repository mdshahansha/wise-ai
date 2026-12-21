# FlatMate host setup

One flatmate's computer is the **host**. It keeps the data (one SQLite file) and serves the app.
Everyone else reaches it over **Tailscale**, a private network that works from anywhere: home Wi-Fi, office, mobile data.
Nothing is exposed to the public internet.

## 1. Tailscale (everyone, once)

1. Each flatmate installs Tailscale on their phone and laptop: <https://tailscale.com/download>.
2. The host owner creates the tailnet and invites the other three (Tailscale admin console → Users → Invite).
3. In the admin console → **DNS**: turn on **MagicDNS** and **HTTPS Certificates**.
   HTTPS is needed so phones can install FlatMate as an app and keep working offline.
4. Optional but recommended: in **Access controls**, allow only the four of you to reach the host on its FlatMate port.

## 2. Host computer (host owner, once)

Needs Node.js 22.5+ and pnpm.

```bash
pnpm install
pnpm host:setup
```

`host:setup` finds the host's Tailscale address, gets an HTTPS certificate with `tailscale cert`,
writes `apps/server/.env` and builds the web app. At the end it prints the address to share, like
`https://my-laptop.tail1234.ts.net:8443`.

## 3. Run the host

```bash
pnpm host
```

Leave it running while people use FlatMate. When the host is off, everyone still sees their saved data and can
add expenses and payments; those are sent automatically when the host is back.

The server only listens on the Tailscale address (and never on `0.0.0.0`), so people on your Wi-Fi who are not in
your tailnet cannot reach it.

## 4. Flatmates' devices

1. Open the address from step 2 in the phone browser (Safari on iPhone, Chrome on Android) with Tailscale on.
2. Sign in with the username and password the admin created.
3. Install: Share → **Add to Home Screen** (iPhone) or menu → **Install app** (Android).

## Alerts when the app is closed

Optional. See [DEVICE_ALERTS.md](DEVICE_ALERTS.md).

## Certificates

`tailscale cert` certificates last 90 days. Run `pnpm host:setup` again to renew; it keeps your data.

## Backups

- Admins: **Settings → Backups → Back up now**. Copies go to `data/backups/` on the host; the newest 30 are kept.
- Copy that folder somewhere else (USB drive, another computer) now and then. A backup on the same disk does not
  survive that disk failing.

### Restore

1. Stop the host (Ctrl+C in its terminal).
2. `bash scripts/restore-backup.sh data/backups/flatmate-YYYYMMDD-HHMMSS.sqlite`
   The current database is kept as `flatmate.sqlite.before-restore-<time>`.
3. `pnpm host`

Devices notice the restore on their next sync, drop their saved copy and reload. Changes they had not sent yet are
kept and sent again.

## How sync works

- Every save on the host is written to a change log with a number (the cursor).
- Each device remembers the last cursor it saw, asks for anything newer, and refreshes what it shows.
- While the app is open, the host sends a small "something changed" signal (server-sent events), so other
  flatmates' entries appear within a second. Without it, devices still check every 60 seconds and on reconnect.
- New expenses and payments made offline wait on the device and are replayed in order. Each carries a unique key,
  so a replay can never create a duplicate.

## AI features (optional)

Everything AI runs on the host. Nothing is sent to a cloud service, and the server refuses a model address
that is not on this computer.

- **Works with no setup:** insights, forecast, and the assistant (it understands common questions with built-in rules).
- **Bill scanner:** install Tesseract on the host.
  - macOS: `brew install tesseract`
  - Ubuntu/Debian: `sudo apt install tesseract-ocr`
  - Windows: install from the UB Mannheim build and set `FLATMATE_TESSERACT` to the full path of `tesseract.exe`.
- **Local model (better understanding of free-form questions and messy bills):** install Ollama
  (<https://ollama.com>), then `ollama pull qwen2.5:3b-instruct`. FlatMate finds it automatically.
  Use another model with `FLATMATE_OLLAMA_MODEL`, or switch AI off with `FLATMATE_AI=off`.

The model only chooses which read-only report to run, or reads fields off a bill. Every amount in an answer comes
from your records, and a scanned bill is never saved until a person checks it and presses Save.
