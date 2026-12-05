# FlatMate

Shared living, simplified. A private, offline-first app for one flat of four: room rent, shared bills,
Rentomojo rentals, extra expenses, payments, balances, reports and an optional local AI helper.

There is no cloud server. One flatmate's computer (the **host**) keeps the data in a single SQLite file and serves
the app. Everyone else connects over Tailscale from anywhere. Phones keep a copy and keep working offline.

## Quick start (development)

Needs Node.js 22.5+ and pnpm 10.

```bash
pnpm install
pnpm dev:server
pnpm dev:web
```

Open <http://localhost:5173>. The first visit creates the flat and its admin.

## Run it for the flat

```bash
pnpm host:setup
pnpm host
```

Full guide (Tailscale, HTTPS, phones, backups, AI): [docs/HOST_SETUP.md](docs/HOST_SETUP.md).

## Commands

| Command | What it does |
|---|---|
| `pnpm test` | All automated tests (financial engine, server, web) |
| `pnpm typecheck` | Strict TypeScript across the monorepo |
| `pnpm sanity` | End-to-end sanity run on a throwaway database; writes `docs/testing/SANITY_REPORT.md` |
| `pnpm sanity -- --lighthouse` | Same, plus Lighthouse performance, accessibility and PWA install checks |
| `pnpm check` | Read-only ledger integrity check on the real database |
| `pnpm host:setup` | Tailscale address, HTTPS certificate, `.env`, web build |
| `pnpm host` | Build the web app and start the host |
| `bash scripts/restore-backup.sh <file>` | Restore a backup (host stopped) |

## Layout

```
apps/web                 React + Vite PWA (Zustand, Dexie, Radix, hand-rolled CSS tokens)
apps/server              Fastify + node:sqlite host API
packages/financial-engine  Integer-paise money maths: splits, rent, balances, settlements
packages/shared          Zod schemas and DTOs shared by web and server
docs/architecture        Blueprint, decisions D1–D12, phase status
docs/testing             Sanity report
scripts                  Host setup, restore, sanity run, build compression
```

## Money rules in one paragraph

All amounts are integer paise. Splits use largest-remainder allocation, so shares always add up to the total
exactly. Payments are append-only; mistakes are reversed, never edited. Payments cover a member's oldest unpaid
shares first. Rent and Rentomojo bills are generated per month and never change once generated or confirmed.
Every change is in an append-only audit log.
