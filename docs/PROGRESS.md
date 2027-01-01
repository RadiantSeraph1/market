# Progress register

| Phase | Status | Notes |
|---|---|---|
| Plan | **Approved 2026-12-31** | See [the plan](plan/README.md) |
| A. Design | **Done** | [Prototype](design/README.md) for buying and selling. Later screens were designed as they were built. |
| B. Shops, products, stock | **Built** | Sign-up, setup, delivery, policies, products, photos, stock history |
| C. Live collections and codes | **Built** | Codes, code sheet, optional "show next product", finished lives stay on sale |
| D. Checkout and test payments | **Built, not tried with Paystack** | Cart, guest checkout, three ways to get it, order pages, packing, money, buyer accounts. Payments have only run against our own pretend payment page. |
| E. Platform console | **Built** | Two-step sign-in, five roles plus owner, shop opening, reports, orders, refunds, problems, team, record, numbers, switches |
| F. Installable app and pilot readiness | **Part done** | Installable, offline page, accessibility scan, load and slow-phone checks, backup rehearsed. Left: real phones, TikTok's browser, and keys for email, texts, photos and Paystack. See [Operations](OPERATIONS.md). |
| G. APK and social | Not started | After the pilot |

## Decisions made

| Date | Decision |
|---|---|
| 2026-12-31 | Working name: **DwaLive**. |
| 2027-01-01 | Web address **dwalivegh.com** (not bought yet). Texts by **mNotify**. Host on **Vercel**, free while setting up, paid as demand grows. The business and its Paystack account are registered. |
| 2026-12-31 | Plan approved, with the choices listed in [the plan](plan/README.md#decided-by-the-owner-31-december-2026). |

## Log

| Date | What happened |
|---|---|
| 2026-12-31 | Plan written. Proposed schema tested on a local PostgreSQL 16; no application code, deployment or paid service. |
| 2026-12-31 | Owner approved the plan and made the first decisions. Batch A1 prototype built. |
| 2026-12-31 | Owner said the first look felt AI-generated. All 27 screens redesigned around real photos and large live codes. |
| 2026-12-31 | Prototype revised using the owner's design skills (MengTo/Skills: `no-ai-design-slop`, `audit-ai-design-slop`) and ideas from a reference video the owner sent. |
| 2026-12-31 | Owner asked to start coding. Batch B1 built: a running website with shop, code lookup and item pages for phone and computer, reading a real database. Not hosted anywhere. |
| 2026-12-31 | Batches B2, B3 and C built: seller accounts, products, photos, stock, live selling. |
| 2026-12-31 | Batch D built. Testing found that two quick taps on "Try again" could open two payment pages for one order; fixed, and now tested with eight taps at once. |
| 2026-12-31 | Batch E built: the console, refunds, buyer problems, item reports. |
| 2026-12-31 | Buyer accounts, front page and installable app built. Backup restored to a separate database with matching totals. |
| 2026-12-31 | From the owner's "6 fixes for a messy app" video: one filter button, orders ticked and packed together, one round add button, staff actions behind "More". |
| 2026-12-31 | Owner approved a private test version. Rehearsing it found that every form would have been refused behind a web host; fixed with our own small web server. |
| 2026-12-31 | First try on a real iPhone: leaving to look up the code and coming back lost the code box. Sellers, buyers and staff now keep their place for the 10 minutes a code works. |
| 2027-01-01 | Lighter first load: scripts squeezed once at build, a smaller front photo for phones, unused font weights removed. Install steps now differ for Safari and other iPhone browsers. |
| 2027-01-01 | Owner asked for the real thing. Built: packing for Vercel with no always-on worker, email through Resend, texts through mNotify, photos in Vercel Blob, and a passcode for the real site until it opens. Also fixed: if a code can't be sent, people are now told. Nothing new is online and no keys are connected. |

## Measured on 2026-12-31, on the build machine

| What | Result |
|---|---|
| 100 buyers, one item left | One order; 99 told it is sold out; no deadlocks |
| 300 phones watching a live while 60 load pages non-stop for 20 seconds | 205 pages a second, none failed, 95% within 355 ms |
| Shop page on slow 3G with a slow processor | Words in 1.9 s, main photo in 3.7 s |
| First view before photos | 149.6 KB on 1 January 2027, just inside the 150 KB target (was 179 KB). 104 KB of it is scripts. A test fails if it grows past 155 KB. |
| Automatic accessibility scan (WCAG 2.1 AA), 16 pages | No faults. A person still needs to try it with a screen reader. |

## Changed from the plan

- On Vercel there is no worker: the same jobs run just after each visit, plus once a day. A server of our own can still run the worker.
- The worker checks database tables on a timer instead of using pg-boss: one fewer part, same guarantees.
- A fourth database login just for staff. The console lives at `/staff`, not `/admin`.
- Staff invitations carry no secret link. Signing in with a code sent to the invited email proves the inbox.
- A shop's first payout account needs the owner. Any later change needs two people.
- Seller payouts (settlements) are not imported from Paystack yet; that needs a test account.
