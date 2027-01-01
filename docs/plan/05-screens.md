# 5. Screens

All screens are designed first at 360 pixels wide. Lists become tables and forms gain a side summary from about 900 pixels. Every page also has the shared states listed at the end.

## Public and buyer

| # | Screen | Main action | Particular states |
|---|---|---|---|
| 1 | Landing page | Create your shop | – |
| 2 | Shop | **Enter code** | Live now / no live / shop closed / no products |
| 3 | Live collection | Enter code; tap item | "Showing now" card when spotlight is used; ended but still shoppable |
| 4 | Code result | Choose size | Not found, with close matches; found in two lives; removed |
| 5 | Product | Buy now | Pick a size first; low stock; sold out; someone is paying for the last one |
| 6 | Cart (one shop) | Checkout | Empty; price changed; item sold out |
| 7 | Checkout (one page) | **Pay GHS …** | No delivery to this area; item just sold out; offline |
| 8 | Waiting for payment | Approve on your phone | Pending with time left; failed, try again; expired |
| 9 | Order confirmed | Save tracking link | "Delivery not yet arranged" note |
| 10 | Order tracking | Contact seller | Every payment and fulfilment state; refund progress |
| 11 | Find my order | Send me the link | Same reply whether or not it exists |
| 12 | Report or get help | Submit | Received, with reference |
| 13 | Buyer sign-in | Send code | Wrong or expired code; too many tries |
| 14 | Buyer account: orders, addresses, preferences, add past order | – | No orders yet |
| 15 | Policies, privacy, terms, install help | – | Different steps for iPhone, Android and TikTok's browser |

**Checkout order:** items → how you'll get it (three options with the price effect of each) → name and phone → total due now. The button always carries the exact amount.

## Seller

Bottom bar: **Home · Orders · Live · Products · More**

| # | Screen | Main action | Particular states |
|---|---|---|---|
| 16 | Sign up and sign in | Continue | Code expired |
| 17 | Shop setup (5 short steps) | Next | Resume where you stopped; address taken |
| 18 | Home | See orders to pack | First-day checklist; payments not set up |
| 19 | Products | Add product | None yet; filters for draft, live, sold out |
| 20 | Product editor | Publish | Photo uploading or failed; draft saved |
| 21 | Size/colour grid | Set stock | Quick fill for all sizes |
| 22 | Stock and history | **Sold offline −1** | Buyer is paying for this one |
| 23 | Live sales list | New live sale | None yet, with a short explanation |
| 24 | Live sale builder | Publish collection | Codes assigned in order; draft product warning |
| 25 | Code sheet | Save as image or print | Large codes to read from while streaming |
| 26 | Live helper (optional) | **Show next product** | Reconnecting; stock and paid counts |
| 27 | Live results | Open packing list | No orders; payments still pending |
| 28 | Orders | Open next to pack | Filters by payment, delivery method and live |
| 29 | Order detail | Next fulfilment step | Delivery paid / not collected banner; needs decision |
| 30 | Packing list | Tick packed; export CSV | Nothing to pack |
| 31 | Payments and payouts | – | Test mode; payout on hold; refund deducted |
| 32 | Shop editor and share link | Save; share to WhatsApp | Preview |
| 33 | Delivery, pickup and policies | Save | No option enabled |
| 34 | Account, security, payout details | Save | Change waiting for approval |

**During a live, a seller touches nothing.** Screens 25 and 26 are optional.

## Platform console

Separate address and login. Designed for a laptop, usable on a phone for urgent work.

| # | Screen | Main action | Who |
|---|---|---|---|
| 35 | Staff sign-in, two-factor, accept invitation | Continue | All staff |
| 36 | Overview: sales value, platform revenue, open cases | Open oldest case | See role table |
| 37 | Sellers and seller detail | Suspend / restore | Operations, moderation |
| 38 | Listings and reports | Remove / dismiss | Moderation |
| 39 | Orders and order detail | Open timeline | Operations, support, finance |
| 40 | Reconciliation cases | Resolve with note | Finance |
| 41 | Refunds | Approve / reject | Finance |
| 42 | Disputes and chargebacks | Reply / escalate | Support, operations |
| 43 | Staff and roles | Invite / revoke | Owner |
| 44 | Audit log | Filter / export | Owner |
| 45 | Reports | Export CSV | Finance, reporting |
| 46 | Settings and feature flags | Change with reason | Owner |

Sensitive actions show exactly what will happen ("Refund GHS 120.00 to buyer of order K7M2QX"), require a reason, ask for a fresh code, and are logged.

## States every screen has

| State | Behaviour |
|---|---|
| Loading | Page outline appears at once; no full-screen spinners |
| Empty | One sentence and the next action |
| Error | What went wrong, what to do, reference code |
| Offline | Banner; browsing already-loaded pages is allowed, **Pay is disabled** with "You're offline. Nothing has been charged." |
| Out of date | Stock shown is refreshed on return to the page; the server checks again at Pay |

## Visual direction

To be drawn in Phase A for your approval; this is the starting point.

- **The code is the signature.** Each product code is set very large in kiosk-sign lettering, over the photo of the item. It looks the same on the shop page, the helper screen, the code sheet and the packing list. It is what the seller says and the buyer looks for.
- **Photos do the selling.** They run the full width of the phone, with square corners and thin gaps. Order cards, sheets and the floating menu are rounded, because they sit above the page. Sellers see the item's photo on every order, not only a number.
- **Sobolo red** (`#8c0d3c`) for main actions and big moments, with blush, white and black. Green only for paid or done, amber for warnings, burnt orange for errors and sold out. It is much darker than the reds, yellows and blues of the mobile networks, so nobody mistakes us for MoMo.
- **Status is never colour alone.** Every status has a word and an icon.
- **Type:** Bowlby One for codes and a few large words; Hanken Grotesk for everything else. Together about 45 KB, downloaded once.
- **The code box stays at the bottom** of the shop page, where a thumb reaches it.
- **Wording:** short, plain English. "Paid", "Pack this", "Sold offline". Prices always "GHS 120.00".
- **Headlines say what is happening:** "3 paid orders to pack, and 1 to decide." Then the seller sees the orders as photo cards to swipe, with a strip of names that follows, and one "Needs you" list.
- **The seller menu floats.** It shrinks to icons while scrolling down and returns when scrolling up.
- **Sheets for sensitive actions.** Ending a live or asking for a refund slides up a sheet that says what will happen first.
- **Item photos stay clear.** On an item's own page the code, name and price sit below the photo, not over it.
- **Movement explains something:** the tapped photo grows into its page, sheets slide up, the live code changes. All of it is off when the phone asks for reduced motion.
