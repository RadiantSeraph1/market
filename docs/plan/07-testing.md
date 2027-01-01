# 7. Testing

## Already tested

I loaded [the first migration](../../server/db/migrations/0001_initial.sql) into PostgreSQL 16 and ran the stock and payment rules against it. This tests the **database design only**. Nothing was sent to Paystack.

| Test | Result |
|---|---|
| Concept note's 100-dress example | Matches: 98/2, 95/2, then 95/0 (available/reserved) |
| 100 simultaneous buyers, one item left | 1 reserved, 99 refused |
| Same payment delivered 30 times at once | Counted once, 29 ignored |
| Late payment, item still there | Confirmed |
| Late payment, item sold | Flagged, no oversell |
| Payment after buyer cancelled | Flagged, stock untouched |
| Two payments for one order | First counted, second flagged |
| 200 payments racing 200 expiries | All 200 confirmed, stock exactly 0 |
| 2,000 mixed checkouts from 40 connections, items in different orders | No deadlocks; stock equals its history |
| Wrong amount reported | Not marked paid |
| Editing a paid total, deleting history, over-refunding | Refused |
| Fee on an arrange-later order | Refused |
| Second owner, demoting owner, inviting an owner | Refused |
| Shop B reading or changing shop A | Sees nothing, changes nothing |
| Seller login marking orders paid, setting stock, approving refunds, changing payout or suspension | Refused |

Repeat them with [schema-test.sh](../../tests/schema-test.sh) (needs PostgreSQL 16 and root on a throwaway Linux machine). GitHub runs them on every change.

## How it will be tested

| Level | Tool | Runs |
|---|---|---|
| Rules (prices, codes, permissions) | Vitest | Every change |
| Database and concurrency | Real PostgreSQL | Every change |
| Payment sequences | Fake provider that can delay, repeat, reorder and falsify | Every change |
| Whole journeys | Playwright, phone sizes, Chromium and WebKit | Every change |
| Paystack test mode | Real sandbox | Before each phase D–F sign-off |
| Load | Simulated live audience | Phases C and F |
| Real phones | Checklist, by hand | Phases C, D and F |

Browser simulation is not a real iPhone. Someone will need to run the short phone checklist on a real iPhone, a low-end Android, and inside TikTok, Instagram and WhatsApp.

## Required scenarios

**Stock:** last item, many buyers · two sizes of one product at once · multi-item order with one item gone · expiry · offline sale during checkout · restock during checkout.

**Payment:** success, failure, retry · duplicate, late, missing and out-of-order webhooks · bad signature · wrong amount, currency, account or mode · two payments, one order · Paystack down at start and at verification · app restarted mid-payment · partial, full, repeated and failed refunds.

**Delivery:** all three options, each checked for amount charged, receipt wording and seller screen · unsupported area · delivery fee changed during checkout · payment-fee rule changed during checkout, and both rules checked to the pesewa · attempt to change option after ordering.

**Buyers:** guest from start to finish · registered buyer · claiming a past order with the right and wrong phone · guessing order numbers and links · lost link re-sent only to the original contact.

**Separation:** every seller route with another shop's IDs · exports · photos · live updates.

**Staff:** invite, accept, expired and reused invitation · revoke while signed in · every role against every action · self-promotion attempts · approving own refund · missing or reused two-factor code.

**Phones and connection:** 320–430 pixel widths · large text · offline at each checkout step · slow 3G · back button after paying · returning from Paystack inside TikTok · install and update · checks that no stock, order or payment data is cached.

**Recovery:** restore a backup · replay missed webhooks · clear a stuck job queue.

**Real money:** never used in automated tests. The first live payment happens only after the go-live gate and your explicit approval.
