import { createHash, randomInt, randomUUID } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, withShop, type Tx } from "../db/client.ts";
import { deliveryZones, liveSaleItems, liveSales, payments, pickupLocations, productImages, products, shops, variants } from "../db/schema.ts";
import { appUrl } from "../config.ts";
import { provider } from "../payments/provider.ts";
import { ruleBroken } from "../shops/manage.ts";
import { linkHash, linkToken, orderUrl } from "./link.ts";
import { totals, type Method } from "./quote.ts";

export type Pick = { variantId: string; qty: number };
export type Line = Pick & { productId: string; title: string; option: string; option1: string | null; option2: string | null; code: string | null; liveId: string | null; photo: string | null; priceMinor: number; left: number; onSale: boolean };
export const HOLD_MINUTES = 15;

/** Prices, names and stock always come from here, never from the buyer's phone. */
async function linesOf(tx: Tx, picks: Pick[]): Promise<Line[]> {
  if (!picks.length) return [];
  const rows = await tx.select().from(variants).innerJoin(products, eq(products.id, variants.productId)).where(inArray(variants.id, picks.map((p) => p.variantId)));
  const ids = [...new Set(rows.map((r) => r.products.id))];
  if (!ids.length) return [];
  const ph = await tx.select().from(productImages).where(inArray(productImages.productId, ids)).orderBy(asc(productImages.position));
  const codes = await tx.select({ productId: liveSaleItems.productId, code: liveSaleItems.code, liveId: liveSales.id }).from(liveSaleItems).innerJoin(liveSales, eq(liveSales.id, liveSaleItems.liveSaleId))
    .where(and(inArray(liveSaleItems.productId, ids), inArray(liveSales.status, ["live", "published", "ended"])))
    .orderBy(sql`${liveSales.status} = 'live' desc`, sql`coalesce(${liveSales.startsAt}, ${liveSales.createdAt}) desc`);
  return picks.flatMap((p) => {
    const r = rows.find((x) => x.variants.id === p.variantId);
    if (!r) return [];
    const v = r.variants, c = codes.find((x) => x.productId === v.productId);
    return [{ ...p, productId: v.productId, title: r.products.title, option1: v.option1, option2: v.option2, option: [v.option1, v.option2].filter(Boolean).join(", "), code: c?.code ?? null, liveId: c?.liveId ?? null, photo: ph.find((x) => x.productId === v.productId)?.objectKey ?? null, priceMinor: v.priceMinor ?? r.products.priceMinor, left: v.onHand - v.reserved, onSale: v.active && r.products.status === "published" }];
  });
}

export const cartPage = (shopId: string, picks: Pick[]) => withShop(shopId, async (tx) => {
  const lines = await linesOf(tx, picks);
  return {
    lines, itemsMinor: lines.reduce((n, l) => n + l.priceMinor * l.qty, 0),
    shop: (await tx.query.shops.findFirst({ where: eq(shops.id, shopId), columns: { name: true, area: true, city: true, allowPickup: true, allowArrangeLater: true, allowPaidDelivery: true, buyerPaysFee: true, returnsPolicy: true } }))!,
    pickup: (await tx.select({ id: pickupLocations.id, area: pickupLocations.area }).from(pickupLocations).where(eq(pickupLocations.active, true)).limit(1))[0] ?? null,
    zones: await tx.select({ id: deliveryZones.id, name: deliveryZones.name, feeMinor: deliveryZones.feeMinor, estimate: deliveryZones.estimate }).from(deliveryZones).where(eq(deliveryZones.active, true)).orderBy(asc(deliveryZones.feeMinor), asc(deliveryZones.name)),
  };
});

export type Checkout = { key: string; picks: Pick[]; method: Method; zoneId: string | null; address: string; name: string; phone: string; email: string | null; consent: boolean; shownTotal: number; userId: string | null };
export type Refused = { problem: "EMPTY" | "CHANGED" | "METHOD" | "NO_PAYMENTS" | "TOO_MANY" | "PAUSED" } | { problem: "SOLD_OUT"; line: Line };

const LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // nothing that can be misread aloud
const orderNumber = () => Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join("");

/** Creates the order and holds every item, or does nothing at all. The same checkout sent twice gives the same order. */
export async function placeOrder(shopId: string, c: Checkout): Promise<{ token: string; orderId: string } | Refused> {
  const token = linkToken(c.key), pay = provider();
  try {
    return await withShop(shopId, async (tx) => {
      const [again] = (await tx.execute<{ id: string }>(sql`select id from orders where checkout_key = ${c.key}`)).rows;
      if (again) return { token, orderId: again.id };
      if (!(await tx.execute<{ ok: boolean }>(sql`select switch_on('checkout') as ok`)).rows[0]!.ok) return { problem: "PAUSED" };
      // Holding stock costs nothing until payment, so one number may only have a few unpaid orders here at a time.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${shopId + c.phone}))`);
      const [open] = (await tx.execute<{ n: number }>(sql`select count(*)::int as n from orders where buyer_phone_e164 = ${c.phone} and stock = 'reserved' and payment_status = 'pending'`)).rows;
      if (open!.n >= 3) return { problem: "TOO_MANY" };
      const lines = await linesOf(tx, c.picks);
      if (!lines.length) return { problem: "EMPTY" };
      const gone = lines.find((l) => !l.onSale || l.left < l.qty);
      if (gone || lines.length !== c.picks.length) return gone ? { problem: "SOLD_OUT", line: gone } : { problem: "CHANGED" };
      const shop = (await tx.query.shops.findFirst({ where: eq(shops.id, shopId) }))!;
      const place = c.method === "pickup" ? (await tx.select().from(pickupLocations).where(eq(pickupLocations.active, true)).limit(1))[0] : undefined;
      const zone = c.method === "delivery_paid" && c.zoneId ? (await tx.select().from(deliveryZones).where(and(eq(deliveryZones.id, c.zoneId), eq(deliveryZones.active, true))))[0] : undefined;
      if (c.method === "pickup" ? !shop.allowPickup || !place : c.method === "delivery_paid" ? !shop.allowPaidDelivery || !zone : !shop.allowArrangeLater || !c.consent) return { problem: "METHOD" };
      const t = totals(lines.reduce((n, l) => n + l.priceMinor * l.qty, 0), zone?.feeMinor ?? 0, c.method, shop.buyerPaysFee);
      if (t.totalMinor !== c.shownTotal) return { problem: "CHANGED" };
      const account = await payAccount(tx, pay);
      if (!account) return { problem: "NO_PAYMENTS" };
      const snapshot = place ? { area: place.area, instructions: place.instructions, hours: place.hours } : zone ? { area: zone.name, address: c.address, estimate: zone.estimate } : {};
      const id = randomUUID();
      await tx.execute(sql`
        insert into orders (id, shop_id, number, checkout_key, access_token_hash, buyer_user_id, buyer_name, buyer_phone_e164, buyer_email, live_sale_id, method,
                            pickup_location_id, delivery_zone_id, delivery_snapshot, contact_share_consent, items_minor, delivery_minor, buyer_fee_minor, total_minor)
        values (${id}, ${shopId}, ${orderNumber()}, ${c.key}, ${linkHash(token)}, ${c.userId}, ${c.name}, ${c.phone}, ${c.email}, ${lines.find((l) => l.liveId)?.liveId ?? null}, ${c.method},
                ${place?.id ?? null}, ${zone?.id ?? null}, ${JSON.stringify(snapshot)}, ${c.consent}, ${t.itemsMinor}, ${t.deliveryMinor}, ${t.feeMinor}, ${t.totalMinor})`);
      for (const l of lines)
        await tx.execute(sql`insert into order_items (shop_id, order_id, variant_id, title, option1, option2, live_code, unit_price_minor, qty)
          values (${shopId}, ${id}, ${l.variantId}, ${l.title}, ${l.option1}, ${l.option2}, ${l.code}, ${l.priceMinor}, ${l.qty})`);
      await tx.execute(sql`select reserve_order(${id}, make_interval(mins => ${HOLD_MINUTES}))`);
      await tx.execute(sql`insert into order_events (shop_id, order_id, event) values (${shopId}, ${id}, 'placed')`);
      await newAttempt(tx, shopId, id, t.totalMinor, account, pay);
      return { token, orderId: id };
    });
  } catch (e) {
    // The same tap arriving twice at the same moment: the other one won.
    if (isUnique(e, "orders_checkout_key_key") || isUnique(e, "orders_access_token_hash_key")) return placeOrder(shopId, c);
    if (isUnique(e, "orders_number_key")) return placeOrder(shopId, c);
    if (ruleBroken(e) !== "OUT_OF_STOCK") throw e;
    const { lines } = await cartPage(shopId, c.picks);
    const line = lines.find((l) => l.left < l.qty || !l.onSale) ?? lines[0];
    return line ? { problem: "SOLD_OUT", line } : { problem: "EMPTY" };
  }
}
function isUnique(e: unknown, name: string) {
  for (let x = e as { code?: string; constraint?: string; cause?: unknown } | undefined; x; x = x.cause as typeof x) if (x.code === "23505" && x.constraint === name) return true;
  return false;
}

type P = ReturnType<typeof provider>;
async function payAccount(tx: Tx, pay: P) {
  if (pay.name === "local") return "local";
  const { rows } = await tx.execute<{ ref: string }>(sql`select provider_ref as ref from payment_accounts where provider = ${pay.name} and environment = ${pay.environment} and status in ('test_ready','live_ready') and provider_ref is not null`);
  return rows[0]?.ref ?? null;
}
async function newAttempt(tx: Tx, shopId: string, orderId: string, amount: number, account: string, pay: P) {
  await tx.execute(sql`insert into payments (shop_id, order_id, provider, environment, reference, provider_account_ref, amount_minor)
    values (${shopId}, ${orderId}, ${pay.name}, ${pay.environment}, ${`dwl-${randomUUID()}`}, ${account}, ${amount})`);
}

/** Tells the worker to ask the provider about this payment. The website itself can never mark anything paid. */
export async function nudge(reference: string) {
  const slot = Math.floor(Date.now() / 4000);
  await db().execute(sql`select note_payment(${provider().name}, ${createHash("sha256").update(`look:${reference}:${slot}`).digest()}, 'look', ${reference}, '{}')`);
}

/** Longer than the provider call may take, so a slow answer is never mistaken for a lost one. */
const OPENING = "30 seconds";
type Step = { go: string } | { stay: true };
/** The address of the provider's page for this order. Asks about the last attempt first, so a buyer is not sent to pay twice. */
export async function payPage(shopId: string, orderId: string): Promise<Step> {
  const pay = provider(), end = Date.now() + 12_000;
  while (Date.now() < end) {
    const found = await withShop(shopId, async (tx) => {
      const [o] = (await tx.execute<{ number: string; email: string | null; key: string }>(sql`
        select number, buyer_email as email, checkout_key as key from orders where id = ${orderId} and payment_status = 'pending' and stock = 'reserved' and reserved_until > now()`)).rows;
      if (!o) return null;
      const [p] = (await tx.execute<{ id: string; reference: string; url: string | null; account: string; amount: string; opening: boolean }>(sql`
        select id, reference, checkout_url as url, provider_account_ref as account, amount_minor as amount, coalesce(started_at > now() - ${OPENING}::interval, false) as opening
        from payments where order_id = ${orderId} order by created_at desc limit 1`)).rows;
      return p ? { o, p } : null;
    });
    if (!found) return { stay: true };
    const { o, p } = found;
    // Another tap is opening this payment right now: wait for its page rather than opening a second one.
    if (p.opening && !p.url) { await new Promise((r) => setTimeout(r, 150)); continue; }
    const is = await pay.check(p.reference);
    if (is.state === "success") { await nudge(p.reference); return { stay: true }; }
    if (is.state === "missing") {
      const [mine] = await withShop(shopId, async (tx) => (await tx.execute(sql`
        update payments set started_at = now() where id = ${p.id} and checkout_url is null and (started_at is null or started_at <= now() - ${OPENING}::interval) returning id`)).rows);
      if (!mine) continue;
      try {
        const url = await pay.start({ reference: p.reference, amountMinor: Number(p.amount), account: p.account, orderNumber: o.number, returnUrl: orderUrl(o.key), email: o.email ?? `${o.number.toLowerCase()}@${process.env.PAYMENT_EMAIL_DOMAIN ?? new URL(appUrl()).hostname}` });
        await withShop(shopId, (tx) => tx.update(payments).set({ checkoutUrl: url }).where(eq(payments.id, p.id)));
        return { go: url };
      } catch (e) {
        await withShop(shopId, (tx) => tx.execute(sql`update payments set started_at = null where id = ${p.id}`));
        throw e;
      }
    }
    if (is.state !== "failed" && p.url) return { go: p.url };
    // That attempt is over, or its page was lost before any buyer saw it. The lock makes two taps add one new attempt, not two.
    await withShop(shopId, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${orderId}))`);
      const [last] = (await tx.execute<{ id: string; used: boolean }>(sql`select id, checkout_url is not null or coalesce(started_at > now() - ${OPENING}::interval, false) as used from payments where order_id = ${orderId} order by created_at desc limit 1`)).rows;
      if (last!.id === p.id && (is.state === "failed" || !last!.used)) await newAttempt(tx, shopId, orderId, Number(p.amount), p.account, pay);
    });
  }
  return { stay: true };
}

/** False when a payment is under way or done: money may already be moving. */
export async function cancelOrder(shopId: string, orderId: string): Promise<boolean> {
  const refs = await withShop(shopId, (tx) => tx.select({ r: payments.reference }).from(payments).where(eq(payments.orderId, orderId)));
  for (const { r } of refs) {
    const { state } = await provider().check(r);
    if (state === "success" || state === "pending") { await nudge(r); return false; }
  }
  return withShop(shopId, async (tx) => {
    const [r] = (await tx.execute<{ ok: boolean }>(sql`select release_order(${orderId}, 'cancelled') as ok`)).rows;
    if (r!.ok) await tx.execute(sql`insert into order_events (shop_id, order_id, event) values (${shopId}, ${orderId}, 'cancelled')`);
    return r!.ok;
  });
}

export async function findOrder(token: string) {
  if (!/^[\w-]{32}$/.test(token)) return null;
  const { rows } = await db().execute<{ id: string; shop_id: string; slug: string }>(sql`select * from order_by_link(${linkHash(token)})`);
  return rows[0] ? { id: rows[0].id, shopId: rows[0].shop_id, slug: rows[0].slug } : null;
}
export const resendLink = (number: string, phone: string) => db().execute(sql`select resend_link(${number}, ${phone})`);
