# FlatMate — Technical Implementation Blueprint (v0.1, for review)

Status: APPROVED 2026-12-05 (lightweight stack).

## Decision log

| # | Decision | Status |
|---|---|---|
| D1 | UI: Radix primitives + CSS Modules + CSS variables (no Material UI). State: Zustand + Dexie live queries (no Redux Toolkit). Backend: Fastify. | Approved by user |
| D2 | Rent payee: default = one designated "rent collector" member (configurable); members may also mark direct-to-landlord. | Confirmed 2026-12-05 |
| D3 | Rentomojo: full-month charge default; pro-rata by days as a setting. | Confirmed 2026-12-05 |
| D4 | Rent schedules, room assignments, period close: host-online only. Expenses and payments allowed offline. | Confirmed 2026-12-05 |
| D12 | AI: model only routes to read-only tools or reads bill fields; figures and text come from code. See Phase 8 status. | Decided (Phase 8) |
| D11 | PDF export via browser print + print stylesheet; no PDF library. See Phase 7 status. | Decided (Phase 7) |
| D10 | Change feed sends ids + versions only; devices refetch open pages. See Phase 6 status. | Decided (Phase 6) |
| D5 | HTTPS via `tailscale cert` (MagicDNS + HTTPS enabled in Tailscale admin). | Confirmed 2026-12-05 |

---

## 1. Product understanding

FlatMate is a private, local-first PWA for one flat with four members. It tracks room rent (unequal, room-based, historical), recurring shared bills (electricity, Wi-Fi), Rentomojo rented items (itemised, lifecycle-tracked), ad-hoc "extra" expenses with selective participants and multiple payers, payments (append-only), balances, reports, and optional local AI help.

There is no cloud server. One member's computer (the "host") runs the API + SQLite and is the source of truth. Devices keep a local IndexedDB copy, work offline, queue operations, and sync over Tailscale whenever the host is reachable.

Non-negotiables: money in integer paise, deterministic financial engine, historical immutability, no blind last-write-wins, AI never commits money.

## 2. Functional requirements (summary)

| ID | Area | Requirement |
|---|---|---|
| F1 | Auth | 4 separate logins, ADMIN/MEMBER roles, sessions, device registration, logout, server-side authorization |
| F2 | Rooms | CRUD rooms, rent schedules with effective dates, assignments with start/end dates, multiple members per room, custom per-member rent share, allocation total validation |
| F3 | Rent generation | Monthly member rent allocations generated and persisted per accounting period; never recomputed after period close |
| F4 | Shared expenses | Categories (configurable, icon), expense fields per spec, methods: equal / custom amount / percentage / weighted / room-based |
| F5 | Rentomojo | Item CRUD, image, price history, deposit, room/common assignment, return; monthly expense generated from active items (pro-rata optional), idempotent, admin-confirmed, item breakdown linked |
| F6 | Extra expenses | Participant subset, multiple payers, live split preview, excluded members shown, receipts |
| F7 | Payments | Full/partial, method, reference, notes, verification, idempotency key, reversal/adjustment, statuses Paid/Partial/Pending/Overdue |
| F8 | Balances | Per member: owed, paid, outstanding |
| F9 | Dashboard | Totals, my contribution/balance, member contribution, recent activity, upcoming bills, charts, sync status, month selector |
| F10 | Members | Profile, avatar, room, rent, shares, payments, history |
| F11 | Reports | Monthly, member, category, trends (electricity, Rentomojo, Wi-Fi), MoM, pending dues, CSV + PDF export |
| F12 | Offline/sync | IndexedDB cache, op queue, push/pull with cursor, WebSocket nudge, conflict review |
| F13 | AI (optional) | Bill scan to draft, analyst, NL assistant via whitelisted tools, forecast, suggestions |
| F14 | Admin | Backup/restore, audit log, conflict review, settings |
| F15 | UX | Light/dark/system theme, responsive, all states (loading/empty/error/success/validation) |

## 3. Explicit assumptions

1. Single flat, single currency (INR). Schema keeps `flat_id` for future but UI is single-flat.
2. Accounting period = calendar month (1st–last day, Asia/Kolkata).
3. Rent is due on a configurable day (default 5th); overdue = past due date with outstanding > 0.
4. Rent split inside a shared room defaults to equal but can be overridden per assignment (fixed paise share).
5. Rentomojo billing: default full-month charge for any item active on the 1st; optional pro-rata by days (setting). Deposits tracked but not part of monthly expense.
6. "Paid by" for rent/bills: either the member paid the landlord/provider directly, or one member fronted it. Modeled uniformly as expense payers (see §10).
7. Payments are between members (settling debts) or toward the household obligation (to the person who paid the landlord). Default: all money owed is owed to the expense's payer(s).
8. Host is a macOS/Windows/Linux laptop that is on at least periodically. Tailscale free tier used for networking.
9. Member devices have modern browsers (Chrome Android, Safari iOS 16.4+, desktop Chrome/Edge/Firefox/Safari).
10. Attachments stored on host filesystem; devices cache thumbnails only.
11. Admin role held by 1 member (can be more).

## 4. Unresolved questions (essential only)

1. **UI library vs "lightweight"**: spec names Material UI, but you asked for lightweight. MUI + Emotion adds ~90–120 KB gz. Recommendation: Radix UI primitives + vanilla CSS variables (design tokens) — ~30 KB, fully custom premium look, easier to avoid "admin template" feel. Also replace Redux Toolkit with Zustand (~1 KB) + Dexie live queries. Approve swap?
2. **Who receives rent?** Does one member pay the landlord and others reimburse them, or does each pay the landlord directly? (Affects default payer on rent expenses.)
3. **Rentomojo billing**: full-month or pro-rata by days for mid-month start/return?
4. **Offline admin edits**: should admin edits to rent schedules/room assignments be allowed offline (queued, conflict-checked) or host-only? Recommendation: host-online only for rent/room config; expenses and payments allowed offline.
5. **HTTPS**: OK to use `tailscale cert` (Tailscale-issued Let's Encrypt cert for `*.ts.net`)? This requires enabling MagicDNS + HTTPS in the Tailscale admin console. Needed because PWA service workers and iOS install require HTTPS.

## 5. Final system architecture

```
 ┌──────────── Member devices (PWA) ─────────────┐
 │ React UI ─ Zustand ─ Dexie(IndexedDB)         │
 │   op queue ─ sync engine ─ service worker     │
 └────────────────────┬──────────────────────────┘
                      │ HTTPS + WSS over Tailscale (WireGuard)
                      │ (coordination / DERP relays need internet)
 ┌────────────────────▼──────────────────────────┐
 │ Host computer (member-owned, may be off)      │
 │ Fastify/Express API ─ auth ─ authz ─ Zod      │
 │ Financial engine (shared pkg)                 │
 │ Sync service ─ change_log ─ WS notifier       │
 │ SQLite (WAL) via better-sqlite3               │
 │ Backup service (encrypted snapshots)          │
 │ Optional: Ollama + Tesseract                  │
 └───────────────────────────────────────────────┘
```

Honest limitations:
- Tailscale is networking, not storage. Devices on different networks need internet to reach the coordination server and possibly DERP relays. Data stays end-to-end encrypted (WireGuard); no financial data stored by Tailscale.
- When host is off: devices see cached data and queue ops. Nothing syncs between members until host is back. No device-to-device sync.
- Sync is "eventual when host reachable", not continuous.
- Single host = single point of failure for durability between backups. Mitigation: automatic local backups + encrypted backup copy to an admin-chosen location (USB/drive folder). No cloud by default.
- Offline-created payments/expenses are "pending" locally and may be rejected or conflicted.
- iOS may evict IndexedDB for PWAs unused for weeks unless installed to home screen; we request persistent storage and warn.
- PWA must be served from the host itself (origin = `https://host.tailnet.ts.net`). If host is off, an already-installed PWA still loads from service worker cache; a never-visited device cannot install.

## 6. Frontend architecture

- React 18 + TypeScript strict + Vite + React Router (lazy routes per feature).
- State: server/local data in Dexie (source for UI via `useLiveQuery`); UI state in Zustand (theme, session, sync status). (RTK if you reject Q1.)
- Forms: React Hook Form + Zod resolver (shared schemas).
- Charts: Recharts lazy-loaded only on Dashboard/Reports routes.
- Icons: lucide-react, tree-shaken named imports.
- PWA: `vite-plugin-pwa` (Workbox) — precache app shell, runtime cache images; API responses NOT cached by SW (Dexie is the data cache).
- Layers: `features/*` (screens + hooks) → `services/*` (api client, sync, repositories) → `packages/shared` (types, schemas, money, financial engine). Components never compute money; they call engine/selectors.
- Performance budget: initial JS ≤ 150 KB gz, LCP < 2 s on mid Android, route chunks ≤ 60 KB gz.

## 7. Backend architecture

- Node 20 + TypeScript + Express (or Fastify — lighter/faster, same ergonomics; recommend Fastify) + better-sqlite3 (synchronous, transactional).
- Modules: auth, members, rooms, rent, categories, expenses, rentomojo, payments, balances, reports, sync, attachments, backup, audit, ai.
- Each module: `routes` (Zod-validated) → `service` (authz + business rules, calls financial engine) → `repository` (prepared SQL only).
- All writes go through a single `CommandBus.execute(command, actor)` used by both REST and sync push → same validation, same audit, same change_log. No duplicated logic.
- WebSocket (`ws`) broadcasts `{type:"changes", cursor}` only.
- Middleware: helmet headers, rate limit (login 5/min/IP), session auth, device check, request id, error handler (typed `AppError`).
- Binds only to Tailscale interface IP (100.x) + localhost. Never 0.0.0.0.

## 8. Database ER diagram

```mermaid
erDiagram
  flats ||--o{ members : has
  members ||--|| user_credentials : auth
  members ||--o{ devices : owns
  members ||--o{ sessions : has
  flats ||--o{ rooms : has
  rooms ||--o{ rent_schedules : priced_by
  rooms ||--o{ room_assignments : has
  members ||--o{ room_assignments : assigned
  flats ||--o{ accounting_periods : has
  accounting_periods ||--o{ expenses : contains
  expense_categories ||--o{ expenses : classifies
  expenses ||--o{ expense_shares : split_into
  expenses ||--o{ expense_payers : paid_by
  members ||--o{ expense_shares : owes
  members ||--o{ expense_payers : paid
  expenses ||--o{ expense_attachments : has
  expenses ||--o{ expense_revisions : history
  rentomojo_items ||--o{ rentomojo_price_history : priced
  rentomojo_items ||--o{ rentomojo_item_members : responsible
  expenses ||--o{ rentomojo_charge_lines : breakdown
  rentomojo_items ||--o{ rentomojo_charge_lines : charged
  payments ||--o{ payment_allocations : allocates
  expense_shares ||--o{ payment_allocations : settled_by
  members ||--o{ payments : from_to
  members ||--o{ audit_logs : actor
  devices ||--o{ sync_operations : sent
  change_logs }o--|| flats : tracks
  sync_conflicts }o--|| sync_operations : from
```

## 9. Detailed database schema (SQLite)

Conventions: `id TEXT PRIMARY KEY` (UUIDv7, time-sortable), money `INTEGER` paise `CHECK(>=0)`, dates `TEXT` ISO (`YYYY-MM-DD`), timestamps `TEXT` ISO UTC, `version INTEGER NOT NULL DEFAULT 1`, `created_at`, `updated_at`, `deleted_at NULL` (tombstone) where soft delete applies. `PRAGMA foreign_keys=ON; journal_mode=WAL`.

| Table | Key columns | Constraints / indexes |
|---|---|---|
| flats | name, currency='INR', timezone | — |
| members | flat_id, display_name, email?, role CHECK IN('ADMIN','MEMBER'), avatar_path, active | UNIQUE(flat_id, display_name) |
| user_credentials | member_id PK/FK, username UNIQUE, password_hash (argon2id), failed_attempts, locked_until | — |
| devices | member_id, name, public_key/secret hash, last_seen_at, revoked_at | idx(member_id) |
| sessions | member_id, device_id, token_hash, expires_at, revoked_at | idx(token_hash) |
| rooms | flat_id, name, notes, version, deleted_at | UNIQUE(flat_id,name) where not deleted |
| rent_schedules | room_id, monthly_rent_paise, effective_from, effective_to? | no overlap (checked in service), idx(room_id,effective_from) |
| room_assignments | room_id, member_id, start_date, end_date?, share_type CHECK('EQUAL','FIXED'), fixed_share_paise? | member can't have overlapping assignments |
| accounting_periods | flat_id, year_month 'YYYY-MM', status CHECK('OPEN','CLOSED') | UNIQUE(flat_id,year_month) |
| expense_categories | flat_id, name, icon (lucide name), kind CHECK('RENT','BILL','RENTOMOJO','EXTRA'), archived | UNIQUE(flat_id,name) |
| expenses | period_id, category_id, source CHECK('RENT','SHARED','RENTOMOJO','EXTRA'), title, description, total_paise, expense_date, billing_from, billing_to, due_date, allocation_method CHECK('EQUAL','CUSTOM','PERCENT','WEIGHTED','ROOM'), allocation_input JSON, status CHECK('DRAFT','CONFIRMED','VOID'), generation_key?, created_by, version, deleted_at | UNIQUE(generation_key) (idempotent rent/Rentomojo generation e.g. `rent:2026-12`, `rmj:2026-12`) |
| expense_shares | expense_id, member_id, share_paise, basis JSON (weight/percent) | UNIQUE(expense_id,member_id); service asserts Σ=total |
| expense_payers | expense_id, member_id, paid_paise | Σ=total |
| expense_revisions | expense_id, version, snapshot JSON, changed_by, reason | UNIQUE(expense_id,version) |
| expense_attachments | expense_id, path, mime, size, sha256 | sha256 for duplicate bill detection |
| rentomojo_items | flat_id, name, category, description, image_path, deposit_paise, start_date, end_date?, order_ref, status CHECK('ACTIVE','RETURNED'), room_id? (NULL=common), notes, version | idx(status) |
| rentomojo_price_history | item_id, monthly_rent_paise, effective_from | UNIQUE(item_id,effective_from) |
| rentomojo_item_members | item_id, member_id | PK(item_id,member_id) — who shares cost (empty = all active members) |
| rentomojo_charge_lines | expense_id, item_id, days_charged, amount_paise | UNIQUE(expense_id,item_id) — frozen breakdown |
| payments | flat_id, from_member_id, to_member_id, amount_paise, paid_on, method, reference, notes, kind CHECK('PAYMENT','REVERSAL','ADJUSTMENT'), reverses_payment_id?, status CHECK('PENDING_VERIFICATION','VERIFIED','REJECTED'), idempotency_key UNIQUE, created_by | append-only (no UPDATE except status by admin; trigger blocks amount edits) |
| payment_allocations | payment_id, expense_share_id, amount_paise | Σ ≤ payment amount |
| audit_logs | actor_member_id, device_id, action, entity, entity_id, before JSON, after JSON, at | append-only, idx(entity,entity_id) |
| sync_operations | op_id UNIQUE, device_id, member_id, entity, record_id, base_version, op_type, payload JSON, client_ts, received_at, result CHECK('APPLIED','DUPLICATE','REJECTED','CONFLICT'), error | — |
| sync_conflicts | op_id, entity, record_id, server_snapshot, client_payload, status CHECK('OPEN','RESOLVED'), resolution, resolved_by | — |
| change_logs | seq INTEGER PK AUTOINCREMENT (the cursor), entity, record_id, op CHECK('UPSERT','DELETE'), version, visible_to (NULL=all, else member_id), at | idx(seq) |
| app_settings | key PK, value JSON | — |
| member_period_rent | period_id, member_id, room_id, amount_paise, source_schedule_id, source_assignment_id | UNIQUE(period_id,member_id,room_id) — persisted historical rent snapshot |

Historical immutability: rent and Rentomojo amounts are copied into `member_period_rent`, `expense_shares`, `rentomojo_charge_lines` at generation. Later price/assignment changes affect only future generations. Closed periods reject mutations (corrections via adjustment entries in an open period).

Migrations: numbered SQL files `0001_init.sql…`, tracked in `schema_migrations`, run at startup inside transaction, with pre-migration auto-backup.

## 10. Financial calculation design

Package `packages/financial-engine`, pure TS, zero deps, 100% unit-tested.

- `Paise` = branded integer type. Parse input strings "666.67" → 66667 via string parsing, never `parseFloat * 100`. Display via `Intl.NumberFormat('en-IN')` on `paise/100` only at render.
- **Largest remainder allocation** (core primitive): `allocate(total, weights[]) → shares[]` using integer math (BigInt-safe for totals): base = floor(total·w/Σw), distribute leftover paise one at a time to largest fractional remainders, tie-break by stable member order (member id). Guarantees Σshares = total.
  - Example ₹2,000 / 3 → 66667, 66667, 66666. Member D excluded → no row.
- Methods: EQUAL (weights=1 over selected), WEIGHTED (given weights), PERCENT (basis points summing to 10000, else reject), CUSTOM (amounts must sum exactly, else reject), ROOM (weight = member's rent share or per-room then per-occupant split).
- **Advance billing:** rent and Rentomojo are paid in advance. The expense sits in month P but covers the next month C, due on the rent due day of C (December holds January's rent, due 5 January). `billing_from`/`billing_to` hold C, and price and assignment locks use C, not P. Read "period P" below as C for prices, occupants and days.
- **Unpaid bills:** rent and Rentomojo are generated with no payer (`expense_payers` empty). They count in month totals and shares but not in net balances until an admin records who paid. Only admins can edit or void them; the month, category and covered month stay fixed.
- **Rent generation** for period P: for each room, schedule effective on P's 1st → room rent; occupants with assignment covering the period (pro-rata by days if mid-month move, configurable) → FIXED shares first, remainder split EQUAL among others; validate Σ = room rent. Writes `member_period_rent` + one RENT expense with shares. Idempotent via `generation_key`.
- **Rentomojo generation**: for each item active in P, price = latest `price_history.effective_from ≤ period start`; full month or pro-rata days; per-item responsible members; build charge lines + shares aggregated per member; one DRAFT expense `rmj:YYYY-MM`; admin confirms.
- **Balances** (ledger model): for each confirmed expense, each payer is credited `paid_paise`, each participant debited `share_paise`. Verified payments: from-member credited, to-member debited. Reversals negate. `net[m] = credits − debits`; outstanding = −net when negative. Settlement suggestions ("who pays whom") were removed in December 2026.
- Expense status per share: Paid (allocated ≥ share), Partially paid, Pending, Overdue (due date passed). Payment allocation default FIFO by due date, overridable.
- Rules: no float anywhere; totals verified in engine AND DB service; engine used identically on client (preview) and server (authoritative).

## 11. Offline-first strategy

- Dexie DB per logged-in member: tables mirror server entities (only what member may see) + `outbox` (ops) + `meta` (cursor, deviceId).
- Read path: UI reads Dexie only. Server data arrives via pull.
- Write path: create op `{opId: uuidv7, deviceId, entity, recordId, baseVersion, type, payload, ts}` → write to outbox + optimistic local row flagged `_pending=true` (UI badge "Pending sync"). Never shown as confirmed until ACK.
- Allowed offline: create/edit expense drafts & extra expenses, record own payment, Rentomojo item drafts. Host-only (recommended): rent schedules, room assignments, period close, restore, conflict resolution.
- Service worker: precache shell + fonts + icons; network-only for `/api/*`; image cache-first with expiry.
- `navigator.storage.persist()` requested; logout wipes Dexie for that member (with warning if outbox non-empty).
- Retry: exponential backoff 2s→5min, jitter; manual "Sync now".

## 12. Cross-network synchronization protocol

`POST /api/sync/push`
```json
{ "deviceId": "...", "ops": [ { "opId": "...", "entity": "expense", "recordId": "...",
  "baseVersion": 3, "type": "update", "payload": {...}, "clientTs": "..." } ] }
```
Server per op, each in its own SQLite transaction: authenticate session+device → if opId seen return stored result (idempotent) → Zod validate → authorize → version check (baseVersion == current) → CommandBus execute → audit + change_log → ack.
Response: `{ "acks": [ { "opId", "result": "APPLIED|DUPLICATE|REJECTED|CONFLICT", "newVersion"?, "error"?, "conflictId"? } ] }`.

`GET /api/sync/pull?cursor=N&limit=500` → `{ changes:[{seq, entity, recordId, op, version, data}], nextCursor, hasMore }`, filtered by `visible_to`. Cursor = `change_logs.seq` (monotonic, not timestamps). If cursor older than compaction window → `410` → full resnapshot.

WebSocket `/ws`: server pushes `{type:"changed", cursor}`; client then pulls. Missing WS never breaks sync.

Triggers: app open, `online` event, WS reconnect, visibility change to visible, 60s interval while active, manual. Order: push then pull.

Status states: Synced · Offline · Pending (n) · Syncing · Failed (retry in…) · Conflict needs review.

Host restart: change_log persisted; clients resume from their cursor. Host shutdown never touches device data.

## 13. Conflict resolution strategy

- Optimistic concurrency via `version`. Mismatch on financial entity → no merge, store `sync_conflicts` row with both versions, mark local copy "Conflict". Admin sees side-by-side diff: keep server / apply client / edit manually. Resolution itself is an audited op.
- Payments: append-only, creation never conflicts (idempotency key prevents dupes; same reference+amount+date within 24h flagged "possible duplicate", not auto-rejected). Corrections = reversal + new payment.
- Deletes: tombstones; edit vs delete → conflict.
- Non-financial fields (description, notes) on non-confirmed drafts: field-level merge allowed if fields disjoint.
- Closed-period target → REJECTED with reason.

## 14. Security model

- Network: host binds to Tailscale IP only; Tailscale ACL restricts to the 4 members' devices; HTTPS via `tailscale cert`. No port forwarding, no public exposure.
- Auth: username + password (argon2id, min 10 chars), lockout after 5 failures/15 min; opaque session token (256-bit) stored hashed, httpOnly Secure SameSite=Strict cookie, 30-day sliding expiry; device registered at first login (device secret in IndexedDB, sent as header) → admin can revoke a device.
- CSRF: SameSite=Strict + custom header requirement.
- Authz: role + ownership checks in services (member may only create payments where `from_member_id = self`; only admin verifies). Tests for every admin endpoint.
- Validation: Zod on every input; prepared statements only.
- Uploads: max 10 MB, mime sniffed (jpeg/png/webp/pdf), re-encoded images (sharp) to strip EXIF, random filenames, outside web root, served via authz endpoint.
- Backups: `VACUUM INTO` snapshot + attachments → tar → encrypted (AES-256-GCM, key derived from admin backup passphrase via scrypt). Restore admin-only, requires re-auth, makes pre-restore backup.
- Audit: append-only table + SQLite trigger preventing UPDATE/DELETE.
- Logs: no passwords/tokens; rotating file logs on host.

## 15. UI/UX design system

- Stack (proposal, see Q1): Radix primitives (Dialog, Popover, Select, Tabs, Toast) + CSS Modules + CSS custom properties. Font: Inter variable (self-hosted subset), tabular numerals for money.
- Tokens (light / dark):
  - primary `#4F46E5` / `#818CF8`; bg `#FAFAFA` / `#0B0B0F`; surface `#FFFFFF` / `#15151B`; border `#E7E7EA` / `#26262E`; text `#111114` / `#EDEDF0`; muted `#6B6B76` / `#9A9AA6`; success `#16A34A`; warning `#D97706`; error `#DC2626`.
  - spacing 4px scale (4,8,12,16,24,32,48); radius 6/10/14; elevation: 1 = 1px border + `0 1px 2px rgb(0 0 0/.04)`, 2 = popovers only.
  - type scale 12/13/14/16/20/24/30, weights 400/500/600.
- Theme: `light|dark|system` in localStorage; inline script in `index.html` sets `data-theme` before paint (no flash); `prefers-color-scheme` listener for system.
- Layout: desktop sidebar (collapsible) + header; mobile bottom nav (5 items: Home, Expenses, Add (+), Payments, More) + full-screen sheets for forms. Tables → stacked cards < 640px.
- Navigation: Dashboard, Rooms & Rent, Expenses, Extra Expenses, Rentomojo Inventory, Payments, Members, Reports, AI Assistant, Settings.
- Components (spec list) + `SplitPreview`, `MemberMultiSelect`, `MoneyInput`, `ItemCard`. `ExpenseCategoryIcon` maps category.icon → lucide component via static map (tree-shakeable).
- Accessibility: WCAG AA contrast, focus rings, keyboard nav, 44px touch targets, `aria-live` for sync/toasts, reduced-motion respected.
- Motion: 120–180ms ease-out only for overlays/toasts.

## 16. AI architecture

- Optional; feature flag auto-detects Ollama at `http://127.0.0.1:11434` on host. If absent, AI UI shows "unavailable" state; nothing else affected.
- Model: small local (e.g. `qwen2.5:3b-instruct` or `llama3.2:3b`) for host-class hardware.
- Bill scanner: upload → host Tesseract (`tesseract.js` or native CLI) → text → LLM with JSON schema prompt → Zod parse → duplicate check (sha256, provider+amount+period) → DRAFT expense in UI form → user confirms → normal CommandBus path.
- Assistant: tool-calling with whitelisted read-only functions (`getMyBalance(period)`, `getCategoryTotal(cat, range)`, `getUnpaidMembers(expenseId|category, period)`, `comparePeriods`, `getOutstandingByMember`) executed with caller's permissions. No SQL from model. Answers cite figures returned by tools.
- Analyst/forecast: deterministic stats first (mean, MoM delta, z-score outliers, simple seasonal average forecast with range); LLM only narrates the computed numbers, with stated data window and limitations.
- Pipeline: Input → AI → structured draft → Zod → backend validation → user confirmation → engine → DB transaction.

## 17. Project folder structure

```
flatmate/
  apps/
    web/src/{app,components,features/{dashboard,rooms,expenses,extra-expenses,rentomojo,payments,members,reports,ai,settings},services/{api,offline,sync},store,hooks,theme,utils}
    server/src/{modules/{auth,members,rooms,rent,categories,expenses,rentomojo,payments,balances,reports,sync,attachments,backup,audit,ai},core/{command-bus,errors},database/{migrations,repositories},middleware,websocket,config}
  packages/
    shared/        types, zod schemas, constants, api contracts
    financial-engine/  money, allocation, rent, rentomojo, balances (pure)
  docs/{architecture,database,api,deployment,testing,user-guide}
  scripts/        setup-host, backup, seed-dev
  data/           (gitignored) sqlite, attachments, backups
  e2e/            Playwright
```
Workspace: pnpm workspaces. Change vs suggested: `financial-engine` as its own package (dependency-free, reusable on client for previews) and added `rentomojo`, `extra-expenses`, `balances` modules.

## 18. API contracts (REST, JSON, `/api/v1`)

| Method | Path | Role |
|---|---|---|
| POST | /auth/login, /auth/logout; GET /auth/me | any |
| GET/POST/PATCH | /devices, /devices/:id/revoke | self / admin |
| GET/POST/PATCH/DELETE | /members | read all; write admin |
| GET/POST/PATCH/DELETE | /rooms, /rooms/:id/rent-schedules, /rooms/:id/assignments | read all; write admin |
| POST | /periods/:ym/generate-rent, /periods/:ym/close | admin |
| GET/POST/PATCH | /categories | read all; write admin |
| GET/POST/PATCH/DELETE | /expenses (filters: period, category, source, member) | read all; create any (extra); shared/rent admin |
| POST | /expenses/preview-split | any (pure engine) |
| GET/POST/PATCH | /rentomojo/items, /items/:id/price, /items/:id/return | read all; write admin |
| POST | /rentomojo/generate/:ym, /rentomojo/confirm/:expenseId | admin |
| GET/POST | /payments; POST /payments/:id/verify, /payments/:id/reverse | create own; verify/reverse admin |
| GET | /balances?period= | any (scoped) |
| GET | /reports/{monthly,member/:id,category,trend}, /reports/export.{csv,pdf} | any |
| POST/GET | /sync/push, /sync/pull, /sync/conflicts, POST /sync/conflicts/:id/resolve | any / admin |
| POST/GET | /backup, /backup/restore | admin |
| GET | /audit | admin |
| POST | /ai/scan-bill, /ai/ask, GET /ai/insights, /ai/forecast | any |

Errors: `{ error: { code, message, details? } }`, codes `VALIDATION`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `PERIOD_CLOSED`, `DUPLICATE`, `RATE_LIMITED`. Mutations require `Idempotency-Key` header. Full OpenAPI generated from Zod (`zod-to-openapi`) in Phase 3.

## 19. Testing strategy

- Unit (Vitest): financial-engine (property tests with fast-check: Σshares=total, no negatives, excluded=0, determinism), money parsing, rent/Rentomojo generation, balances, conflict detection.
- Integration (Vitest + in-memory SQLite + supertest): every endpoint, authz matrix (member vs admin), idempotency, push/pull/cursor, period closing, backup/restore round trip.
- Client (Vitest + fake-indexeddb + MSW): outbox persistence, retry, pending→ack transitions.
- E2E (Playwright): 4 users login; offline (context.setOffline) create expense/payment → reconnect → synced; two browser contexts = two devices; host kill/restart; theme light/dark/system; mobile viewports (Pixel 7, iPhone 14); AI-down scenario.
- Manual: two real devices on different networks over Tailscale (Phase 6 gate).
- **Final sanity test suite** (per your request): scripted smoke run across all modules + Lighthouse (PWA, perf ≥ 90, a11y ≥ 95) + bundle-size check, reported at end.
- All 23 mandatory scenarios + 15 Rentomojo/extra rules mapped to named tests in `docs/testing/traceability.md`.

## 20. Risk assessment

| Risk | Impact | Mitigation |
|---|---|---|
| Host off for long periods | Members diverge, stale balances | Clear "last synced" + pending badges; host-off banner |
| Host disk failure | Data loss | Daily encrypted backups to second location; manual export |
| iOS storage eviction | Lost unsynced ops | Persistent storage request, install prompt, warn on pending ops |
| HTTPS/cert setup friction | PWA won't install | Scripted `tailscale cert` setup + guide |
| Tailscale dependency (3rd-party coordination) | No cross-network sync if unavailable | Same-LAN fallback via host LAN IP (optional) |
| Rounding bugs | Trust loss | Single engine, property tests |
| Conflict UX complexity | Admin confusion | Limit offline edits on config; clear diff UI |
| Local LLM quality/speed | Wrong extractions | Draft-only, user confirms, deterministic numbers |
| Scope size | Delays | Strict phases, acceptance gates |

## 21. Phase-wise implementation plan

| Phase | Deliverables | Gate |
|---|---|---|
| 1 Discovery & architecture | This doc + ADRs, OpenAPI skeleton, ER, traceability matrix | Your approval |
| 2 Foundation & design system | pnpm monorepo, TS strict, lint, Vite PWA shell, tokens, theme (no flash), layout/nav, core components, dashboard mock with sample data, Fastify skeleton + health | Builds, bundle budget, theme tests, responsive screenshots |
| 3 Core domain | Auth/devices/sessions, members, rooms, schedules, assignments, categories, expenses CRUD, migrations | Integration + authz tests |
| 4 Financial engine | Engine pkg, rent generation, extra expenses multi-payer, Rentomojo module, payments/allocations/reversals, balances, audit | Engine property tests, scenarios 2–8 |
| 5 Offline | Dexie repos, outbox, SW, offline indicators, retry | Scenarios 9–10, 14 |
| 6 Sync | Push/pull, change_log, WS, conflicts UI, Tailscale/host guide, backup/restore | Scenarios 11–13, 15, 22 + 2 real devices |
| 7 Analytics | Dashboard live data, reports, charts, CSV/PDF | Scenario 16 |
| 8 AI | Ollama/Tesseract, scanner, assistant tools, analyst, forecast | Scenario 23 |
| 9 Production readiness | Security review, perf, full sanity suite, docs | All acceptance criteria green |

## 22. Acceptance criteria (global)

1. All 23 mandatory test scenarios and 15 additional business rules have passing automated tests (except multi-network test: documented manual run).
2. For every expense in DB: Σ`expense_shares` = Σ`expense_payers` = `total_paise` (DB check script in CI).
3. Regenerating rent/Rentomojo for a period is a no-op; changing prices/assignments never changes closed or already-generated periods.
4. No API mutation possible without session; member cannot hit any admin endpoint (authz matrix test).
5. App loads offline after first visit; offline ops survive reload and sync after reconnect with no duplicates.
6. Initial JS ≤ 150 KB gz; Lighthouse perf ≥ 90, a11y ≥ 95, PWA installable on Android + iOS.
7. Light/dark/system work with no flash; all screens have loading/empty/error/success states.
8. AI disabled → all non-AI flows pass E2E.
9. Backup → wipe → restore yields identical balances and reports.
10. Every feature meets the Definition of Done in the brief.

## Phase 2 status (2026-12-05)

Done: monorepo, strict TS, shared package, financial engine, Fastify skeleton, PWA shell, design tokens, light/dark/system theme with no-flash inline script, responsive layout (sidebar / bottom nav + sheet), core components, dashboard preview on sample data computed by the real engine.

Decision D6: charts use a hand-rolled SVG/CSS bar + breakdown instead of Recharts for the dashboard (keeps initial JS at 88 KB gz). Recharts may be lazy-loaded on the Reports route in Phase 7 if needed.

Not yet built (scheduled later): DataTable, NotificationCenter content, auth, persistence. Non-dashboard routes show an honest "scheduled for Phase N" state.

## Phase 3 status (2026-12-05)

Done: auth (setup, login, sessions, devices, lockout), members, rooms, effective-dated rent schedules, room assignments, idempotent monthly rent generation with persisted per-member snapshots, categories, shared + extra expenses with multi-payer splits, revisions and voiding. Web: sign-in and first-run setup, Members, Rooms & Rent, Expenses, Extra Expenses (live split preview, excluded members shown), Settings (password, sign out, devices, theme).

Decision D7: SQLite through Node's built-in `node:sqlite` instead of better-sqlite3. pnpm 10 blocks native build scripts by default and the host would need a C++ toolchain; the built-in module needs nothing. Requires Node >= 22.13 on the host. It still prints an "experimental" warning on Node 24.

Decision D8: passwords hashed with Node's built-in scrypt (N=16384, r=8, p=1) instead of the argon2 package, for the same reason (no native build). Format is versioned (`scrypt$N$r$p$salt$hash`), so it can be upgraded later.

Decision D9: a room whose occupants are all on FIXED shares that do not add up to the room rent blocks rent generation with a clear error. The app refuses to guess who covers the gap.

Not yet: receipt upload (needs attachments, Phase 4+), category management UI (API exists), member detail page with balances (needs payments, Phase 4), dashboard on live data (Phase 7). Expense and member screens need the host online until Phase 5 adds offline storage.

## Phase 4 status (2026-12-05)

Done:
- Server: payments (idempotent, PENDING_VERIFICATION → VERIFIED/REJECTED, REVERSAL corrections, FIFO allocation), net balances, audit feed, Rentomojo inventory (items, price history, returns) and idempotent monthly bill draft/confirm.
- Web: Payments page (balances, record/verify/reverse), Rentomojo page (inventory, monthly bill), member detail page, expense share status badges, admin activity log in Settings.
- Theme: original "Grand Line" palette and wallpapers (light/dark).

Tests: engine 24, server 50, web 8 — all passing. Web build OK (precache 34 entries, ~451 KiB).
Next: Phase 5 — offline-first with Dexie and an outbox.

## Phase 5 status (2026-12-05)

Done:
- Dexie database on each device (`flatmate`): `cache` (last good GET per path), `outbox` (queued writes), `meta` (signed-in member).
- Reads are stale-while-revalidate: saved copy shows at once, fresh copy replaces it; offline the saved copy stays.
- Offline start-up: if the host is unreachable, the app opens with the member saved on this device.
- Outbox: expense and payment creates are queued when the host is unreachable and replayed oldest first.
  Replays are safe: the server dedupes by `idempotencyKey` (migration 0003 adds it to expenses; payments had it).
  A network error stops the replay to keep order; a host rejection marks that entry failed for retry or discard.
- Sync engine: checks `/health` on load, on reconnect, when the tab becomes visible, and every 30 s, then flushes.
- UI: offline banner, header sync badge with counts, "Changes on this device" in Settings, sign-out warns about unsent changes.
- A proxy answering 502/503/504, or 500 without a FlatMate error body, counts as "host unreachable".
- Sign-out wipes the device cache, outbox and saved member.

Online-only by design: edits, voids, verify/reverse payments, rent and Rentomojo generation, member and room changes.
They need the current `version` from the host, so queuing them would create conflicts. Phase 6 revisits this.

Tests: engine 24, server 51, web 17 — all passing.

## Phase 6 status (2026-12-05)

Done:
- `GET /api/v1/sync/pull?cursor=N&limit=500`: change feed from `change_logs` (seq, entity, recordId, op, version),
  filtered by `visible_to`. No cursor → start at the host head. Cursor ahead of host → `410 GONE` (database restored):
  devices drop saved copies, keep their outbox, and start again.
- `GET /api/v1/sync/events`: server-sent events nudge (`changed` + cursor) after every committed change; 25 s keep-alive.
- Web sync order: health → push outbox → pull feed → open event stream. Triggers: load, sign-in, reconnect,
  tab shown, live nudge (debounced 300 ms), every 60 s.
- Host serves the built PWA (`@fastify/static`, SPA fallback, hashed assets immutable, shell no-cache) and HTTPS
  from `FLATMATE_TLS_CERT`/`FLATMATE_TLS_KEY` with HSTS.
- `pnpm host:setup` (Tailscale IP + MagicDNS name, `tailscale cert`, writes `.env`, builds web) and `pnpm host`.
  Guide: `docs/HOST_SETUP.md`.
- Backups: admin `POST/GET /api/v1/admin/backups` (`VACUUM INTO`, newest 30 kept), Settings card;
  `scripts/restore-backup.sh` for offline restore (keeps the previous database).

Decision D10: the change feed carries record ids and versions, not record data. Devices cache whole API responses
(Phase 5), so on any change they refetch the open pages. This keeps one source of truth for read models (balances,
shares) on the host instead of re-implementing them on each device. Revisit if the flat's data grows large.

Push endpoint and conflict UI (§12–13): not built. Offline writes are limited to idempotent creates
(expenses, payments), which cannot conflict. Edits stay online-only with a version check (409 → reload).

Not verified here: two real devices on different networks over Tailscale (Tailscale is not installed on this machine).
Tests: engine 24, server 57, web 19 — all passing.

## Phase 7 status (2026-12-05)

Done:
- Server `reports` module: `GET /reports/monthly?month`, `GET /reports/trend?from&to` (max 36 months, empty months filled),
  `GET /reports/export.csv?from&to` (one row per expense, per-member share/covered columns, UTF-8 BOM,
  spreadsheet-formula cells neutralised). Only CONFIRMED expenses count; drafts and voids are excluded.
- "Covered" = what a member paid for the flat plus payments applied FIFO (oldest share first), the same allocation balances use.
- Dashboard now runs on live data: household/personal cards, 6-month stacked bars by expense type (click a bar to
  switch month), category breakdown, recent expenses with my share status, members by amount due with current room.
- Reports page: 3/6/12-month range, stacked spending chart, per-category trend with month-on-month change,
  monthly category and member tables, CSV download, and Print / Save as PDF (print stylesheet hides app chrome).
- Sample dashboard data removed.

Decision D11: PDF comes from the browser's print dialog with a print stylesheet, not a PDF library. Zero extra bytes,
selectable text, works offline. Charts stay hand-rolled (D6): Reports chunk 2.5 KB gz, Dashboard 3.1 KB gz.

Tests: engine 24, server 62 (5 new, incl. S16 report = ledger), web 17 — all passing.
Checked in the browser on a throwaway database with 6 months of data.

## Phase 8 status (2026-12-05)

Done:
- `GET /ai/status` (model and OCR availability), `GET /ai/insights` (+ forecast), `POST /ai/ask`, `POST /ai/scan-bill`.
- Assistant: six whitelisted read-only tools (`getMyBalance`, `getCategoryTotal`, `getUnpaidMembers`, `comparePeriods`,
  `getOutstandingByMember`, `getForecast`) run with the caller's flat and identity. A keyword planner (months in plain
  words, category aliases) handles common questions with no model; Ollama, when present, only picks a tool and its
  args, which are Zod-validated. Answer text and figures are produced by the tool, never by the model.
- Insights: per-category mean, MoM change, z-score; flags only changes ≥ ₹500 that are ≥ 2σ or ≥ 40%; "new" and
  "biggest item". Forecast: mean of last 3 complete months, range ±1σ over 6 months, recurring categories only,
  stated window and limitations.
- Bill scanner: image checked by magic bytes, ≤ 5 MB, client downscales to 2000 px JPEG; Tesseract via stdin (nothing
  written to disk); rule-based extraction of amount, bill/due dates (Indian formats), billing period, provider →
  category; model fills gaps when present, and an amount disagreement lowers confidence. Duplicate check by image
  sha256 (only the hash is stored, migration 0004) and same category + amount within ±1 month. Result is a draft
  that opens the normal expense form; nothing is saved without the user.
- Privacy: `FLATMATE_OLLAMA_URL` must be 127.0.0.1/localhost; `FLATMATE_AI=off` disables the model; scans rate-limited
  to 6/min per member.

Decision D12: the model never writes answer text or amounts. It routes to a tool or reads bill fields; deterministic code
does the rest. Answers stay correct on a small 3B model, and the feature works with no model at all.

Tests: engine 24, server 81 (19 new incl. S23: assistant figures equal reports/balances; model cannot call unknown
tools; bad args rejected), web 17 — all passing. Real Tesseract read a rendered BESCOM-style bill correctly.
Not verified here: Ollama (not installed on this machine), photo upload from a real phone camera.

## Phase 9 status (2026-12-05): production readiness

Security review and fixes:
- Authorization matrix test built from the app's own route registry: all 57+ API routes return 401 without a
  session (except health, setup status, setup, login); every mutation needs the CSRF header; members get 403 on all
  21 admin routes, and the admin list is checked against the code so a new route can't slip through.
- Web responses now carry a Content-Security-Policy (inline scripts allowed only by SHA-256 hash), X-Frame-Options
  DENY, COOP and a Permissions-Policy. Data folder 0700, database and backups 0600.
- Bug fixed: reversing a payment left its allocation rows behind. Balances were still correct (reads ignore reversed
  payments), but those rows could make a share look over-allocated to raw queries. Reversal now releases them and
  re-allocates the member's other payments, as voiding an expense already did.

Integrity and recovery:
- `pnpm check`: read-only ledger check (shares = payers = total for every live expense, no over-allocation,
  allocations only on counting payments and confirmed expenses, safety triggers present, foreign keys, SQLite
  integrity). Your real database passes.
- Backup → fresh host on the backup file → identical balances, reports, trend and CSV (automated test).

Performance:
- Dexie loads on first use instead of in the start-up bundle: initial JS 125 → 92.5 KB gzip.
- Build writes brotli and gzip copies; the host serves them (`preCompressed`). Main chunk 284 KB → 82 KB on the wire.
- Lighthouse (mobile emulation): performance 98, accessibility 100, best practices 96; installable PWA in Chrome.

Final sanity run (`pnpm sanity -- --lighthouse`): 23/23 checks passed, see `docs/testing/SANITY_REPORT.md`.

Acceptance criteria (§22):

| # | Criterion | Status |
|---|---|---|
| 1 | Scenarios and business rules have automated tests | Mostly. Tests tagged by scenario/rule exist across engine and server; no separate traceability document. |
| 2 | Σshares = Σpayers = total | Yes: `pnpm check`, integrity test, sanity run |
| 3 | Regenerating rent/Rentomojo is a no-op; history unchanged | Yes: tests + sanity run |
| 4 | No mutation without session; members blocked from admin endpoints | Yes: full route matrix test |
| 5 | Offline after first visit; offline writes sync once, no duplicates | Yes for logic (client tests, idempotent replay, browser check in Phase 5). No Playwright E2E. |
| 6 | Initial JS ≤ 150 KB gz; Lighthouse perf ≥ 90, a11y ≥ 95; installable | Yes: 92.5 KB, 98, 100, installable in Chrome. iOS install not verified. |
| 7 | Theme with no flash; all states | Yes |
| 8 | AI off → all other flows work | Yes: sanity run uses `FLATMATE_AI=off` |
| 9 | Backup → wipe → restore = identical | Yes: automated test |
| 10 | Definition of Done | See gaps below |

Known gaps (not done, by decision or pending):
- Backups are plain SQLite copies with 0600 permissions, not encrypted with a passphrase (§14 asked for AES-GCM).
- Passwords use scrypt (D8) instead of argon2id; sessions have a fixed 30-day expiry, not sliding.
- No Playwright E2E suite; the sanity run drives the real host over HTTP instead.
- Not tested on real devices: two phones over Tailscale on different networks, iOS install, Ollama.
- Defaults D2–D5 confirmed by the user on 2026-12-05.
