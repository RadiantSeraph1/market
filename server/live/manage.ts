import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { withShop, type Tx } from "../db/client.ts";
import { liveSaleItems, liveSales, productImages, products, variants } from "../db/schema.ts";
import { isId } from "../products/manage.ts";
import { normalizeCode } from "./code.ts";

export type LiveItem = { id: string; productId: string; code: string; title: string; priceMinor: number; status: string; photo: string | null; left: number; held: number; options: { name: string; left: number }[] };

async function itemsOf(tx: Tx, liveIds: string[]): Promise<(LiveItem & { liveId: string })[]> {
  if (!liveIds.length) return [];
  const rows = await tx.select({ id: liveSaleItems.id, liveId: liveSaleItems.liveSaleId, productId: products.id, code: liveSaleItems.code, title: products.title, priceMinor: products.priceMinor, status: products.status })
    .from(liveSaleItems).innerJoin(products, eq(products.id, liveSaleItems.productId))
    .where(inArray(liveSaleItems.liveSaleId, liveIds)).orderBy(asc(liveSaleItems.position));
  const ids = [...new Set(rows.map((r) => r.productId))];
  if (!ids.length) return [];
  const vs = await tx.select().from(variants).where(and(inArray(variants.productId, ids), eq(variants.active, true))).orderBy(asc(variants.position));
  const ph = await tx.select().from(productImages).where(inArray(productImages.productId, ids)).orderBy(asc(productImages.position));
  return rows.map((r) => {
    const mine = vs.filter((v) => v.productId === r.productId);
    return {
      ...r, photo: ph.find((x) => x.productId === r.productId)?.objectKey ?? null,
      left: mine.reduce((n, v) => n + v.onHand - v.reserved, 0), held: mine.reduce((n, v) => n + v.reserved, 0),
      options: mine.filter((v) => v.option1 || v.option2).map((v) => ({ name: [v.option1, v.option2].filter(Boolean).join(", "), left: v.onHand - v.reserved })),
    };
  });
}

export const liveList = (shopId: string) => withShop(shopId, async (tx) => {
  const lives = await tx.select().from(liveSales).orderBy(desc(sql`${liveSales.status} = 'live'`), desc(liveSales.createdAt)).limit(60);
  const items = await itemsOf(tx, lives.map((l) => l.id));
  return lives.map((l) => { const mine = items.filter((i) => i.liveId === l.id); return { id: l.id, title: l.title, status: l.status, count: mine.length, photos: mine.slice(0, 4).map((i) => i.photo) }; });
});

export async function getLive(shopId: string, id: string) {
  if (!isId(id)) return null;
  return withShop(shopId, async (tx) => {
    const live = await tx.query.liveSales.findFirst({ where: eq(liveSales.id, id) });
    if (!live) return null;
    const items = await itemsOf(tx, [id]);
    const paid = (await tx.execute<{ product: string; qty: number }>(sql`
      select v.product_id as product, sum(i.qty)::int as qty from orders o join order_items i on i.order_id = o.id join variants v on v.id = i.variant_id
      where o.live_sale_id = ${id} and o.payment_status = 'paid' group by 1`)).rows;
    const [totals] = (await tx.execute<{ orders: number; pending: number; items_minor: string }>(sql`
      select count(*) filter (where payment_status = 'paid')::int as orders, count(*) filter (where payment_status = 'pending' and status = 'pending_payment')::int as pending,
             coalesce(sum(items_minor) filter (where payment_status = 'paid'), 0) as items_minor from orders where live_sale_id = ${id}`)).rows;
    return {
      id, title: live.title, status: live.status, spotlight: live.spotlightItemId,
      items: items.map((i) => ({ ...i, paid: paid.find((p) => p.product === i.productId)?.qty ?? 0 })),
      orders: totals!.orders, pending: totals!.pending, soldMinor: Number(totals!.items_minor),
    };
  });
}
export type Live = NonNullable<Awaited<ReturnType<typeof getLive>>>;

/** Products that can go into a live, newest first. */
export const pickable = (shopId: string) => withShop(shopId, async (tx) => {
  const rows = await tx.select({ id: products.id, title: products.title, priceMinor: products.priceMinor, status: products.status }).from(products)
    .where(sql`${products.status} <> 'removed_by_platform'`).orderBy(desc(products.createdAt));
  const ph = await tx.select().from(productImages).orderBy(asc(productImages.position));
  const vs = await tx.select().from(variants).where(eq(variants.active, true));
  return rows.map((r) => ({ ...r, photo: ph.find((x) => x.productId === r.id)?.objectKey ?? null, left: vs.filter((v) => v.productId === r.id).reduce((n, v) => n + v.onHand - v.reserved, 0) }));
});

export type Problem = "GONE" | "EMPTY" | "CODES" | "PRODUCT" | "FIXED" | "OTHER_LIVE" | "NOT_LIVE";
export type Slot = { productId: string; code: string };

/**
 * Saves the list. Before it is published the seller can change anything. Afterwards codes have been said out loud,
 * so they never move to another product: items can only be added or taken away.
 */
export async function saveLive(shopId: string, id: string | null, title: string, slots: Slot[], publish: boolean): Promise<{ id: string } | { problem: Problem }> {
  const list = slots.map((s) => ({ productId: s.productId, code: normalizeCode(s.code) }));
  if (publish && !list.length) return { problem: "EMPTY" };
  if (list.some((s) => !s.code) || new Set(list.map((s) => s.code)).size !== list.length || new Set(list.map((s) => s.productId)).size !== list.length) return { problem: "CODES" };
  return withShop(shopId, async (tx): Promise<{ id: string } | { problem: Problem }> => {
    let status = "draft";
    if (id) {
      const [l] = await tx.select().from(liveSales).where(eq(liveSales.id, id)).for("update");
      if (!l) return { problem: "GONE" };
      status = l.status;
    }
    const known = list.length ? await tx.select({ id: products.id, status: products.status }).from(products).where(inArray(products.id, list.map((s) => s.productId))) : [];
    if (known.length !== list.length || known.some((p) => p.status === "removed_by_platform")) return { problem: "PRODUCT" };
    const was = id ? await tx.select().from(liveSaleItems).where(eq(liveSaleItems.liveSaleId, id)) : [];
    if (status !== "draft" && list.some((s) => was.some((w) => (w.code === s.code) !== (w.productId === s.productId)))) return { problem: "FIXED" };
    // Buyers only see published products. One hidden after the live was published may stay in the list.
    if (known.some((p) => p.status !== "published" && (status === "draft" ? publish : !was.some((w) => w.productId === p.id)))) return { problem: "PRODUCT" };
    if (id) await tx.update(liveSales).set({ title }).where(eq(liveSales.id, id));
    else id = (await tx.insert(liveSales).values({ shopId, title }).returning({ id: liveSales.id }))[0]!.id;
    const drop = status === "draft" ? was : was.filter((w) => !list.some((s) => s.productId === w.productId));
    if (drop.length) {
      await tx.update(liveSales).set({ spotlightItemId: null }).where(and(eq(liveSales.id, id), inArray(liveSales.spotlightItemId, drop.map((d) => d.id))));
      await tx.delete(liveSaleItems).where(inArray(liveSaleItems.id, drop.map((d) => d.id)));
    }
    const kept = was.filter((w) => !drop.includes(w));
    for (const [position, s] of list.entries()) {
      const old = kept.find((k) => k.productId === s.productId);
      if (old) await tx.update(liveSaleItems).set({ position }).where(eq(liveSaleItems.id, old.id));
      else await tx.insert(liveSaleItems).values({ shopId, liveSaleId: id, productId: s.productId, code: s.code!, position });
    }
    if (publish && status === "draft") await tx.update(liveSales).set({ status: "published" }).where(eq(liveSales.id, id));
    return { id };
  });
}

/** Going live shows the first item that can be bought. Ending keeps every code working for people watching the replay. */
export const setLive = (shopId: string, id: string, to: "live" | "ended" | "archived"): Promise<Problem | null> => withShop(shopId, async (tx) => {
  const [l] = await tx.select().from(liveSales).where(eq(liveSales.id, id)).for("update");
  if (!l || l.status === "draft") return "GONE";
  if (to !== "live") {
    await tx.update(liveSales).set({ status: to, spotlightItemId: null, endedAt: l.endedAt ?? new Date().toISOString() }).where(eq(liveSales.id, id));
    return null;
  }
  const items = (await itemsOf(tx, [id])).filter((i) => i.status === "published");
  if (!items.length) return "EMPTY";
  if ((await tx.select({ id: liveSales.id }).from(liveSales).where(and(eq(liveSales.status, "live"), sql`${liveSales.id} <> ${id}`))).length) return "OTHER_LIVE";
  await tx.update(liveSales).set({ status: "live", startsAt: new Date().toISOString(), endedAt: null, spotlightItemId: (items.find((i) => i.left > 0) ?? items[0]!).id }).where(eq(liveSales.id, id));
  return null;
});

export const showItem = (shopId: string, liveId: string, itemId: string): Promise<Problem | null> => withShop(shopId, async (tx) => {
  const [item] = await tx.select({ id: liveSaleItems.id }).from(liveSaleItems).where(and(eq(liveSaleItems.id, itemId), eq(liveSaleItems.liveSaleId, liveId)));
  if (!item) return "GONE";
  const done = await tx.update(liveSales).set({ spotlightItemId: itemId, spotlightVersion: sql`${liveSales.spotlightVersion} + 1` }).where(and(eq(liveSales.id, liveId), eq(liveSales.status, "live"))).returning({ id: liveSales.id });
  return done.length ? null : "NOT_LIVE";
});
