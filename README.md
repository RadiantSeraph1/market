# DwaLive

A shop for people in Ghana who sell on live video. The seller says a code; the buyer types it and buys.

- [Plan and architecture](docs/plan/README.md)
- [Progress](docs/PROGRESS.md)
- [Design prototype](docs/design/README.md)

## Run it on your computer

Needs Node 22.18 or newer and PostgreSQL 16.

```bash
npm ci
npm run db:start     # a private database in .data/
npm run db:migrate
npm run db:seed      # an invented shop with stock photos
npm run dev
```

Then open `http://localhost:5173/s/adwoas-closet` and type `D07`.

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
| `server/` | The rules: shops, codes, stock. Pages only call these. |
| `server/db/migrations/` | The database, as numbered SQL files. Add a new file; never edit a released one. |
| `tests/` | Rules, database and browser tests |

Nothing here is hosted, and no payment provider is connected. This repository is public: never commit passwords, keys, or any customer's or seller's details.
