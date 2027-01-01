# 3. Payments and stock

## Rules

1. Stock is reserved when the buyer taps **Pay**, not when they add to cart.
2. An order is paid only after *our server asks Paystack* and every detail matches. Webhooks prompt that check; browser redirects and screenshots count for nothing.
3. All money is whole pesewas, calculated on the server.
4. Every step can safely run twice.
5. We never hold customers' money. Paystack collects and pays sellers directly.

## Checkout

```mermaid
sequenceDiagram
  participant B as Buyer
  participant W as Platform
  participant D as Database
  participant P as Paystack
  B->>W: Pay (checkout key, items, delivery choice)
  W->>D: One transaction: price, create order, reserve all items
  alt any item unavailable
    W-->>B: "Size M just sold out". Nothing is held.
  end
  W->>P: Start payment (outside the transaction)
  W-->>B: Go to Paystack
  B->>P: Approves MoMo prompt
  P->>W: Signed webhook
  W->>W: Check signature, save, reply 200
  W->>P: Verify payment
  W->>D: One transaction: match details, mark paid, commit stock
  B->>W: Tracking page shows Paid
```

- **Double taps:** each checkout carries a unique key; the second tap returns the first order.
- **Paystack unreachable:** the order and reservation stay, and the buyer gets a "Try payment again" button.
- **Last item:** one conditional update decides the winner. The database also refuses any change that would take stock below what is reserved.
- **Several items:** all are reserved or none are.

## Order states

Three separate statuses, never merged into one.

| Payment | Fulfilment: pickup | Fulfilment: arrange later | Fulfilment: delivery paid |
|---|---|---|---|
| Pending | Not started | Not started | Not started |
| Paid | Ready for pickup → Collected | Awaiting arrangement → Arranged → Dispatched → Delivered | Packed → Dispatched → Delivered |
| Partly refunded / Refunded | Stops or continues, chosen by the person refunding | Same | Same |

```mermaid
stateDiagram-v2
  [*] --> PendingPayment: stock reserved
  PendingPayment --> Confirmed: payment verified
  PendingPayment --> Expired: time up, no payment found
  PendingPayment --> Cancelled: buyer cancels
  Expired --> Confirmed: late payment, stock still there
  Expired --> NeedsDecision: late payment, stock gone
  Cancelled --> NeedsDecision: paid after cancelling
  NeedsDecision --> Confirmed: seller restocks
  NeedsDecision --> Refunded: refund
  Confirmed --> Completed: collected or delivered
```

`NeedsDecision` is an order that is paid with its stock marked *conflict*, plus an open reconciliation case. The seller either restocks and fulfils it within 24 hours, or finance refunds it. If the buyer wants a different item, that is a refund plus a new order, so paid orders are never edited.

## When a reservation runs out

After 15 minutes the worker asks Paystack before releasing anything:

| Paystack says | Action |
|---|---|
| Success | Confirm the order |
| Failed, abandoned or no such payment | Release stock |
| Pending or ongoing | Extend once by 5 minutes, then release |
| No answer | Keep the reservation, retry, alert after 10 minutes |

A released order stays on file, because "abandoned" at Paystack means the buyer left, not that money can never arrive. A payment page left open could still be paid.

## Problem cases

| What happens | Result |
|---|---|
| Same webhook many times | First one counts; the rest do nothing |
| Webhook never arrives | Worker checks unpaid orders at expiry, then at 1, 6, 24 and 72 hours |
| Webhook arrives before our page loads | Fine; both lead to the same check |
| Late payment, stock available | Stock taken, order confirmed |
| Late payment, stock gone | Order never confirmed; seller alerted; restock or refund |
| Buyer pays twice for one order | First pays the order; second becomes a *duplicate charge* case for refund |
| Amount, currency, account or test/live mode differs | Not marked paid; finance case opened |
| Payment fails | Buyer may retry within the reservation time; a new attempt starts only after the previous one is checked |
| Seller edits price during checkout | The order keeps the price shown to the buyer |
| Seller sells the last one offline mid-checkout | Refused: "A buyer is paying for this one" |

## Delivery money

A delivery fee exists only on **Pay for delivery now** orders. The database rejects a fee on the other two. The choice and amounts are fixed when the order is created, so nobody can be charged for delivery a second time through the platform.

| GHS 100 dress, GHS 20 delivery area | Pays now | Seller sees |
|---|---|---|
| Pickup | GHS 100 | Pickup |
| Arrange later | GHS 100 | Delivery **not** collected; agree with buyer |
| Pay delivery now | GHS 120 | Delivery **paid**, GHS 20; do not collect again |

We never say a courier is booked.

## Settlement

Each payment names the seller's subaccount, the platform's share is zero, and `bearer: subaccount` makes the seller bear Paystack's fee. On GHS 100, Paystack takes GHS 1.95 and the seller receives GHS 98.05, normally the next working day. The fee shown to sellers is the figure Paystack reports, not our estimate.

- Paystack holds the **first payout** to a new or changed subaccount until we confirm it. That becomes a finance checklist item with a call-back to the seller's known number.
- Payout changes need a fresh login code, a request and a second person's approval, and trigger a message to the old contact.
- Paystack rounds and reports settlements itself. We import and compare them daily, and any difference opens a case.

### Who pays the payment fee

Each seller picks one rule for their whole shop; new shops start on **seller pays**.

| | Buyer pays | Paystack takes | Seller receives |
|---|---:|---:|---:|
| Seller pays the fee | GHS 100.00 | GHS 1.95 | GHS 98.05 |
| Buyer pays the fee | GHS 101.99 | GHS 1.99 | GHS 100.00 |

- The fee is worked out on the full amount paid, which is why it is GHS 1.99 and not GHS 1.95.
- When the buyer pays it, the product page says so and checkout shows it as its own line **before** payment. It is never a surprise on Paystack's page.
- Changing the setting affects new orders only.
- Our calculation is an estimate rounded up to a whole pesewa; the amount Paystack reports is what goes in the accounts.

**Regulation.** Bank of Ghana Notice BG/GOV/SEC/2026/43 (6 November 2026) says merchant money must stay in the payment provider's settlement account until paid to the merchant. That duty falls on Paystack, and this design keeps us outside the money flow. I read the notice but this is not legal advice; Paystack's written approval and a lawyer's view are both needed before live payments. [Notice](https://www.bog.gov.gh/wp-content/uploads/2026/11/Notice-No.43-MANAGEMENT-OF-MERCHANT-COLLECTION-FUNDS-BY-SETTLEMENT-BANKS-AND-PAYMENT-SERVICE-PROVIDERS.pdf)

## Refunds

Requested → approved by a different person → sent to Paystack → pending → processed, failed or needs attention. Each request has its own key, so a repeat cannot refund twice, and the database refuses refunds that total more than the payment. Paystack quotes 3 to 10 working days for MoMo. Refunding does **not** put stock back automatically; the seller confirms the item is sellable. Chargebacks in Ghana must be answered within 48 hours, so they raise an urgent alert.

## Webhook handling

Check the `x-paystack-signature` (HMAC-SHA512 of the exact bytes received) → save → reply 200 → process in the background. The signature carries no time stamp, so an old message could be replayed; that is harmless because we verify with Paystack and ignore repeats. Paystack retries for 72 hours in live mode, but only 10 hours in test mode.

## What the sandbox can and cannot show

Test mode covers successful MoMo and card payments, webhooks and verification. A fake provider in our tests covers what the sandbox may not produce on demand: late, duplicated, out-of-order and mismatched events. Real payout timing, real MoMo prompts and real refunds can only be seen in an approved live trial.
