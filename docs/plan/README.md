# DwaLive: implementation plan

**Status: for review. Nothing is built, deployed or paid for.** Prepared 31 December 2026.
**DwaLive** is the working name, chosen by the owner (*dwa* is "market" in Twi). Elsewhere in these documents it is called "the platform".

Sellers keep streaming on TikTok from one phone and say a short code ("D07"). Buyers type that code into the seller's shop link, pick a size, and pay by MoMo or card. Stock, payment and the packing list take care of themselves. It works with no TikTok API, and between lives.

## Read this first

| Document | What it covers |
|---|---|
| This page | Decisions needed from you, main findings, scope |
| [01 Requirements](01-requirements.md) | What will be built, by whom it is used, and in which phase |
| [02 Architecture](02-architecture.md) | Stack, project structure, routes, permissions, security |
| [03 Payments and stock](03-payments-and-stock.md) | Order states, reservations, late payments, refunds |
| [04 Data model](04-data-model.md) and [schema.sql](schema.sql) | Tables and the rules the database enforces |
| [05 Screens](05-screens.md) | Every page, its main action and its states; visual direction |
| [06 Milestones](06-milestones.md) | Phases A–G, acceptance tests, effort, risks |
| [07 Testing](07-testing.md) | Test plan, and results of the stock tests already run |
| [08 Costs](08-costs.md) | Pilot, 20 and 100 sellers |
| [Progress register](../PROGRESS.md) | Updated after every batch of work |

## Findings that change the plan

1. **Paystack's Starter account has a lifetime limit of GHS 30,000 in Ghana.** At an assumed GHS 150 per order that is 200 orders, ever. A busy unregistered seller could pass it within weeks, so asking each seller to bring their own Starter account does not scale. ([Paystack](https://support.paystack.com/hc/en-us/articles/360009881860))
2. **Refunds come out of money not yet paid out.** Paystack deducts refunds from the pending payout, and Ghana pays out the next working day. Once a seller has been paid, a refund may have no money behind it. Who covers it must be agreed first. ([Paystack](https://support.paystack.com/en/articles/2127106))
3. **A MoMo prompt lasts 180 seconds**, but the buyer may sit on the payment page much longer. I found no documented way to make a Paystack payment link expire. Late payments will therefore happen, and the design handles them. ([Paystack](https://paystack.com/docs/payments/payment-channels/))
4. **Paystack requires a buyer email.** Many buyers will only want to give a phone number. See decision 6.
5. **A clickable TikTok bio link usually needs 1,000 followers** on a personal account. I could not confirm that TikTok's business registration, the alternative route, is open in Ghana. The shop address must therefore be short enough to say aloud and type.
6. **Android will restrict apps from unverified developers worldwide from 2027.** This affects a downloadable APK, not the web app. ([Android](https://developer.android.com/developer-verification))
7. **Data protection registration is required** before handling real customers' data. The Commission's FAQ lists GHS 156 for small businesses. ([DPC](https://dataprotection.org.gh/help-faqs/))

## Open decisions

Phase A needs only decision 1. My recommendation is what I will build if you simply say "go with your recommendations".

### Needed to start

| # | Decision | Recommendation | Why |
|---|---|---|---|
| **1** | Approve this scope, stack and schema? | Yes, starting with Phase A | Phase A produces designs only, so changes stay cheap |

### Needed before Phase D (payments)

| # | Decision | Recommendation | Trade-off |
|---|---|---|---|
| **2** | **How do sellers get paid?** (a) One platform Paystack account, with each seller as a *subaccount* paid directly by Paystack. (b) Each seller opens their own Paystack account and connects it. | **(a), only after Paystack approves it in writing.** Build (b)'s data structure too, so it stays possible. | (a) is simple for sellers, avoids the GHS 30,000 Starter limit, and never routes sellers' money to your bank. But you need a registered business, and may be answerable for chargebacks. (b) keeps you out of the money flow, which is the option your concept note preferred, but we would have to store each seller's secret key, since I found no "connect" login. |
| **3** | Who pays Paystack's 1.95%? | Seller, shown clearly in their reports | Adding it at checkout makes prices look higher than the seller announced |
| **4** | Who approves and funds refunds? | Seller requests; platform finance approves. Seller agrees in the terms to fund refunds after payout. | Slower than letting sellers refund alone, but much safer in a pilot |
| **5** | How long is stock held for an unpaid checkout? | 15 minutes, extended once by 5 if a payment is in progress | Shorter frees stock faster during a live but creates more late payments |
| **6** | Is a buyer email required? | No. Ask for a phone; email optional. Send Paystack a per-order address on our domain. **Confirm with Paystack.** | Requiring email will lose some buyers |
| **7** | Send SMS for order confirmation and tracking? | Yes, at about GHS 0.03 each | Without SMS, a phone-only guest who loses the page also loses the tracking link. Needs a paid provider and an approved sender name. |
| **8** | If a late payment arrives and the item is gone? | Alert the seller at once: restock and fulfil, or refund. Finance refunds after 24 hours without agreement. | Fully automatic refunds are quicker but move money without a person checking |

### Needed before the closed pilot

| # | Decision | Recommendation |
|---|---|---|
| **9** | **Seller verification.** Options are compared in [01 Requirements](01-requirements.md#seller-verification-open-decision). | Verify email and phone, plus a manual look at each pilot shop. No Ghana Card collection and no "verified" badge. |
| **10** | Web address, and whether to keep the name DwaLive | Working name chosen. dwalive.com is already registered, so another address is needed. Test how people spell the name after hearing it, and check the business and trademark registers. |
| **11** | Paid hosting, SMS and domain | Approve the pilot budget in [08 Costs](08-costs.md), about GHS 455 a month |
| **12** | Prohibited products and the seller terms | You decide the policy; a Ghanaian lawyer should review the terms, refund wording and privacy notice |

### Can wait until after the pilot

| # | Decision | Note |
|---|---|---|
| **13** | What to charge sellers | The platform fee is stored but set to zero. Your concept note's price tests remain ideas. |
| **14** | Android app | Only if pilot sellers ask for one |
| **15** | TikTok/Instagram login, video embeds, OBS overlay | Separate features needing each platform's approval |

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
