# DwaLive

A shop for people in Ghana who sell on live video. The seller says a code; the buyer types it and buys.

- [Plan and architecture](docs/plan/README.md)
- [Progress](docs/PROGRESS.md)
- [Running it: settings, backups, what to do when things break](docs/OPERATIONS.md)
- [Design prototype](docs/design/README.md)

## Run it on your computer

Needs Node 22.18 or newer and PostgreSQL 16.

```bash
npm ci
npm run db:start     # a private database in .data/
npm run db:migrate
npm run db:seed      # an invented shop with stock photos
npm run dev
npm run worker       # in a second window: confirms payments, sends messages, frees unpaid stock
```

Then open `http://localhost:5173/s/adwoas-closet` and type `D07`.

| Also | Where |
|---|---|
| Codes and texts, which never leave your computer | `/dev/inbox` |
| The sample seller | Sign in at `/sell` as `adwoa@example.com` |
| The pretend payment page | Opens by itself when you pay |
| The console | `npm run staff:owner -- you@example.com "Your name"`, then `/staff` |
| Some invented orders | `node --env-file=.env scripts/sample-orders.ts` |

## Check it

```bash
npm run typecheck
npm test             # rules and database, against real PostgreSQL
npm run build && npm run test:e2e
```

## Where things are

| Folder | What |
|---|---|
| `app/` | Pages, components and styles |
| `server/` | The rules: shops, codes, stock, orders, payments, staff. Pages only call these. |
| `server/worker/` | The program that confirms payments, sends messages and refunds, and frees unpaid stock |
| `server/db/migrations/` | The database, as numbered SQL files. Add a new file; never edit a released one. |
| `tests/` | Rules, database and browser tests |

Nothing here is hosted, and no payment provider is connected. This repository is public: never commit passwords, keys, or any customer's or seller's details.
