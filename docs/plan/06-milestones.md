# 6. Milestones

**About the effort figures.** "Build" is my own working time, including tests and fixes. It is an estimate, and debugging is the uncertain part. The calendar is set by your reviews, Paystack's approval and sellers' live schedules, so those are listed separately.

Each phase ends with a preview, an updated [progress register](../PROGRESS.md) and your approval. I will not merge or deploy without asking. Previews before Phase F can be screenshots and recordings; a preview web address needs your go-ahead, because it is a deployment.

| Phase | Build | Waits on you or others |
|---|---|---|
| A. Design | 1–2 hours | Your review; seller interviews (about a week) |
| B. Shops, products, stock | 3–5 hours | Review |
| C. Live collections and codes | 2–3 hours | Review; one seller's real phone |
| D. Checkout and sandbox payments | 4–6 hours | Paystack test account and answers |
| E. Platform console | 3–5 hours | Review |
| F. PWA, testing, pilot readiness | 3–4 hours | Real phones, hosting approval, Paystack live approval, data registration, lawyer |
| G. APK and social (optional) | 1–2 hours for the APK | Pilot results; Google and TikTok approvals |

```mermaid
flowchart LR
  A --> B --> C --> D --> E --> F --> Pilot --> G
  V[Seller interviews] -.-> B
  P[Paystack written approval] -.-> Pilot
  L[Legal and data registration] -.-> Pilot
```

Start the Paystack questions **during Phase A**. They are the likeliest cause of delay.

---

## A. Requirements, design and wireframes
**Delivers:** design system; phone wireframes for the buying flow, setup, live builder and order screens; clickable buying-flow prototype; final states and schema.
**Depends on:** decision 1.
**Accepted when:**
- Someone who has not seen it can go from hearing "D07" to the payment button without help.
- Every screen in [05 Screens](05-screens.md) has its empty, error and offline state designed.
- Three pilot sellers have seen the prototype and their comments are recorded.

**Risks:** sellers want something different. That is the point of showing them now.

## B. Accounts, shops, products and stock
**Delivers:** project setup and automated checks; seller sign-up and onboarding; owner bootstrap, staff invitations and two-factor; storefront; products, photos, variants; stock history and offline sales.
**Depends on:** A.
**Accepted when:**
- A new seller publishes a shop with three products in under 10 minutes on a phone.
- Every seller page and action, tried with another seller's ID, returns "not found".
- A non-owner cannot invite staff or change roles, through the interface or by direct request.
- Stock totals always equal the sum of their history.

**Risks:** photo handling on weak phones; login codes in development use a local inbox until SMS is approved.

## C. Live collections and code buying
**Delivers:** collection builder, automatic codes, code sheet, code search, spotlight, live results, share links.
**Depends on:** B.
**Accepted when:**
- `d7`, `D 07` and `D-07` open the right item; a code used in two lives offers a choice.
- With 500 simulated viewers connected, a spotlight change reaches 95% within 2 seconds.
- A full rehearsal works with the seller's phone never leaving TikTok.
- The shop works inside TikTok's and Instagram's built-in browsers on one iPhone and one Android.

**Risks:** built-in browser quirks; sellers without a clickable bio link. *Mitigation:* a short, sayable address and WhatsApp sharing.

## D. Checkout, payments and orders
**Delivers:** cart; three delivery options; reservations; Paystack test integration; verification and reconciliation worker; order tracking; buyer accounts; seller order workflow; packing lists; refund requests.
**Depends on:** C; Paystack's answers; a Paystack **test** account you own.
**Accepted when:**
- Every case in [07 Testing](07-testing.md) under stock, payment and delivery passes.
- 100 buyers competing for one item produce one paid order and 99 clear "sold out" messages.
- The same total appears on checkout, Paystack, receipt, seller and admin screens.
- Stopping the worker or web app mid-payment loses nothing after restart.

**Risks:** Paystack refuses subaccounts. *Mitigation:* the payment layer supports sellers' own accounts, though key storage would add security work.

## E. Platform console
**Delivers:** all console screens, role enforcement, moderation, disputes, refund approval, audit log, reports, exports, settings and feature flags.
**Depends on:** D.
**Accepted when:**
- Every role is tested against every action, allowed and refused, from one table.
- Nobody can approve their own refund; paid orders cannot be edited by anyone.
- Every sensitive action appears in the audit log with who, what, when and why.
- Overview never labels sales value as platform revenue.

**Risks:** building more than a five-seller pilot needs. *Mitigation:* plain tables first.

## F. Installable app, quality and pilot readiness
**Delivers:** install support and offline behaviour; accessibility and speed work; full end-to-end suite; load test; security review; backups with a rehearsed restore; monitoring; support, refund and incident guides.
**Depends on:** E; decisions 10–12.
**Accepted when:**
- Quality targets in [01 Requirements](01-requirements.md#quality-targets) are met on real phones.
- Turning off data at any point in checkout never causes a double charge or a false "paid".
- A backup is restored to a fresh database and its totals match.
- No open high-severity security finding.

**Go-live gate. All required before any real payment:** Paystack written approval and live activation · seller payout details confirmed · data protection registration · terms and privacy reviewed · refund funding agreed · **your explicit approval**.

**Pilot:** 3–5 sellers, starting with one low-value real order that you place and refund. Measure time from code to payment, completion rate, MoMo waiting time, oversells, unresolved cases and whether sellers would pay.

## G. After the pilot (optional)
**APK:** wrap the same web app using Bubblewrap. New Play Store apps must currently target Android 16 (API level 36), and Google is extending developer verification to all installs worldwide during 2027. I would therefore publish through the Play Store rather than offer a file to download. Signing keys go in Play App Signing with an offline backup. An APK cannot be installed on an iPhone.
**Social:** TikTok login and video embeds, subject to TikTok's approval. **Overlay:** read-only product card for desktop OBS users.
**Accepted when:** each is approved by its platform and switched on by feature flag.
