import pg from "pg";
import { afterAll, beforeAll, expect, inject, test } from "vitest";
import { getLive, saveLive, setLive, showItem } from "../server/live/manage.ts";
import { watchShop } from "../server/live/watch.ts";
import { findByCode } from "../server/shops/storefront.ts";

const owner = new pg.Pool({ connectionString: inject("owner") });
afterAll(() => owner.end());
const one = async (q: string, v: unknown[] = []) => Object.values((await owner.query(q, v)).rows[0])[0] as string;
async function shop(slug: string) {
  const id = await one("insert into shops (slug, name, city, area, status) values ($1,$1,'Accra','Osu','active') returning id", [slug]);
  const p: string[] = [];
  for (let i = 0; i < 4; i++) {
    p.push(await one("insert into products (shop_id, title, price_minor, status) values ($1,$2,1000,'published') returning id", [id, `P${i}`]));
    const v = await one("insert into variants (shop_id, product_id) values ($1,$2) returning id", [id, p[i]]);
    if (i) await owner.query("select adjust_stock($1,3,'initial',null,null)", [v]); // the first is sold out
  }
  return { id, p };
}
let a: Awaited<ReturnType<typeof shop>>, b: typeof a;
beforeAll(async () => { a = await shop("live-a"); b = await shop("live-b"); });
const slots = (p: string[], ...codes: string[]) => codes.map((code, i) => ({ productId: p[i]!, code }));
const made = (r: Awaited<ReturnType<typeof saveLive>>) => { if (!("id" in r)) throw new Error(r.problem); return r.id; };

test("a draft can change freely; once codes are given out they never move to another item", async () => {
  const id = made(await saveLive(a.id, null, "One", slots(a.p, "D01", "D02"), false));
  expect(await findByCode(a.id, "D01")).toEqual([]);
  made(await saveLive(a.id, id, "One", slots([a.p[1]!, a.p[0]!, a.p[2]!], "d1", "d 2", "D03"), true));
  expect((await getLive(a.id, id))!.items.map((i) => [i.code, i.title])).toEqual([["D01", "P1"], ["D02", "P0"], ["D03", "P2"]]);
  expect(await findByCode(a.id, "D01")).toHaveLength(1);
  expect(await saveLive(a.id, id, "One", slots([a.p[0]!, a.p[1]!, a.p[2]!], "D01", "D02", "D03"), false)).toEqual({ problem: "FIXED" });
  expect(await saveLive(a.id, id, "One", [{ productId: a.p[3]!, code: "D01" }], false)).toEqual({ problem: "FIXED" });
  made(await saveLive(a.id, id, "One", [...slots([a.p[1]!, a.p[0]!], "D01", "D02"), { productId: a.p[3]!, code: "D04" }], false));
  expect((await getLive(a.id, id))!.items.map((i) => i.code)).toEqual(["D01", "D02", "D04"]);
  expect(await findByCode(a.id, "D03")).toEqual([]);
});

test("empty lists, repeated or impossible codes, and hidden products are refused", async () => {
  expect(await saveLive(b.id, null, "x", [], true)).toEqual({ problem: "EMPTY" });
  expect(await saveLive(b.id, null, "x", slots(b.p, "D01", "D1"), true)).toEqual({ problem: "CODES" });
  expect(await saveLive(b.id, null, "x", slots(b.p, "HELLO"), true)).toEqual({ problem: "CODES" });
  await owner.query("update products set status = 'unpublished' where id = $1", [b.p[3]]);
  expect(await saveLive(b.id, null, "x", [{ productId: b.p[3]!, code: "D01" }], true)).toEqual({ problem: "PRODUCT" });
  expect(await saveLive(b.id, null, "x", slots(a.p, "D01"), true)).toEqual({ problem: "PRODUCT" });
});

test("going live shows the first item in stock; one live at a time; codes outlive the live", async () => {
  const one_ = made(await saveLive(b.id, null, "One", slots(b.p, "D01", "D02"), true));
  const two = made(await saveLive(b.id, null, "Two", slots(b.p, "K01"), true));
  expect(await setLive(b.id, one_, "live")).toBeNull();
  const l = (await getLive(b.id, one_))!;
  expect(l.items.find((i) => i.id === l.spotlight)!.code).toBe("D02");
  expect(await setLive(b.id, two, "live")).toBe("OTHER_LIVE");
  expect(await showItem(b.id, one_, l.items[0]!.id)).toBeNull();
  expect(await showItem(a.id, one_, l.items[0]!.id)).toBe("GONE");
  expect(await showItem(b.id, two, l.items[0]!.id)).toBe("GONE");
  expect(await setLive(a.id, one_, "ended")).toBe("GONE");
  expect(await setLive(b.id, one_, "ended")).toBeNull();
  expect(await showItem(b.id, one_, l.items[0]!.id)).toBe("NOT_LIVE");
  expect(await findByCode(b.id, "D02")).toHaveLength(1);
  expect(await setLive(b.id, one_, "archived")).toBeNull();
  expect(await findByCode(b.id, "D02")).toEqual([]);
});

test("500 open pages of one shop all hear about the next item within 2 seconds, and another shop's pages hear nothing", async () => {
  const s = await shop("live-c");
  const id = made(await saveLive(s.id, null, "Big", slots(s.p, "D01", "D02", "D03"), true));
  await setLive(s.id, id, "live");
  const stop = new AbortController();
  const items = (await getLive(s.id, id))!.items;
  const hear = async (shopId: string) => {
    const r = watchShop(shopId, stop.signal)!.getReader(), d = new TextDecoder();
    for (;;) {
      const { value, done } = await r.read();
      if (done) return null;
      const t = d.decode(value);
      if (t.includes('"code":"D03"')) return performance.now();
    }
  };
  const pages = Array.from({ length: 500 }, () => hear(s.id));
  const other = hear(b.id);
  await new Promise((ok) => setTimeout(ok, 400));
  const from = performance.now();
  await showItem(s.id, id, items[2]!.id);
  const took = (await Promise.all(pages)).map((t) => t! - from);
  expect(Math.max(...took)).toBeLessThan(2000);
  stop.abort();
  expect(await other).toBeNull();
});
