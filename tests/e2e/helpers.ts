import { readFileSync } from "node:fs";
import pg from "pg";
import type { Page } from "@playwright/test";

/** The newest code "sent" to this person. Nothing really leaves the machine. */
export function codeFor(to: string) {
  const all = readFileSync(".data/messages.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return all.findLast((m) => m.to === to).text.match(/\d{6}/)[0] as string;
}
export const unique = () => String(process.hrtime.bigint() % 10_000_000n).padStart(7, "0");

export async function signIn(page: Page, email: string) {
  await page.goto("/sell/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send my code" }).click();
  await page.getByLabel("6-digit code").waitFor();
  await page.reload(); // as phones do after someone leaves to read the code
  await page.getByLabel("6-digit code").fill(codeFor(email));
  await page.getByRole("button", { name: "Continue" }).click();
}
export const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
/** A shop of its own for one test, already open, with stock. Made through the database because opening needs DwaLive staff. */
export async function openShop(slug: string, items: [title: string, price: number, option: string, stock: Record<string, number>][]) {
  const db = new pg.Client({ connectionString: process.env.OWNER_DATABASE_URL ?? "postgres://postgres@127.0.0.1:5433/dwalive" });
  await db.connect();
  const one = async (q: string, v: unknown[] = []) => Object.values((await db.query(q, v)).rows[0])[0] as string;
  const email = `${slug}@example.com`, phone = `+23320${unique()}`;
  const shop = await one("insert into shops (slug, name, status, city, area, returns_policy, allow_pickup, allow_paid_delivery, public_phone_e164) values ($1,$2,'active','Accra','Osu','3 days',true,true,$3) returning id", [slug, `Shop ${slug}`, phone]);
  const user = await one("insert into users (name, email, email_verified, phone_e164, phone_verified) values ('Seller',$1,true,$2,true) returning id", [email, phone]);
  await db.query("insert into shop_members (shop_id, user_id, role) values ($1,$2,'owner')", [shop, user]);
  await db.query("insert into pickup_locations (shop_id, name, area, instructions) values ($1,'Osu','Osu','Blue gate')", [shop]);
  await db.query("insert into delivery_zones (shop_id, name, fee_minor) values ($1,'Osu',2000),($1,'Tema',3000)", [shop]);
  for (const [i, [title, price, label, stock]] of items.entries()) {
    const p = await one("insert into products (shop_id, title, price_minor, status, option1_label, created_at) values ($1,$2,$3,'published',$4, now() - make_interval(mins => $5)) returning id", [shop, title, price, label || "Size", i]);
    await db.query("insert into product_images (shop_id, product_id, object_key, width, height) values ($1,$2,$3,760,1000)", [shop, p, `sample/d0${(i % 9) + 1}.webp`]);
    for (const [o, n] of Object.entries(stock)) {
      const v = await one("insert into variants (shop_id, product_id, option1) values ($1,$2,$3) returning id", [shop, p, o || null]);
      if (n) await db.query("select adjust_stock($1,$2,'initial',null,null)", [v, n]);
    }
  }
  await db.end();
  return { id: shop, slug, email, phone };
}
