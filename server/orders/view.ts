import { eq, sql } from "drizzle-orm";
import { withShop, type Tx } from "../db/client.ts";
import { orders, shops } from "../db/schema.ts";
import type { Method } from "./quote.ts";

export type OrderLine = { title: string; option: string; code: string | null; qty: number; priceMinor: number; photo: string | null; variantId: string };
export type Snapshot = { area?: string; instructions?: string; hours?: string | null; address?: string; estimate?: string | null };

export async function orderLines(tx: Tx, ids: string[]): Promise<(OrderLine & { orderId: string })[]> {
  if (!ids.length) return [];
  const { rows } = await tx.execute<{ order_id: string; title: string; option1: string | null; option2: string | null; live_code: string | null; qty: number; price: string; photo: string | null; variant_id: string }>(sql`
    select i.order_id, i.title, i.option1, i.option2, i.live_code, i.qty, i.unit_price_minor as price, i.variant_id,
      (select object_key from product_images g join variants v on v.product_id = g.product_id where v.id = i.variant_id order by g.position limit 1) as photo
    from order_items i where i.order_id = any(${sql.param(ids)}::uuid[]) order by i.live_code nulls last, i.title, i.id`);
  return rows.map((r) => ({ orderId: r.order_id, title: r.title, option: [r.option1, r.option2].filter(Boolean).join(", "), code: r.live_code, qty: r.qty, priceMinor: Number(r.price), photo: r.photo, variantId: r.variant_id }));
}

/** What the buyer sees. Pickup directions appear only once the money is confirmed. */
export const buyerOrder = (shopId: string, id: string) => withShop(shopId, async (tx) => {
  const o = (await tx.query.orders.findFirst({ where: eq(orders.id, id) }))!;
  const shop = (await tx.query.shops.findFirst({ where: eq(shops.id, shopId), columns: { name: true, status: true, publicPhoneE164: true, whatsappE164: true, returnsPolicy: true, deliveryPolicy: true } }))!;
  const lines = (await orderLines(tx, [id])).map(({ orderId: _, variantId: __, ...l }) => l);
  const [pay] = (await tx.execute<{ reference: string; status: string }>(sql`select reference, status from payments where order_id = ${id} order by created_at desc limit 1`)).rows;
  const refunds = (await tx.execute<{ status: string; amount: string }>(sql`select r.status, r.amount_minor as amount from refunds r join payments p on p.id = r.payment_id where p.order_id = ${id} order by r.created_at`)).rows;
  const paid = o.paymentStatus !== "pending", s = (o.deliverySnapshot ?? {}) as Snapshot;
  return {
    number: o.number, name: o.buyerName, phone: o.buyerPhoneE164, status: o.status, payment: o.paymentStatus, stock: o.stock, method: o.method as Method, fulfilment: o.fulfilment,
    itemsMinor: Number(o.itemsMinor), deliveryMinor: Number(o.deliveryMinor), feeMinor: Number(o.buyerFeeMinor), totalMinor: Number(o.totalMinor),
    heldUntil: o.reservedUntil && new Date(o.reservedUntil).toISOString(), place: paid ? s : { area: s.area },
    lines, shop, reference: pay?.reference ?? null, attemptFailed: pay?.status === "failed",
    refunds: refunds.map((r) => ({ status: r.status, amountMinor: Number(r.amount) })),
  };
});
export type BuyerOrder = Awaited<ReturnType<typeof buyerOrder>>;
