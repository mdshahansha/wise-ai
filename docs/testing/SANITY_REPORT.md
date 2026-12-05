# FlatMate sanity report

Run: 2026-12-05T10:28:48.814Z · 45 s · Node v24.5.0 · darwin
Result: **ALL PASSED** (23/23 checks)

| | Check | Detail |
|---|---|---|
| ✅ | Typecheck (strict TS, all packages) | 0 errors |
| ✅ | Automated tests (engine, server, web) | packages/financial-engine test: Tests 24 passed (24); apps/web test: Tests 17 passed (17); apps/server test: Tests 87 passed (87) |
| ✅ | Production build |  |
| ✅ | Initial JS ≤ 150 KB gzip | 92.5 KB across 2 file(s) |
| ✅ | Route chunks lazy-loaded | index 92.4 KB, dexieDb 32.0 KB, api 13.6 KB, RentomojoPage 4.8 KB, AiPage 4.6 KB, RoomsPage 4.0 KB |
| ✅ | Host starts (AI off, HTTPS off, throwaway data) | http://127.0.0.1:8795 |
| ✅ | Web app served with security headers | shell, CSP with script hash, frame denial, SW + manifest |
| ✅ | First-run setup and four members sign in | 1 admin + 3 members; wrong password rejected |
| ✅ | Rooms, assignments and rent generation (idempotent) | ₹18,000 for 2026-11; regenerate = no-op |
| ✅ | Shared bill, extra expense with selected members and multiple payers | ₹2,400.01 split 4 ways to the paisa; party excludes Riya; member blocked from household bills |
| ✅ | Offline replay safety: same idempotency key creates once | replayed create returned the original |
| ✅ | Payments: record, verify, reverse; balances and settle-up | nets sum to 0; 3 settle-up transfer(s) |
| ✅ | Rentomojo: inventory, draft bill, confirm (idempotent) | ₹1,800 confirmed; second confirm refused; regenerate leaves it unchanged |
| ✅ | Reports: monthly = ledger, trend, CSV export | 5 expenses, ₹24600.01 total, CSV ok |
| ✅ | AI off: assistant, insights and status still answer without a model | rules mode; OCR available |
| ✅ | Sync feed and live event stream | 1 change(s) after cursor 24; SSE ok |
| ✅ | Authorization spot checks | anonymous 401, member→admin 403, CSRF header enforced (full matrix in automated tests) |
| ✅ | Backup created by admin | flatmate-20261205-102821.sqlite, 352 KB |
| ✅ | Ledger integrity check (shares = payers = total, allocations, triggers, FK, SQLite) | ✓ Ledger consistent: /var/folders/mb/318w8dyd1s59dbq0k46ckz1c0000gn/T/flatmate-sanity-MOiSkt/flatmate.sqlite (node:71170) ExperimentalWarning: SQLite is an experimental feature and might change at any time (Use `node --trace-warnings ...` to show where the warning was created) |
| ✅ | Lighthouse performance ≥ 90 (sign-in page, mobile emulation) | 98 |
| ✅ | Lighthouse accessibility ≥ 95 | 100 |
| ✅ | Lighthouse best practices | 96 |
| ✅ | PWA installable (manifest + service worker, real Chrome) | installable |

Throwaway database, removed after the run. AI was switched off for the HTTP smoke run.
Regenerate with `pnpm sanity` (add `-- --lighthouse` for Lighthouse).
