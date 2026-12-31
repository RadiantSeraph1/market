import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db, withShop, type Tx } from "../db/client.ts";
import { liveSaleItems, liveSales, productImages, products, shops, variants } from "../db/schema.ts";

export type Option = { id: string; name: string; priceMinor: number; available: number };
export type Item = {
  id: string;
  title: string;
  description: string | null;
  code: string | null;
  priceMinor: number;
  priceVaries: boolean;
  optionLabel: string;
  options: Option[];
  available: number;
  photos: { key: string; width: number; height: number; alt: string }[];
};
export type LiveRef = { id: string; title: string; on: boolean };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Lives whose codes buyers may use: the one running now, and past ones people watch as replays. */
const OPEN = ["live", "published", "ended"] as const;

export type ShopRef = { id: string; slug: string };

/** Finds an open shop by its web name. `slug` is the current name, so an old link can be sent on. */
export async function resolveShop(slug: string, on = db()): Promise<ShopRef | null> {
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) return null;
  const { rows } = await on.execute<ShopRef>(sql`select id, slug from resolve_shop(${slug})`);
  return rows[0] ?? null;
}

const profile = (tx: Tx, id: string) =>
  tx.query.shops.findFirst({
    where: eq(shops.id, id),
    columns: { name: true, city: true, area: true, about: true, returnsPolicy: true, deliveryPolicy: true, allowPickup: true, allowArrangeLater: true, allowPaidDelivery: true, buyerPaysFee: true },
  });

/** Published products only, whatever ids are asked for. Every public page reads products through here. */
async function publishedItems(tx: Tx, only?: string[]): Promise<Item[]> {
  if (only && !only.length) return [];
  const rows = await tx
    .select({ id: products.id, title: products.title, description: products.description, priceMinor: products.priceMinor, l1: products.option1Label, l2: products.option2Label })
    .from(products)
    .where(and(eq(products.status, "published"), only ? inArray(products.id, only) : undefined))
    .orderBy(desc(products.createdAt), asc(products.id));
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  const vs = await tx
    .select()
    .from(variants)
    .where(and(inArray(variants.productId, ids), eq(variants.active, true)))
    .orderBy(asc(variants.position), asc(variants.id));
  const ph = await tx.select().from(productImages).where(inArray(productImages.productId, ids)).orderBy(asc(productImages.position));
  return rows.map(({ l1, l2, ...p }) => {
    const mine = vs.filter((v) => v.productId === p.id);
    const options = mine.map((v) => ({
      id: v.id,
      name: [v.option1, v.option2].filter(Boolean).join(", "),
      priceMinor: v.priceMinor ?? p.priceMinor,
      available: v.onHand - v.reserved,
    }));
    const prices = options.map((o) => o.priceMinor);
    const labels = [mine.some((v) => v.option1) && l1, mine.some((v) => v.option2) && l2].filter(Boolean) as string[];
    return {
      ...p,
      code: null,
      priceMinor: prices.length ? Math.min(...prices) : p.priceMinor,
      priceVaries: new Set(prices).size > 1,
      optionLabel: labels.map((l, i) => (i ? l.toLowerCase() : l)).join(" and "),
      options,
      available: options.reduce((n, o) => n + o.available, 0),
      photos: ph.filter((x) => x.productId === p.id).map((x) => ({ key: x.objectKey, width: x.width, height: x.height, alt: x.alt ?? p.title })),
    };
  });
}

const openLives = (tx: Tx) =>
  tx
    .select({ id: liveSales.id, title: liveSales.title, status: liveSales.status, spotlight: liveSales.spotlightItemId })
    .from(liveSales)
    .where(inArray(liveSales.status, [...OPEN]))
    .orderBy(desc(sql`${liveSales.status} = 'live'`), desc(sql`coalesce(${liveSales.startsAt}, ${liveSales.createdAt})`));

/** The shop page: the item being shown now, the rest of that live, then everything else on sale. */
export function shopPage(shopId: string, on = db(), only?: string) {
  return withShop(shopId, async (tx) => {
    const shop = (await profile(tx, shopId))!;
    const live = only ? (await openLives(tx)).find((l) => l.id === only) : (await openLives(tx).limit(1))[0];
    const all = await publishedItems(tx);
    const coded = live
      ? await tx.select().from(liveSaleItems).where(eq(liveSaleItems.liveSaleId, live.id)).orderBy(asc(liveSaleItems.position))
      : [];
    const inLive = coded.flatMap((c) => {
      const p = all.find((x) => x.id === c.productId);
      return p ? [{ ...p, code: c.code, itemId: c.id }] : [];
    });
    const isOn = live?.status === "live";
    const now = isOn ? (inLive.find((i) => i.itemId === live.spotlight) ?? null) : null;
    const soldLast = (a: Item, b: Item) => Number(!a.available) - Number(!b.available);
    const strip = ({ itemId: _, ...i }: (typeof inLive)[number]): Item => i;
    return {
      shop,
      live: live ? { id: live.id, title: live.title, on: isOn } : null,
      now: now && strip(now),
      inLive: inLive.filter((i) => i !== now).map(strip).sort(soldLast),
      others: all.filter((p) => !coded.some((c) => c.productId === p.id)).sort(soldLast),
    };
  }, on);
}

/** Every product a code could mean. More than one when two lives gave the same code to different things. */
export function findByCode(shopId: string, code: string, on = db()) {
  return withShop(shopId, async (tx) => {
    const lives = await openLives(tx);
    if (!lives.length) return [];
    const hits = await tx
      .select({ liveId: liveSaleItems.liveSaleId, productId: liveSaleItems.productId })
      .from(liveSaleItems)
      .where(and(eq(liveSaleItems.code, code), inArray(liveSaleItems.liveSaleId, lives.map((l) => l.id))));
    const items = await publishedItems(tx, hits.map((h) => h.productId));
    const seen = new Set<string>();
    return lives.flatMap((l) => {
      const item = items.find((i) => i.id === hits.find((h) => h.liveId === l.id)?.productId);
      if (!item || seen.has(item.id)) return [];
      seen.add(item.id);
      return [{ live: { id: l.id, title: l.title, on: l.status === "live" } satisfies LiveRef, item: { ...item, code } }];
    });
  }, on);
}

/** One product, with its code from the newest live that used it and the next item in that live. */
export function productPage(shopId: string, productId: string, on = db()) {
  if (!UUID.test(productId)) return Promise.resolve(null);
  return withShop(shopId, async (tx) => {
    const [item] = await publishedItems(tx, [productId]);
    if (!item) return null;
    const shop = (await profile(tx, shopId))!;
    for (const live of await openLives(tx)) {
      const coded = await tx.select().from(liveSaleItems).where(eq(liveSaleItems.liveSaleId, live.id)).orderBy(asc(liveSaleItems.position));
      const at = coded.findIndex((c) => c.productId === productId);
      if (at < 0) continue;
      const around = await publishedItems(tx, coded.map((c) => c.productId));
      const next = [...coded.slice(at + 1), ...coded.slice(0, at)]
        .map((c) => ({ c, p: around.find((x) => x.id === c.productId) }))
        .find((x) => x.p?.available);
      return { shop, item: { ...item, code: coded[at]!.code }, next: next ? { id: next.p!.id, code: next.c.code, photo: next.p!.photos[0] ?? null } : null };
    }
    return { shop, item, next: null };
  }, on);
}
