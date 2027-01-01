// Fills a local database, or the test site's, with an invented shop, using the stand-in photos from docs/design.
import { readFile } from "node:fs/promises";
import pg from "pg";
import { testSite } from "../server/practice.ts";
import { savePhoto } from "../server/media/store.ts";

const url = process.env.OWNER_DATABASE_URL ?? "";
if (!testSite() && (process.env.NODE_ENV === "production" || !["127.0.0.1", "localhost"].includes(new URL(url).hostname))) throw new Error("Sample data is for a local database or the test site only");

type P = [photo: number, title: string, price: number, label: string, stock: Record<string, number>];
const ITEMS: P[] = [
  [1, "One-shoulder print dress", 18000, "Size", { S: 3, M: 5, L: 2 }],
  [2, "Olive high-low dress", 22000, "Size", { S: 2, M: 4, L: 4 }],
  [3, "Red sequin gown", 15000, "Size", { M: 0, L: 0 }],
  [4, "Printed blouse", 9500, "Size", { S: 6, M: 6, L: 5, XL: 2 }],
  [5, "Woven half-moon bag", 13000, "Colour", { Natural: 4, Black: 3 }],
  [6, "Ankle-strap heels", 7000, "Size", { "38": 3, "39": 4, "40": 0, "41": 2 }],
  [7, "Green print sundress", 10000, "Size", { S: 2, M: 1, L: 4, XL: 0 }],
  [8, "Wireless headset", 16500, "", { "": 6 }],
  [9, "Lined denim jacket", 14000, "Size", { M: 2, L: 1 }],
];

const db = new pg.Client({ connectionString: url });
await db.connect();
const one = async (q: string, v: unknown[] = []) => Object.values((await db.query(q, v)).rows[0] ?? {})[0] as string;
if (await one("select id from shops where slug = 'adwoas-closet'")) {
  console.log("Sample shop is already there");
} else {
  await db.query("begin");
  const shop = await one(
    `insert into shops (slug, name, status, city, area, about, returns_policy, allow_pickup, allow_paid_delivery)
     values ('adwoas-closet', 'Adwoa’s Closet', 'active', 'Accra', 'Osu', 'Dresses, bags and shoes, shown live.', 'Exchange within 3 days if unworn.', true, true) returning id`);
  const ids: string[] = [];
  for (const [n, title, price, label, stock] of ITEMS) {
    const p = await one("insert into products (shop_id, title, price_minor, status, option1_label) values ($1,$2,$3,'published',$4) returning id", [shop, title, price, label || "Size"]);
    ids.push(p);
    const key = `sample/d0${n}.webp`;
    await savePhoto(key, await readFile(new URL(`../docs/design/src/photos/d0${n}.webp`, import.meta.url)));
    await db.query("insert into product_images (shop_id, product_id, object_key, width, height, alt) values ($1,$2,$3,760,1000,$4)", [shop, p, key, title]);
    let at = 0;
    for (const [o, qty] of Object.entries(stock).sort((a, b) => "S M L XL".indexOf(a[0]) - "S M L XL".indexOf(b[0]))) {
      const v = await one("insert into variants (shop_id, product_id, option1, position) values ($1,$2,$3,$4) returning id", [shop, p, o || null, at++]);
      if (qty) await db.query("select adjust_stock($1,$2,'initial',null,null)", [v, qty]);
    }
  }
  const live = async (title: string, status: string, ago: string, list: number[]) => {
    const l = await one(`insert into live_sales (shop_id, title, status, starts_at) values ($1,$2,'published', now() - $3::interval) returning id`, [shop, title, ago]);
    let first = "";
    for (const [i, n] of list.entries()) {
      const it = await one("insert into live_sale_items (shop_id, live_sale_id, product_id, code, position) values ($1,$2,$3,$4,$5) returning id", [shop, l, ids[n - 1], `D0${n === 9 ? 7 : n}`, i]);
      first ||= it;
    }
    await db.query("update live_sales set status = $2::live_status, spotlight_item_id = case when $2 = 'live' then $3::uuid end where id = $1", [l, status, first]);
  };
  await live("Friday’s live", "ended", "3 days", [5, 6, 9]);
  await live("Today’s live", "live", "20 minutes", [1, 2, 3, 4, 5, 6, 7, 8]);
  await db.query("commit");
  console.log("Added the sample shop: /s/adwoas-closet");
}
// The invented seller. Sign in with this address; the code appears at /dev/inbox.
await db.query(`with u as (insert into users (name, email, email_verified, phone_e164, phone_verified) values ('Adwoa', 'adwoa@example.com', true, '+233240000001', true) on conflict do nothing returning id)
  insert into shop_members (shop_id, user_id, role) select s.id, u.id, 'owner' from shops s, u where s.slug = 'adwoas-closet'`);
await db.query(`update shops set public_phone_e164 = '+233240000001', whatsapp_e164 = '+233240000001' where slug = 'adwoas-closet' and public_phone_e164 is null`);
const s = await one("select id from shops where slug = 'adwoas-closet'");
if (!(await one("select id from pickup_locations where shop_id = $1", [s]))) {
  await db.query("insert into pickup_locations (shop_id, name, area, instructions, hours) values ($1, 'Osu', 'Osu', 'Blue gate behind the pharmacy', '10am to 6pm')", [s]);
  await db.query("insert into delivery_zones (shop_id, name, fee_minor) values ($1,'Osu and Labone',1500),($1,'Madina and Adenta',2500),($1,'Tema',3000)", [s]);
}
await db.end();
process.exit(0);
