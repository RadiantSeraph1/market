import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { withShop, type Tx } from "../db/client.ts";
import { inventoryLedger, productImages, products, variants } from "../db/schema.ts";
import { ruleBroken } from "../shops/manage.ts";

export type Choice = { option1: string | null; option2: string | null; stock: number; seen: number };
export type ProductInput = {
  title: string; description: string | null; priceMinor: number; publish: boolean;
  option1Label: string; option2Label: string; choices: Choice[];
  photos: { key: string; width: number; height: number }[]; removePhotos: string[];
};
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isId = (s: unknown): s is string => typeof s === "string" && UUID.test(s);

export const productList = (shopId: string) => withShop(shopId, async (tx) => {
  const rows = await tx.select().from(products).orderBy(desc(products.createdAt), asc(products.id));
  const vs = await tx.select().from(variants).where(eq(variants.active, true));
  const ph = await tx.select().from(productImages).orderBy(asc(productImages.position));
  return rows.map((p) => {
    const mine = vs.filter((v) => v.productId === p.id);
    const available = mine.reduce((n, v) => n + v.onHand - v.reserved, 0);
    const short = mine.filter((v) => v.onHand - v.reserved <= v.lowStockAt).sort((a, b) => a.onHand - a.reserved - b.onHand + b.reserved)[0];
    const left = short ? short.onHand - short.reserved : 0;
    return {
      id: p.id, title: p.title, status: p.status, priceMinor: p.priceMinor,
      photo: ph.find((x) => x.productId === p.id)?.objectKey ?? null,
      available,
      /** The size or colour closest to selling out, in words. Null when there is plenty of everything. */
      short: !short ? null : available <= 0 ? "Sold out" : [[short.option1, short.option2].filter(Boolean).join(", "), left ? `${left} left` : "sold out"].filter(Boolean).join(": "),
    };
  });
});
export type ProductRow = Awaited<ReturnType<typeof productList>>[number];

const variantsOf = (tx: Tx, id: string) => tx.select().from(variants).where(eq(variants.productId, id)).orderBy(asc(variants.position), asc(variants.id));

export async function productForEdit(shopId: string, id: string) {
  if (!isId(id)) return null;
  return withShop(shopId, async (tx) => {
    const p = await tx.query.products.findFirst({ where: eq(products.id, id) });
    if (!p) return null;
    return {
      ...p,
      photos: (await tx.select().from(productImages).where(eq(productImages.productId, id)).orderBy(asc(productImages.position))).map((x) => ({ id: x.id, key: x.objectKey })),
      variants: (await variantsOf(tx, id)).filter((v) => v.active).map((v) => ({ id: v.id, option1: v.option1, option2: v.option2, onHand: v.onHand, held: v.reserved })),
    };
  });
}

const adjust = (tx: Tx, variant: string, delta: number, reason: string, actor: string, note: string | null = null) =>
  tx.execute(sql`select adjust_stock(${variant}, ${delta}, ${reason}::stock_reason, ${actor}, ${note})`);

/**
 * Creates or changes a product, all or nothing. Stock arrives as "I saw 4, make it 6" and is saved as +2,
 * so an item sold while the seller was typing is not put back.
 */
export async function saveProduct(shopId: string, actor: string, id: string | null, d: ProductInput): Promise<{ id: string } | { problem: string }> {
  try {
    return await withShop(shopId, async (tx) => {
      const about = { title: d.title, description: d.description, priceMinor: d.priceMinor, option1Label: d.option1Label, option2Label: d.option2Label };
      if (id) {
        const [p] = await tx.select({ status: products.status }).from(products).where(eq(products.id, id)).for("update");
        if (!p) return { problem: "GONE" };
        if (p.status === "removed_by_platform") return { problem: "REMOVED" };
        await tx.update(products).set({ ...about, status: d.publish ? "published" : p.status === "draft" ? "draft" : "unpublished" }).where(eq(products.id, id));
      } else {
        id = (await tx.insert(products).values({ shopId, ...about, status: d.publish ? "published" : "draft" }).returning({ id: products.id }))[0]!.id;
      }
      if (d.removePhotos.length) await tx.delete(productImages).where(and(eq(productImages.productId, id), inArray(productImages.id, d.removePhotos)));
      const kept = await tx.select({ position: productImages.position }).from(productImages).where(eq(productImages.productId, id));
      if (d.publish && !kept.length && !d.photos.length) throw Object.assign(new Error("NEEDS_PHOTO"), { code: "P0001" });
      const from = Math.max(-1, ...kept.map((k) => k.position)) + 1;
      if (d.photos.length) await tx.insert(productImages).values(d.photos.map((p, i) => ({ shopId, productId: id!, objectKey: p.key, width: p.width, height: p.height, position: from + i, alt: d.title })));

      const old = await variantsOf(tx, id);
      for (const v of old.filter((v) => v.active && !d.choices.some((c) => c.option1 === v.option1 && c.option2 === v.option2)))
        await tx.update(variants).set({ active: false }).where(eq(variants.id, v.id));
      for (const [position, c] of d.choices.entries()) {
        const was = old.find((v) => v.option1 === c.option1 && v.option2 === c.option2);
        let delta = c.stock - c.seen, vid = was?.id;
        if (was) {
          if (!was.active) delta = c.stock - was.onHand;
          await tx.update(variants).set({ position, active: true }).where(eq(variants.id, was.id));
        } else {
          delta = c.stock;
          // Written out because this login may not name the stock columns at all, even to leave them at zero.
          vid = (await tx.execute<{ id: string }>(sql`insert into variants (shop_id, product_id, option1, option2, position) values (${shopId}, ${id}, ${c.option1}, ${c.option2}, ${position}) returning id`)).rows[0]!.id;
        }
        if (delta) await adjust(tx, vid!, delta, was ? (delta > 0 ? "restock" : "correction") : "initial", actor);
      }
      return { id };
    });
  } catch (e) { return { problem: ruleBroken(e) }; }
}

export async function setPublished(shopId: string, id: string, on: boolean): Promise<string | null> {
  return withShop(shopId, async (tx) => {
    const [p] = await tx.select({ status: products.status }).from(products).where(eq(products.id, id)).for("update");
    if (!p || p.status === "removed_by_platform") return "REMOVED";
    if (on && !(await tx.select({ id: productImages.id }).from(productImages).where(eq(productImages.productId, id)).limit(1)).length) return "NEEDS_PHOTO";
    await tx.update(products).set({ status: on ? "published" : "unpublished" }).where(eq(products.id, id));
    return null;
  });
}

export type StockMove = "restock" | "offline_sale" | "damage" | "return" | "correction";
export async function moveStock(shopId: string, actor: string, variant: string, delta: number, reason: StockMove, note: string | null = null): Promise<string | null> {
  try { await withShop(shopId, (tx) => adjust(tx, variant, delta, reason, actor, note)); return null; } catch (e) { return ruleBroken(e); }
}

export async function stockHistory(shopId: string, productId: string) {
  return withShop(shopId, (tx) =>
    tx.select({ id: inventoryLedger.id, at: inventoryLedger.createdAt, delta: inventoryLedger.deltaOnHand, held: inventoryLedger.deltaReserved, reason: inventoryLedger.reason, note: inventoryLedger.note, option1: variants.option1, option2: variants.option2 })
      .from(inventoryLedger).innerJoin(variants, eq(variants.id, inventoryLedger.variantId))
      .where(eq(variants.productId, productId)).orderBy(desc(inventoryLedger.id)).limit(60));
}

