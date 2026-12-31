import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, expect, inject, test } from "vitest";
import { connect, withShop } from "../server/db/client.ts";
import { findByCode, productPage, resolveShop, shopPage } from "../server/shops/storefront.ts";

const web = connect(inject("web"));
const owner = new pg.Client({ connectionString: inject("owner") });
const one = async (q: string, v: unknown[] = []) => Object.values((await owner.query(q, v)).rows[0])[0] as string;

const shop = (slug: string, status = "active") => one("insert into shops (slug, name, city, area, status) values ($1,$1,'Accra','Osu',$2) returning id", [slug, status]);
async function product(s: string, title: string, stock: [string, number][], status = "published") {
  const id = await one("insert into products (shop_id, title, price_minor, status) values ($1,$2,10000,$3) returning id", [s, title, status]);
  for (const [i, [name, n]] of stock.entries()) {
    const v = await one("insert into variants (shop_id, product_id, option1, position) values ($1,$2,$3,$4) returning id", [s, id, name, i]);
    if (n) await owner.query("select adjust_stock($1,$2,'initial',null,null)", [v, n]);
  }
  return id;
}
async function live(s: string, title: string, status: string, daysAgo: number, codes: [string, string][]) {
  const id = await one("insert into live_sales (shop_id, title, status, starts_at) values ($1,$2,'draft', now() - make_interval(days => $3)) returning id", [s, title, daysAgo]);
  let first = "";
  for (const [i, [code, p]] of codes.entries()) {
    const item = await one("insert into live_sale_items (shop_id, live_sale_id, product_id, code, position) values ($1,$2,$3,$4,$5) returning id", [s, id, p, code, i]);
    first ||= item;
  }
  await owner.query("update live_sales set status = $2, spotlight_item_id = $3 where id = $1", [id, status, status === "live" ? first : null]);
  return id;
}

let a: string, b: string, dress: string, jacket: string, hidden: string, soldOut: string, bDress: string, loose: string;
beforeAll(async () => {
  await owner.connect();
  [a, b] = [await shop("shop-a"), await shop("shop-b")];
  await shop("shop-draft", "draft");
  await shop("shop-banned", "suspended");
  await owner.query("insert into shop_slug_history (slug, shop_id) values ('old-a', $1)", [a]);
  dress = await product(a, "Dress", [["S", 2], ["M", 0], ["L", 4]]);
  jacket = await product(a, "Jacket", [["M", 1]]);
  soldOut = await product(a, "Gown", [["M", 0]]);
  hidden = await product(a, "Secret draft", [["M", 9]], "draft");
  loose = await product(a, "Belt", [["One", 3]]);
  bDress = await product(b, "Other dress", [["S", 5]]);
  await live(a, "Friday", "ended", 3, [["D07", jacket], ["D09", dress]]);
  await live(a, "Today", "live", 0, [["D01", soldOut], ["D07", dress], ["D08", hidden], ["D02", jacket]]);
  await live(a, "Tomorrow", "draft", -1, [["D50", loose]]);
  await live(b, "B live", "live", 0, [["D07", bDress]]);
});
afterAll(async () => { await web.pool.end(); await owner.end(); });

test("only open shops can be found, and old names lead to the new one", async () => {
  expect((await resolveShop("shop-a", web))?.id).toBe(a);
  expect(await resolveShop("old-a", web)).toMatchObject({ id: a, slug: "shop-a" });
  for (const s of ["shop-draft", "shop-banned", "nope", "", "x' or 1=1", "UPPER"]) expect(await resolveShop(s, web)).toBeNull();
});

test("a code used in two lives offers both, newest live first", async () => {
  const hits = await findByCode(a, "D07", web);
  expect(hits.map((h) => [h.live.title, h.item.title])).toEqual([["Today", "Dress"], ["Friday", "Jacket"]]);
});

test("a code never reveals drafts, unpublished lives or another shop", async () => {
  expect(await findByCode(a, "D08", web)).toEqual([]);
  expect(await findByCode(a, "D50", web)).toEqual([]);
  expect((await findByCode(b, "D07", web)).map((h) => h.item.title)).toEqual(["Other dress"]);
});

test("the shop page shows the live item, the rest of the live, then other stock", async () => {
  const p = await shopPage(a, web);
  expect(p.now?.title).toBe("Gown");
  expect(p.inLive.map((i) => i.code)).toEqual(["D07", "D02"]);
  expect(p.others.map((i) => i.title)).toEqual(["Belt"]);
  expect(JSON.stringify(p)).not.toContain("Secret");
});

test("sizes keep the seller's order and show what can be bought now", async () => {
  const p = await productPage(a, dress, web);
  expect(p?.item.options.map((o) => [o.name, o.available])).toEqual([["S", 2], ["M", 0], ["L", 4]]);
  expect(p?.item.code).toBe("D07");
  expect(p?.next?.code).toBe("D02");
});

test("another shop's product, a draft and nonsense are all just missing", async () => {
  for (const id of [bDress, hidden, randomUUID(), "1", "' or true --"]) expect(await productPage(a, id, web)).toBeNull();
});

test("the website's login sees nothing until a shop is chosen, and never two at once", async () => {
  const count = sql`select (select count(*) from products)::int as p, (select count(*) from shops)::int as s`;
  expect((await web.execute(count)).rows[0]).toEqual({ p: 0, s: 0 });
  expect((await withShop(b, (tx) => tx.execute(count), web)).rows[0]).toEqual({ p: 1, s: 1 });
  // 200 overlapping requests share 10 connections: the chosen shop must never leak from one to the next
  const seen = await Promise.all(Array.from({ length: 200 }, (_, i) => withShop(i % 2 ? a : b, (tx) => tx.execute(count), web).then((r) => [i % 2, r.rows[0]!.p])));
  expect(new Set(seen.map(String))).toEqual(new Set(["1,5", "0,1"]));
  expect((await web.execute(count)).rows[0]).toEqual({ p: 0, s: 0 });
});

test("the website's login cannot write stock, open a shop or read private tables", async () => {
  for (const q of ["update variants set on_hand = 99", "update shops set status = 'active'", "select * from audit_log", "select * from users", "select * from schema_migrations"])
    await expect(withShop(a, (tx) => tx.execute(sql.raw(q)), web)).rejects.toThrow();
});
