# 4. Data model

The schema is built by the files in [server/db/migrations](../../server/db/migrations). It loads and passes the tests in [07 Testing](07-testing.md). Login tables (credentials, sessions, two-factor) belong to the login library and are not repeated there.

```mermaid
erDiagram
  users ||--o{ shop_members : "belongs to"
  users ||--o{ platform_staff : "may be"
  shops ||--o{ shop_members : has
  shops ||--o{ products : sells
  shops ||--o{ live_sales : runs
  shops ||--o{ delivery_zones : offers
  shops ||--o{ payment_accounts : "paid through"
  products ||--|{ variants : "sizes and colours"
  variants ||--o{ inventory_ledger : history
  live_sales ||--o{ live_sale_items : codes
  products ||--o{ live_sale_items : "shown as"
  shops ||--o{ orders : receives
  orders ||--|{ order_items : contains
  variants ||--o{ order_items : "sold as"
  orders ||--o{ payments : attempts
  payments ||--o{ refunds : may
  orders ||--o{ financial_entries : records
  orders ||--o{ reconciliation_cases : "may need"
  orders ||--o{ disputes : "may have"
```

## Main ideas

**Stock is two numbers per variant.** `on_hand` is what the seller physically has. `reserved` is what buyers are paying for now. Buyers see `on_hand − reserved`.

| Event | on_hand | reserved | Available |
|---|---:|---:|---:|
| 100 dresses added | 100 | 0 | 100 |
| Buyer A starts checkout for 2 | 100 | 2 | 98 |
| Buyer B buys 3 | 97 | 2 | 95 |
| Buyer A pays | 95 | 0 | 95 |

These match the example in your concept note, and the test suite checks them.

**History is permanent.** The stock ledger, financial entries, order timeline and audit log can be added to but not changed or deleted. Corrections are new entries with a name and reason.

**Orders are snapshots.** Product name, size, price, delivery fee and address are copied in, so later edits do not alter past orders.

**Payments are attempts.** An order may have several; the database allows only one to count.

## Rules the database itself enforces

| Rule | How |
|---|---|
| Stock never falls below what is reserved | Check on `variants` |
| Totals always add up | Check on `orders` |
| No delivery fee on pickup or arrange-later | Check on `orders` |
| Contact-sharing consent for arrange-later | Check on `orders` |
| One order per checkout; one counted payment per order | Unique keys |
| Refunds never exceed the payment | Trigger with lock |
| Paid or not, an order's price, items and delivery choice never change | Triggers |
| One live at a time per shop; codes unique within a live | Unique keys |
| One owner, who cannot be demoted | Unique key and trigger |
| Sellers see only their shop and cannot write stock or payment status | Row-level security and column permissions |

## Sensitive data and retention (proposed; needs legal review)

| Data | Kept | Note |
|---|---|---|
| Buyer name, phone, address on orders | 24 months, then anonymised | Amounts are kept for accounts |
| Raw payment messages | 12 months | Finance only |
| Login codes | 10 minutes | Stored hashed |
| Payout details | Last 4 digits only | Full details stay with Paystack |
| Audit log | 7 years | Owner only |
