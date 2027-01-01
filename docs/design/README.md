# Phase A designs

**[prototype.html](prototype.html)** is one self-contained file. Download it and open it in any browser. The shop, people, phone numbers and prices are invented, the pictures are stock photos, and no payment or message is sent.

| Batch | Covers | Status |
|---|---|---|
| A1 | Buying by code, checkout, payment problems, tracking; seller home, orders, packing, live, code sheet, helper, products, stock, money | Ready for review |
| A2 | Seller sign-up and shop setup, delivery and policy settings, buyer account, landing page | Next |
| A3 | Platform console: overview, sellers, orders, reconciliation, refunds, disputes, staff, audit | After A2 |

Checked in a browser at 320, 360 and 430 pixels wide: no sideways scrolling, tap targets at least 44 pixels, text contrast at least 4.5 to 1 on plain backgrounds. White text and icons over photos were measured against the sample photos on the shop, item and helper screens at 320 and 390 pixels; other photo screens were checked by eye. Sellers' own photos will vary. Not yet tried on real phones or inside TikTok's browser.

## Changing it

Edit the files in `src/`, then run `python3 src/build.py`, which rebuilds `prototype.html`.

## Credits

- Photos: Unsplash, under the [Unsplash License](https://unsplash.com/license). They stand in for a seller's own photos and must not be used in the live product as if they were real stock. Image IDs, D01 to D08 then the older D07: 1785698549141-7c338cf5e260, 1785927925924-749c1f1e2345, 1792219483683-6c510db3ff6e, 1785698852918-1650a33eb7e0, 1659520709425-31b547254b59, 1519415943484-9fa1873496d4, 1795557625327-1e9d091cdcd6, 1505740420928-5e560c06d30e, 1543076447-215ad9ba6923.
- Lettering: Bowlby One and Hanken Grotesk, SIL Open Font License 1.1.
- Icons: Phosphor, MIT License.
