# 2. Architecture

## Shape

One TypeScript application, one PostgreSQL database, one background worker. No microservices, no separate API project, no Redis.

```mermaid
flowchart LR
  B[Buyer phone] --> W
  S[Seller phone] --> W
  A[Platform staff] --> W
  W[Web app<br/>pages, API, webhooks] --> DB[(PostgreSQL)]
  K[Worker<br/>expiry, reconciliation,<br/>photos, messages] --> DB
  W --> P[Paystack<br/>test mode]
  P -- signed webhook --> W
  K --> P
  B -. photos .-> R[Photo storage + CDN]
  K --> R
  K --> M[SMS / email]
```

## Stack

| Layer | Choice | Why | Considered |
|---|---|---|---|
| Web | React Router (framework mode), TypeScript | Pages are rendered on the server and forms work before scripts load, which suits slow phones; runs as an ordinary Node server | **Next.js**: capable, but more machinery than needed. **SvelteKit**: smaller pages, fewer developers to hire later. |
| Database | PostgreSQL 16+ | Stock and money need real transactions and locks | Firebase and similar: poor fit for this |
| Database access | Drizzle, plus SQL functions for stock and payment | Typed queries; the critical rules live in one tested place | Prisma |
| Background jobs | pg-boss (uses the same database) | A job can be saved in the same transaction as the order | Redis queue: another service to run and pay for |
| Login | Better Auth, stored in our database | Sessions, two-factor and recovery codes without a per-user fee | Hosted login services |
| Photos | Cloudflare R2 | No charge for downloads | S3 |
| Hosting | Render, Frankfurt | Always-on server, worker and database with point-in-time recovery | See below |
| Email / SMS | Resend / a Ghanaian SMS provider | Behind a small interface so either can be swapped | Decided at decision 11 |
| Tests | Vitest, Playwright, real PostgreSQL | Concurrency cannot be tested with a fake database | |

Exact versions are pinned when the project is created, using current stable releases.

### Hosting comparison

| Option | Fit |
|---|---|
| **Render** (recommended) | Everything in one place, fixed prices. Free servers sleep after 15 minutes and free databases are deleted after 30 days, so **free plans are for previews only**. |
| Railway | Similar and good; usage-based billing is harder to predict |
| Vercel + Neon | Good for pages, but the always-on worker and live updates need extra parts. Vercel directs businesses to its paid plan. |
| Supabase | Good value database; free projects pause after a week idle. Still needs a host for the app. |

Moving between these is straightforward: the app is a standard Node server and a standard PostgreSQL database.

## Project structure

```
app/
  routes/
    shop/          public storefront, live, cart, checkout, tracking
    seller/        seller dashboard
    admin/         platform console (separate hostname and login)
    api/           webhooks, live updates, health
  components/      shared design system
server/
  orders/ stock/ payments/ live/ shops/ staff/ messages/
  payments/providers/   paystack.ts, fake.ts (for tests)
  db/                   schema, migrations, tenant wrapper
worker/                 job handlers
tests/                  unit, integration, e2e, load
docs/                   this plan, progress register, runbooks
```

`server/` holds all rules. Routes only read input, call it, and render.

## Routes

`POST` routes accept a form or JSON and are protected against cross-site requests.

| Area | Route | Purpose |
|---|---|---|
| Public | `GET /s/:shop` | Shop, code box, current live |
| | `GET /s/:shop/:code` | Code lookup: product, or a choice if it repeats |
| | `GET /s/:shop/p/:product`, `/live/:id` | Product; collection |
| | `GET /s/:shop/live/stream` | Live spotlight and stock (server-sent events) |
| | `POST /s/:shop/checkout/quote` | Server-calculated totals |
| | `POST /s/:shop/checkout` | Create order, reserve stock, return payment link |
| | `GET /o/:token`, `/o/:token/status` | Tracking page; payment status |
| | `POST /o/:token/retry`, `/cancel` | New payment attempt; release stock |
| | `POST /orders/find` | Re-send tracking link; same reply whether or not it exists |
| Buyer | `/account`, `/account/orders`, `/account/addresses`, `/account/claim` | Optional account |
| Seller | `/seller/{home,products,stock,live,orders,payments,settings}` | Dashboard; actions post to the same address |
| | `POST /seller/live/:id/spotlight` | Show next product |
| | `GET /seller/orders/export.csv` | Export |
| Admin | `/admin/{overview,sellers,listings,orders,reconciliation,refunds,disputes,staff,audit,reports,settings}` | Console |
| System | `POST /webhooks/paystack` | Signed payment events |
| | `GET /healthz` | Health check |

`:shop` words such as `admin` and `api` are reserved. Live updates fall back to checking every 5 seconds if the connection drops.

## Who can do what

**V** view · **E** act · **–** no access. The server checks every request; hiding a button is never the control.

| Area | Owner | Operations | Moderation | Support | Finance | Reporting |
|---|---|---|---|---|---|---|
| Overview and reports | V | V | V | – | V | V |
| Sellers | E | E | V | V | V | – |
| Suspend a shop | E | E | E | – | – | – |
| Listings and reports | E | V | E | V | – | – |
| Orders | V | V | – | V | V | – |
| Buyer contact details | V | V | – | V, when opened, logged | – | – |
| Refunds | E | – | – | Request | Approve | – |
| Reconciliation and settlements | E | V | – | – | E | V, totals only |
| Disputes | E | E | – | E | V | – |
| Payout destination | Approve change | – | – | – | Request change | – |
| Staff and roles | E | – | – | – | – | – |
| Settings and feature flags | E | – | – | – | – | – |
| Audit log | V | Own actions | Own actions | Own actions | Own actions | – |

**Preventing self-promotion**
- Only the owner can invite or change roles, and an invitation cannot contain the owner role.
- The database allows one owner and refuses to demote or remove them. The first owner is created by a one-time server command, not a web page. A handover is a documented manual procedure.
- Revoking someone ends their sessions immediately.
- Nobody approves their own refund request or payout change.

## Keeping sellers apart

Three independent layers:

1. **Server code** takes the shop from the logged-in membership, never from the request.
2. **PostgreSQL row-level security** shows each request only one shop's rows. If the code forgets to say which shop, it sees nothing.
3. **Linked keys** stop an order from pointing at another shop's product.

Seller requests also use a database login that *cannot* write payment status, stock counts or fees, even if the code has a bug. Admin and background work use a separate login. This was tested; see [07 Testing](07-testing.md).

## Security and privacy

| Topic | Approach |
|---|---|
| Staff login | Two-factor required, 30-minute idle limit, fresh code for sensitive actions, separate hostname and cookie |
| Passwords and links | Modern password hashing; tracking links are long random tokens, stored only as hashes and kept out of logs and search engines |
| Secrets | Held in the host's secret store; test and live keys separate; never in the code or database |
| Payment pages | Paystack-hosted; we never receive card data |
| Abuse limits | Per-phone and per-connection limits on checkout, login codes and order lookup. Limits must be generous per connection, because many buyers share one mobile network address. |
| Stock hoarding | Maximum quantity per item, and at most two unpaid reservations per phone number |
| Photos | Shrunk on the phone; server checks real file type and size, re-creates the image and strips location data |
| Errors | Plain message plus a reference code for buyers; details only in private logs, with phone numbers masked |
| Personal data | Collect only what an order needs; stated retention periods; export and deletion process. Hosting is outside Ghana, so the privacy notice and lawyer should cover that. |
| Backups | Point-in-time recovery plus a nightly encrypted copy with a different provider; a restore is rehearsed before the pilot |
| Monitoring | Alerts for webhook failures, stuck payments, unresolved cases and stock-count mismatches |
