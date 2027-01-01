# 1. Requirements

Your brief is the source of truth. **Phase** refers to [06 Milestones](06-milestones.md).

## People

| Who | Account | Can do | Cannot do |
|---|---|---|---|
| Buyer | Optional | Buy as a guest, track an order by secure link; with an account, see history and saved addresses | See anyone else's order |
| Seller | Required | Run their own shop, stock, lives and orders | See another shop; change stock records or payment status directly |
| Shop assistant *(later)* | Invited by seller | Orders and live spotlight only | See payouts, change settings, invite others |
| Platform staff | Invited by owner | Only what their role allows | Grant roles, see payment secrets, edit paid orders |
| Platform owner | One, set up by hand | Everything above, plus invite and revoke staff | Be demoted or removed from inside the app |

## Functional requirements

### Accounts and onboarding
| ID | Requirement | Phase |
|---|---|---|
| A1 | Seller sign-up with email and phone, confirmed by code | B |
| A2 | Onboarding: shop name, city/area, contacts, delivery zones, pickup details, policies, optional social links. Progress is saved at each step. | B |
| A3 | Shareable shop address; old addresses keep working after a rename | B |
| A4 | Owner invites, assigns roles to and revokes staff; mandatory two-factor login for all staff | B (basic), E (console) |
| A5 | Optional buyer account with history, saved addresses and preferences | D |
| A6 | Attaching an old guest order requires proving control of the phone or email **on that order**. Having the link is not enough, because links get shared. | D |

### Storefront and live selling
| ID | Requirement | Phase |
|---|---|---|
| L1 | Shop page with a large code box at the top, then the current live collection | B–C |
| L2 | Seller builds a collection; codes are assigned automatically (D01, D02…) and can be edited | C |
| L3 | Forgiving code entry: `d7`, `D 07` and `D-07` all find D07 | C |
| L4 | **Codes repeat between lives.** The current live wins. If D07 also exists in an older open collection, the buyer sees a one-line choice, so replays still work. | C |
| L5 | Seller needs no app during the live; orders, payment and stock run unattended | C–D |
| L6 | Optional helper screen with **Show next product**; open shop pages update straight away | C |
| L7 | After the live: paid orders, remaining stock, packing list; collection stays shoppable | C–D |
| L8 | Direct links to a product, code or collection, for WhatsApp and Instagram | C |

### Products and stock
| ID | Requirement | Phase |
|---|---|---|
| S1 | Products with photos, up to two kinds of option (size and colour by default; a seller can rename them, e.g. *Storage*), or none; SKU, GHS price; draft, publish, unpublish, sold out, restock | B |
| S2 | Stock tracked per variant, with a permanent history of every change | B |
| S3 | One-tap "sold offline"; it cannot take an item a buyer is currently paying for | B |
| S4 | Low-stock alerts | B |

### Checkout, delivery and orders
| ID | Requirement | Phase |
|---|---|---|
| O1 | Guest checkout with name and phone; no login or install | D |
| O2 | Exactly three choices: **Pickup** (items only), **Arrange delivery later** (items only), **Pay for delivery now** (items plus the seller's set fee for that area) | D |
| O3 | Every total calculated on the server and identical on checkout, receipt and dashboards | D |
| O4 | "Arrange later" states that delivery is *not priced, booked or paid*, and asks consent to share contact details with the seller | D |
| O5 | "Pay now" shows the seller **"Delivery paid: do not collect again"**. The delivery choice cannot change after checkout starts. | D |
| O6 | Payment status and fulfilment status always shown separately | D |
| O7 | Secure tracking link; lost links are re-sent only to the contact on the order | D |
| O8 | Packing lists and CSV export, grouped by live and delivery method | D |
| O9 | Refunds, disputes and payment exceptions handled with a full record | D–E |

### Platform console
| ID | Requirement | Phase |
|---|---|---|
| P1 | Overview separating **sales value (GMV)** from **platform revenue** | E |
| P2 | Sellers, listings, orders, reconciliation, refunds, disputes, staff, audit log, reports, settings, feature flags | E |
| P3 | Search, filters, page-by-page lists, export; sensitive actions ask for a reason and a fresh two-factor code | E |
| P4 | Paid orders cannot be edited; corrections are new, attributed entries | D–E |

### App behaviour
| ID | Requirement | Phase |
|---|---|---|
| W1 | Installable on iPhone (Add to Home Screen) and Android; never required | F |
| W2 | Stock, orders and payment status are never cached; offline checkout is blocked with a clear message | F |

## Quality targets

These are proposed targets, to be measured rather than assumed.

| Area | Target |
|---|---|
| Speed | Shop page usable within 3 seconds on a slow 3G profile and a low-end Android |
| Page weight | First view under 150 KB before photos; each listing photo under 60 KB |
| Buying | Code to payment page in 5 taps or fewer, excluding typing |
| Accuracy | Zero oversells and zero wrong payment records in tests and pilot |
| Accessibility | WCAG 2.2 AA contrast, 44-pixel tap targets, full keyboard use |
| Availability | An open checkout survives a server restart |

**TikTok's built-in browser matters most.** Bio links open inside TikTok, not Chrome or Safari. That browser may block installation, keep separate cookies, and behave differently when returning from Paystack. It is a test target from Phase C.

## Banned products (draft)

General goods are allowed. This draft needs your review, a lawyer's, and a check against Paystack's own list, which I have not been able to open.

Medicines and supplements · alcohol, tobacco and vapes · drugs · weapons and ammunition · adult products · counterfeit or stolen goods · live animals and wildlife products · skin-bleaching products · fireworks and hazardous chemicals · money, gift cards, SIM cards and investments · gambling · ID documents · anything illegal in Ghana.

Every product page has a **Report** link, and moderators can remove a listing at once.

## Seller verification

| Check | What it proves | Cost and effort | Drawbacks |
|---|---|---|---|
| Email code | Controls the inbox | Nearly free; Phase B | Weak; some sellers rarely use email |
| Phone code | Controls the number | About GHS 0.035 each; Phase B | SMS cost, needs limits against abuse |
| Declared location | Nothing by itself | Free | Must be labelled "stated by seller" |
| Manual review | A person looked at the shop and socials | Roughly 10–15 minutes of staff time per seller (my estimate) | Does not scale past about 100 sellers without help |
| Identity check | Matches an ID to a person | Paid service or staff time; price not researched | Sensitive data, legal duties, sellers drop out |

**Decided:** email code, phone code and manual review for the pilot. The data model stores each check separately with its own state, so stronger checks can be added without rework. Anything stronger needs your approval first.

**Wording rule:** the interface may say "Phone confirmed". It must never say "Verified seller" on the strength of contact checks. Paystack's own identity checks still apply before real payouts and are separate from all of this.
