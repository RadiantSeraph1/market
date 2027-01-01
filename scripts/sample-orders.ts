import { randomUUID } from "node:crypto";
import { platformDb } from "../server/db/platform.ts";
import { cartPage, payPage, placeOrder } from "../server/orders/buy.ts";
import { totals, type Method } from "../server/orders/quote.ts";
import { resolveShop, shopPage } from "../server/shops/storefront.ts";
import { readLocal, saveLocal } from "../server/payments/local.ts";
import { settle } from "../server/payments/settle.ts";
import { expireOrders } from "../server/worker/jobs.ts";
import { sql } from "drizzle-orm";

/** Invented orders for the sample shop, made the way real ones are. Works only with the pretend payment page. */
if (process.env.PAYMENTS !== "local") throw new Error("Only for local use");
const shop = (await resolveShop("adwoas-closet"))!;
const page = await shopPage(shop.id), items = [...(page.now ? [page.now] : []), ...page.inLive, ...page.others];
const pick = (code: string) => items.find((i) => i.code === code)!.options.find((o) => o.available > 0)!.id;
async function order(name: string, phone: string, codes: string[], method: Method, how: "pay" | "late" | "wait") {
  const picks = codes.map((c) => ({ variantId: pick(c), qty: 1 })), c = await cartPage(shop.id, picks), zone = c.zones[1];
  const r = await placeOrder(shop.id, { key: randomUUID(), picks, method, zoneId: method === "delivery_paid" ? zone!.id : null, address: "House 12, behind the Shell station", name, phone, email: null, consent: method === "arrange_later", shownTotal: totals(c.itemsMinor, zone?.feeMinor ?? 0, method, c.shop.buyerPaysFee).totalMinor, userId: null });
  if ("problem" in r) throw new Error(r.problem);
  await payPage(shop.id, r.orderId);
  if (how === "wait") return console.log(`${name}: /o/${r.token}`);
  const [p] = (await platformDb().execute<{ reference: string }>(sql`select reference from payments where order_id = ${r.orderId}`)).rows;
  if (how === "late") {
    await platformDb().execute(sql`update orders set reserved_until = now() - interval '1 minute' where id = ${r.orderId}`);
    await expireOrders();
    await platformDb().execute(sql`select adjust_stock(${picks[0]!.variantId}, -(select on_hand - reserved from variants where id = ${picks[0]!.variantId}), 'offline_sale', null, null)`);
  }
  await saveLocal({ ...(await readLocal(p!.reference))!, state: "success" });
  await settle(p!.reference);
  console.log(`${name}: /o/${r.token}`);
}
await order("Efua Boateng", "+233241110001", ["D04"], "delivery_paid", "pay");
await order("Yaw Darko", "+233241110002", ["D02", "D05"], "pickup", "pay");
await order("Abena Osei", "+233241110003", ["D07"], "arrange_later", "pay");
await order("Kojo Asante", "+233241110004", ["D06"], "pickup", "late");
await order("Akosua Frimpong", "+233241110005", ["D01"], "pickup", "wait");
process.exit(0);
