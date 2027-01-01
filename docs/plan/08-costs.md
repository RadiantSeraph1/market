# 8. Costs

Prices were checked on 31 December 2026 from providers' public pages. Dollar prices use **GHS 12.00**, near the Bank of Ghana interbank rate on 21 December; your card will likely cost more. Nothing has been bought.

## Starting on Vercel (chosen 1 January 2027)

| | While setting up | First real sellers |
|---|---:|---:|
| Vercel | $0 (free plan, no real sales allowed) | $20 (Pro, one person) |
| Database (Neon) | $0 (free: 1 GB, 100 compute hours) | $0 to about $22, by use |
| Photos (Vercel Blob), email (Resend) | $0 | $0 within free limits |
| dwalivegh.com | about $1 ($11.90 a year) | about $1 |
| **Services** | **about GHS 12** | **about GHS 250 to 520** |
| Texts (mNotify), 300 orders | none | about GHS 23 at GHS 0.031 each; codes cost GHS 0.035 |

Neon's free plan stops the database when its monthly hours run out, so watch it once sellers join. Sources: [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Vercel terms](https://vercel.com/legal/terms) · [Neon](https://neon.com/pricing) · [mNotify](https://mnotifybms.com). The table below is the earlier Render estimate, kept for comparison.

## Monthly running cost

Order volumes are planning assumptions, not forecasts.

| | Pilot (3–5 sellers) | 20 sellers | 100 sellers |
|---|---:|---:|---:|
| *Assumed orders per month* | *300* | *2,000* | *10,000* |
| Render workspace | $0 | $25 | $25 |
| Web server | $7 | $25 | $50 (two) |
| Worker | $7 | $7 | $25 |
| Database, with storage | $20.50 | $22 | $64 |
| Test environment | $0 | $13 | $13 |
| Photo storage | $0 | $0 | $2 |
| Email | $0 | $20 | $20 |
| Domain (estimate) | $1.50 | $1.50 | $1.50 |
| Error tracking and extra bandwidth (allowance) | $0 | $0 | $35 |
| **Services** | **$36** | **$113.50** | **$235.50** |
| **In cedis** | **GHS 432** | **GHS 1,362** | **GHS 2,826** |
| SMS, 2.5 per order at GHS 0.03 | GHS 23 | GHS 150 | GHS 750 |
| **Total per month** | **about GHS 455** | **about GHS 1,510** | **about GHS 3,580** |
| Per seller | GHS 91 (at 5) | GHS 76 | GHS 36 |

Until the pilot, cost can stay at **zero**: development and testing run locally with Paystack's free test mode.

**Why not free hosting for real orders?** Render's free servers sleep after 15 minutes and take about a minute to wake, which would lose buyers mid-live and delay payment messages. Its free databases expire after 30 days. Render itself says not to use them in production.

**Limits to watch**
- Free email stops at 100 a day, so one very busy live could exceed it. SMS is the main channel.
- The pilot database can be rewound 3 days; from 20 sellers, 7 days.
- These figures have no standby database. A standby roughly doubles the database line and is worth considering near 100 sellers.

## Payment fees (paid from sellers' sales, not by the platform)

Paystack Ghana charges 1.95% on MoMo and cards. At an *assumed* GHS 150 average order:

| | Pilot | 20 sellers | 100 sellers |
|---|---:|---:|---:|
| Sales value | GHS 45,000 | GHS 300,000 | GHS 1,500,000 |
| Paystack fees | GHS 878 | GHS 5,850 | GHS 29,250 |

Sales value is the sellers' money. It is **not platform revenue**, which is zero until you decide on pricing.

## One-off and occasional

| Item | Cost | Status |
|---|---|---|
| Data protection registration | GHS 156, small business, renewed every two years | From the Commission's FAQ; another of its pages says GHS 120. Confirm. |
| SMS sender name approval | Not found | Ask the provider |
| Business registration, if not already done | Not researched | Needed for a full Paystack account |
| Lawyer: terms, privacy, refunds | Get a quote | Before the pilot |
| Google Play developer account | $25 once, from memory | Phase G only; confirm |

## Not included

Support staff, product photography, marketing, taxes, refunds or chargebacks that sellers fail to cover, and development-tool subscriptions. At 100 sellers, answering buyers and sellers will probably cost more than all the hosting.

## Sources

[Render](https://render.com/pricing) · [Render free limits](https://render.com/docs/free) · [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) · [Resend](https://resend.com/pricing) · [Arkesel SMS](https://arkesel.com/pricing/) · [Hubtel SMS](https://hubtel.com/consumer/sms) · [Paystack fees](https://support.paystack.com/en/articles/2130306) · [DPC FAQ](https://dataprotection.org.gh/help-faqs/) · [Exchange rate](https://www.ghanaweb.com/GhanaHomePage/business/artikel.php?ID=2066960&nav=next)

R2 storage rises from $0.015 to $0.0185 per GB on 1 January 2027 for new customers; the table uses the new price.
