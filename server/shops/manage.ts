import { asc, eq, sql } from "drizzle-orm";
import { authDb } from "../auth/auth.ts";
import { withShop } from "../db/client.ts";
import { deliveryZones, pickupLocations, shopSocialLinks, shops } from "../db/schema.ts";

export type MyShop = { id: string; slug: string; name: string; status: "draft" | "active" | "suspended" | "closed"; role: "owner" | "assistant" };

export async function shopOf(userId: string): Promise<MyShop | null> {
  const { rows } = await authDb().execute<MyShop>(sql`select * from my_shop(${userId})`);
  return rows[0] ?? null;
}

export const slugify = (name: string) =>
  name.normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");

/** The short code a database rule raised, such as SLUG_TAKEN. Anything unexpected is thrown on. */
export function ruleBroken(e: unknown): string {
  for (let x = e as { code?: string; message?: string; cause?: unknown } | undefined; x; x = x.cause as typeof x)
    if (x.code === "P0001" && x.message && /^[A-Z_]+$/.test(x.message)) return x.message;
  throw e;
}

export type ShopName = { slug: string; name: string; city: string; area: string };
export async function createShop(userId: string, s: ShopName): Promise<string | null> {
  try {
    await authDb().execute(sql`select create_shop(${userId}, ${s.slug}, ${s.name}, ${s.city}, ${s.area})`);
    return null;
  } catch (e) { return ruleBroken(e); }
}

export async function saveShopName(shopId: string, s: ShopName): Promise<string | null> {
  try {
    await withShop(shopId, async (tx) => {
      await tx.update(shops).set({ name: s.name, city: s.city, area: s.area }).where(eq(shops.id, shopId));
      await tx.execute(sql`select rename_shop(${s.slug})`);
    });
    return null;
  } catch (e) { return ruleBroken(e); }
}

export const shopSettings = (shopId: string) => withShop(shopId, async (tx) => ({
  shop: (await tx.query.shops.findFirst({ where: eq(shops.id, shopId) }))!,
  pickup: (await tx.select().from(pickupLocations).where(eq(pickupLocations.active, true)).limit(1))[0] ?? null,
  zones: await tx.select().from(deliveryZones).where(eq(deliveryZones.active, true)).orderBy(asc(deliveryZones.feeMinor), asc(deliveryZones.name)),
  links: await tx.select().from(shopSocialLinks),
}));

export type Delivery = {
  allowPickup: boolean; allowArrangeLater: boolean; allowPaidDelivery: boolean;
  pickup: { area: string; instructions: string; hours: string | null } | null;
  zones: { name: string; feeMinor: number; estimate: string | null }[];
};
/** Old places are switched off, not changed, because past orders still point at them. */
export const saveDelivery = (shopId: string, d: Delivery) => withShop(shopId, async (tx) => {
  await tx.update(shops).set({ allowPickup: d.allowPickup, allowArrangeLater: d.allowArrangeLater, allowPaidDelivery: d.allowPaidDelivery }).where(eq(shops.id, shopId));
  const [old] = await tx.select().from(pickupLocations).where(eq(pickupLocations.active, true)).limit(1);
  if (d.pickup && !(old && old.area === d.pickup.area && old.instructions === d.pickup.instructions && old.hours === d.pickup.hours)) {
    await tx.update(pickupLocations).set({ active: false }).where(eq(pickupLocations.active, true));
    await tx.insert(pickupLocations).values({ shopId, name: d.pickup.area, ...d.pickup });
  }
  const now = await tx.select().from(deliveryZones).where(eq(deliveryZones.active, true));
  const same = (a: { name: string; feeMinor: number; estimate: string | null }, b: typeof a) => a.name === b.name && a.feeMinor === b.feeMinor && a.estimate === b.estimate;
  for (const z of now) if (!d.zones.some((n) => same(n, z))) await tx.update(deliveryZones).set({ active: false }).where(eq(deliveryZones.id, z.id));
  const fresh = d.zones.filter((n) => !now.some((z) => same(n, z)));
  if (fresh.length) await tx.insert(deliveryZones).values(fresh.map((z) => ({ shopId, ...z })));
});

export type Policies = { returnsPolicy: string; deliveryPolicy: string | null; about: string | null; buyerPaysFee: boolean; links: { network: string; url: string }[] };
export const savePolicies = (shopId: string, { links, ...p }: Policies) => withShop(shopId, async (tx) => {
  await tx.update(shops).set(p).where(eq(shops.id, shopId));
  await tx.delete(shopSocialLinks).where(eq(shopSocialLinks.shopId, shopId));
  if (links.length) await tx.insert(shopSocialLinks).values(links.map((l) => ({ shopId, ...l })));
});

export const pausedWhy = (shopId: string) => withShop(shopId, async (tx) => (await tx.select({ why: shops.suspendedReason }).from(shops).where(eq(shops.id, shopId)))[0]?.why ?? null);
export type Gap = "phone" | "delivery" | "pickup" | "zones" | "policies" | "product";
export const opening = (shopId: string) => withShop(shopId, async (tx) => {
  const gaps = (await tx.execute<{ g: Gap[] }>(sql`select opening_gaps() as g`)).rows[0]!.g;
  const review = (await tx.execute<{ state: string; note: string | null }>(sql`select * from opening_review()`)).rows[0] ?? null;
  return { gaps, review };
});
export async function requestOpening(shopId: string): Promise<string | null> {
  try { await withShop(shopId, (tx) => tx.execute(sql`select request_opening()`)); return null; } catch (e) { return ruleBroken(e); }
}
