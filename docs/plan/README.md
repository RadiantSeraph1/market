# DwaLive: implementation plan

**Status: approved on 31 December 2026; Phase A in progress. Nothing is deployed or paid for.** Prepared 31 December 2026.
**DwaLive** is the working name, chosen by the owner (*dwa* is "market" in Twi). Elsewhere in these documents it is called "the platform".

Sellers keep streaming on TikTok from one phone and say a short code ("D07"). Buyers type that code into the seller's shop link, pick a size, and pay by MoMo or card. Stock, payment and the packing list take care of themselves. It works with no TikTok API, and between lives.

## Read this first

| Document | What it covers |
|---|---|
| This page | Decisions, main findings, scope |
| [01 Requirements](01-requirements.md) | What will be built, by whom it is used, and in which phase |
| [02 Architecture](02-architecture.md) | Stack, project structure, routes, permissions, security |
| [03 Payments and stock](03-payments-and-stock.md) | Order states, reservations, late payments, refunds |
| [04 Data model](04-data-model.md) and [the first migration](../../server/db/migrations/0001_initial.sql) | Tables and the rules the database enforces |
| [05 Screens](05-screens.md) | Every page, its main action and its states; visual direction |
| [06 Milestones](06-milestones.md) | Phases A–G, acceptance tests, effort, risks |
| [07 Testing](07-testing.md) | Test plan, and results of the stock tests already run |
| [08 Costs](08-costs.md) | Pilot, 20 and 100 sellers |
| [Progress register](../PROGRESS.md) | Updated after every batch of work |

## Findings that change the plan

1. **Paystack's Starter account has a lifetime limit of GHS 30,000 in Ghana.** At an assumed GHS 150 per order that is 200 orders, ever. A busy unregistered seller could pass it within weeks, so asking each seller to bring their own Starter account does not scale. ([Paystack](https://support.paystack.com/hc/en-us/articles/360009881860))
2. **Refunds come out of money not yet paid out.** Paystack deducts refunds from the pending payout, and Ghana pays out the next working day. Once a seller has been paid, a refund may have no money behind it. Who covers it must be agreed first. ([Paystack](https://support.paystack.com/en/articles/2127106))
3. **A MoMo prompt lasts 180 seconds**, but the buyer may sit on the payment page much longer. I found no documented way to make a Paystack payment link expire. Late payments will therefore happen, and the design handles them. ([Paystack](https://paystack.com/docs/payments/payment-channels/))
4. **Paystack requires a buyer email.** Many buyers will only want to give a phone number. See decisions 6 and 7.
5. **A clickable TikTok bio link usually needs 1,000 followers** on a personal account. I could not confirm that TikTok's business registration, the alternative route, is open in Ghana. The shop address must therefore be short enough to say aloud and type.
6. **Android will restrict apps from unverified developers worldwide from 2027.** This affects a downloadable APK, not the web app. ([Android](https://developer.android.com/developer-verification))
7. **Data protection registration is required** before handling real customers' data. The Commission's FAQ lists GHS 156 for small businesses. ([DPC](https://dataprotection.org.gh/help-faqs/))

## Open decisions

### Decided by the owner, 31 December 2026

| # | Decision | Choice |
|---|---|---|
| 1 | Scope, stack and schema | **Approved.** Phase A may start: designs and prototype only. |
| 2 | How sellers are paid | **One DwaLive Paystack account**, with Paystack paying each seller directly. Needs a registered business and Paystack's written approval before any live payment. |
| 3 | Who pays Paystack's 1.95% | **Each seller chooses.** New shops start on "seller pays". Rules in [03](03-payments-and-stock.md#who-pays-the-payment-fee). |
| 4 | Refunds | Seller requests and funds them; platform finance approves |
| 5 | Holding stock during payment | 15 minutes, extended once by 5 if a payment is in progress |
| 6, 7 | Buyer contact | Phone required, email optional, order link by SMS. Using a DwaLive address where Paystack needs an email still needs Paystack's agreement. |
| 8 | Late payment for a sold-out item | Seller has 24 hours to restock and fulfil; otherwise finance refunds |
| 9 | Seller checks for the pilot | Email and phone codes plus a manual review. No ID, no "verified" badge. |
| 12a | What may be sold | General goods, with risky categories banned. Draft list in [01](01-requirements.md#banned-products-draft). |
| – | App | Installable web app for iPhone and Android. A mobile app only if there is demand. |
| – | GitHub repository | Stays public, so no secrets, customer data or seller details may ever be committed |

### Still open

| # | Decision | Needed by |
|---|---|---|
| 10 | Web address (dwalive.com is taken), and name checks | Pilot |
| 11 | Pilot budget, about GHS 455 a month plus one-off costs | Pilot |
| 12b | Seller terms, privacy notice and refund wording, reviewed by a lawyer | Pilot |
| 13 | What to charge sellers | After the pilot |
| 14 | Android app | After the pilot |
| 15 | TikTok/Instagram login, video embeds, OBS overlay | After the pilot |
| 16 | When the buyer paid the fee and is refunded, is the fee returned too? Depends on Paystack's answer to question 4. | Phase D |

## Questions to send Paystack

Ask for written answers. Numbers 1–3 decide whether option (a) is allowed.

1. We run a platform where buyers purchase from independent sellers. May we use subaccounts with 100% of the sale, less your fee, going to the seller? What approval and documents do you need from us and from each seller?
2. Can a subaccount be paid to a mobile money wallet in Ghana, or only a bank account?
3. For a payment to a subaccount, who is liable for refunds and chargebacks? What happens if the seller has already been paid?
4. Is your 1.95% fee returned on a refund?
5. Can a payment link be made to expire or be cancelled? Can an `abandoned` payment still succeed later?
6. May we send a system-generated email address when the buyer has only a phone number?
7. Does the GHS 30,000 Starter limit apply to subaccounts?

## One thing to weigh before Phase B

Your concept note says to validate demand with sellers *before* committing development time, and that an ordinary free storefront may already solve the problem for some. I suggest doing that during Phase A: show the wireframes to five sellers, watch two lives, and get three to commit to the pilot. If they shrug at the code-based buying flow, we will have spent very little.

## What is deliberately left out of the first version

Marketplace browsing, a social feed, wallets or escrow, courier booking, TikTok comment reading, native TikTok Shop, AI features, a native app, multi-shop carts, and seller-team accounts (the data model allows for these last ones).
