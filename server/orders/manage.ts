import { and, eq, inArray, sql } from "drizzle-orm";
import { withShop, type Tx } from "../db/client.ts";
import { orders, reconciliationCases } from "../db/schema.ts";
import { ruleBroken } from "../shops/manage.ts";
import { orderLines, troubleOf, type OrderLine, type Snapshot } from "./view.ts";
import type { Method } from "./quote.ts";

export const STEPS = {
  pickup: ["not_started", "ready_for_pickup", "collected"],
  arrange_later: ["awaiting_arrangement", "arranged", "dispatched", "delivered"],
  delivery_paid: ["not_started", "packed", "dispatched", "delivered"],
} as const satisfies Record<Method, readonly string[]>;
export type Tab = "pack" | "going" | "done" | "unpaid" | "all";

export type Row = { id: string; number: string; name: string; phone: string; method: Method; payment: string; status: string; fulfilment: string; conflict: boolean; decideBy: string | null; totalMinor: number; deliveryMinor: number; place: Snapshot; at: string; lines: OrderLine[] };
const NEEDS = sql`(o.payment_status in ('paid','partially_refunded') and o.stock = 'committed' and o.fulfilment in ('not_started','awaiting_arrangement'))`;
const CONFLICT = sql`(o.payment_status = 'paid' and o.stock = 'conflict')`;
const WHERE: Record<Tab, ReturnType<typeof sql>> = {
  pack: sql`(${NEEDS} or ${CONFLICT})`,
  going: sql`(o.stock = 'committed' and o.payment_status in ('paid','partially_refunded') and o.fulfilment in ('ready_for_pickup','arranged','packed','dispatched'))`,
  done: sql`(o.status = 'completed' or o.payment_status = 'refunded')`,
  unpaid: sql`(o.payment_status = 'pending' and o.status = 'pending_payment')`,
  all: sql`o.payment_status <> 'pending'`,
};
export const PAGE = 30;

async function rows(tx: Tx, where: ReturnType<typeof sql>, limit: number, offset = 0): Promise<Row[]> {
  const { rows: rs } = await tx.execute<{ id: string; number: string; buyer_name: string; buyer_phone_e164: string; method: Method; payment_status: string; status: string; fulfilment: string; stock: string; total_minor: string; delivery_minor: string; delivery_snapshot: Snapshot; at: string; decide_by: string | null }>(sql`
    select o.id, o.number, o.buyer_name, o.buyer_phone_e164, o.method, o.payment_status, o.status, o.fulfilment, o.stock, o.total_minor, o.delivery_minor, o.delivery_snapshot,
      to_json(coalesce(o.paid_at, o.created_at)) #>> '{}' as at,
      (select to_json(c.opened_at + interval '24 hours') #>> '{}' from reconciliation_cases c where c.order_id = o.id and c.kind in ('paid_no_stock','paid_after_cancel') and c.resolved_at is null limit 1) as decide_by
    from orders o where ${where} order by (o.stock = 'conflict' and o.payment_status = 'paid') desc, coalesce(o.paid_at, o.created_at) desc, o.id limit ${limit} offset ${offset}`);
  const lines = await orderLines(tx, rs.map((r) => r.id));
  return rs.map((r) => ({ id: r.id, number: r.number, name: r.buyer_name, phone: r.buyer_phone_e164, method: r.method, payment: r.payment_status, status: r.status, fulfilment: r.fulfilment, conflict: r.stock === "conflict" && r.payment_status === "paid", decideBy: r.decide_by, totalMinor: Number(r.total_minor), deliveryMinor: Number(r.delivery_minor), place: r.delivery_snapshot ?? {}, at: r.at, lines: lines.filter((l) => l.orderId === r.id) }));
}

export const orderList = (shopId: string, tab: Tab, find: string, page: number) => withShop(shopId, async (tx) => {
  const like = `%${find.replace(/[\\%_]/g, "\\$&")}%`, digits = find.replace(/\D/g, "").replace(/^0/, "");
  const where = find ? sql`(o.number ilike ${like} or o.buyer_name ilike ${like} ${digits.length >= 4 ? sql`or o.buyer_phone_e164 like ${`%${digits}%`}` : sql``})` : WHERE[tab];
  const list = await rows(tx, where, PAGE + 1, page * PAGE);
  return { orders: list.slice(0, PAGE), more: list.length > PAGE };
});
/** Everything still to pack. Capped, because a phone cannot usefully show more. */
export const toPack = (shopId: string, liveId?: string) => withShop(shopId, (tx) => rows(tx, liveId ? sql`${NEEDS} and o.live_sale_id = ${liveId}` : NEEDS, 200));
export const waitingCount = (shopId: string) => withShop(shopId, async (tx) => (await tx.execute<{ n: number }>(sql`select count(*)::int as n from orders o where ${WHERE.pack}`)).rows[0]!.n);

export const sellerOrder = (shopId: string, id: string) => withShop(shopId, async (tx) => {
  const [r] = await rows(tx, sql`o.id = ${id}`, 1);
  if (!r) return null;
  const o = (await tx.query.orders.findFirst({ where: eq(orders.id, id) }))!;
  const events = (await tx.execute<{ event: string; detail: { to?: string; result?: string }; at: string }>(sql`select event, detail, to_json(created_at) #>> '{}' as at from order_events where order_id = ${id} order by id`)).rows;
  const refunds = (await tx.execute<{ status: string; amount: string; reason: string }>(sql`select r.status, r.amount_minor as amount, r.reason from refunds r join payments p on p.id = r.payment_id where p.order_id = ${id} order by r.created_at`)).rows;
  const cases = await tx.select({ kind: reconciliationCases.kind }).from(reconciliationCases).where(and(eq(reconciliationCases.orderId, id), sql`${reconciliationCases.resolvedAt} is null`));
  const [next] = r.fulfilment === "not_started" || r.fulfilment === "awaiting_arrangement" ? [] : await rows(tx, NEEDS, 1);
  return { ...r, itemsMinor: Number(o.itemsMinor), feeMinor: Number(o.buyerFeeMinor), events, refunds: refunds.map((x) => ({ status: x.status, amountMinor: Number(x.amount), reason: x.reason })), trouble: await troubleOf(tx, id), duplicate: cases.some((c) => c.kind === "duplicate_charge"), next: next ?? null };
});

const rule = async (work: Promise<unknown>) => { try { await work; return null; } catch (e) { return ruleBroken(e); } };
export const moveOrder = (shopId: string, id: string, to: string, actor: string) => rule(withShop(shopId, (tx) => tx.execute(sql`select move_order(${id}, ${to}, ${actor})`)));
/** Marks several orders packed. One that changed meanwhile is left alone, and the rest still go through. */
export async function markPacked(shopId: string, ids: string[], actor: string) {
  const ready = await withShop(shopId, (tx) => tx.select({ id: orders.id, method: orders.method }).from(orders).where(and(inArray(orders.id, ids), eq(orders.fulfilment, "not_started"))));
  let n = 0;
  for (const o of ready) if (!(await moveOrder(shopId, o.id, STEPS[o.method][1], actor))) n++;
  return n;
}
export const acceptLate = (shopId: string, id: string, actor: string) => rule(withShop(shopId, (tx) => tx.execute(sql`select accept_late_payment(${id}, ${actor})`)));

/** Asks finance to send money back. Nothing moves until a person at DwaLive approves it. The key makes a double tap harmless. */
export const askRefund = (shopId: string, id: string, amountMinor: number | null, reason: string, key: string, actor: string): Promise<"TOO_MUCH" | "NOT_READY" | null> => withShop(shopId, async (tx) => {
  if ((await tx.execute(sql`select 1 from refunds where request_key = ${key}`)).rows.length) return null;
  const [p] = (await tx.execute<{ id: string; amount: string; used: string }>(sql`
    select p.id, p.amount_minor as amount, (select coalesce(sum(r.amount_minor), 0) from refunds r where r.payment_id = p.id and r.status not in ('rejected','failed')) as used
    from payments p where p.order_id = ${id} and p.applied and p.status = 'success'`)).rows;
  if (!p) return "NOT_READY";
  const left = Number(p.amount) - Number(p.used), amount = amountMinor ?? left;
  if (amount <= 0 || amount > left) return "TOO_MUCH";
  await tx.execute(sql`insert into refunds (shop_id, payment_id, amount_minor, reason, request_key, requested_by) values (${shopId}, ${p.id}, ${amount}, ${reason}, ${key}, ${actor})`);
  await tx.execute(sql`insert into order_events (shop_id, order_id, event, detail, actor_user_id) values (${shopId}, ${id}, 'refund_asked', ${JSON.stringify({ amount })}, ${actor})`);
  return null;
});

export const money = (shopId: string) => withShop(shopId, async (tx) => {
  const [t] = (await tx.execute<Record<"goods" | "delivery" | "buyer_fee" | "provider_fee" | "refund" | "other" | "today" | "today_n", string>>(sql`
    select ${sql.join(["goods", "delivery", "buyer_fee", "provider_fee", "refund"].map((k) => sql`coalesce(sum(amount_minor) filter (where kind = ${k} and created_at >= date_trunc('month', now())), 0) as ${sql.identifier(k)}`), sql`, `)},
      coalesce(sum(amount_minor) filter (where kind in ('platform_fee','adjustment') and created_at >= date_trunc('month', now())), 0) as other,
      coalesce(sum(amount_minor) filter (where kind = 'goods' and created_at >= date_trunc('day', now())), 0) as today,
      count(distinct order_id) filter (where kind = 'goods' and created_at >= date_trunc('day', now())) as today_n
    from financial_entries`)).rows;
  const n = (k: keyof NonNullable<typeof t>) => Number(t![k]);
  const settled = (await tx.execute<{ net: string; status: string; on: string | null }>(sql`select net_minor as net, status, settled_on::text as on from settlements order by settled_on desc nulls last limit 20`)).rows;
  const [acct] = (await tx.execute<{ last4: string | null; status: string }>(sql`select display_last4 as last4, status from payment_accounts order by changed_at desc limit 1`)).rows;
  return { goods: n("goods"), delivery: n("delivery"), buyerFee: n("buyer_fee"), fees: n("provider_fee"), refunds: n("refund"), other: n("other"), todayMinor: n("today"), todayOrders: n("today_n"), settled: settled.map((s) => ({ netMinor: Number(s.net), status: s.status, on: s.on })), account: acct ?? null };
});

/** A cell a spreadsheet will never run as a formula, whatever a buyer typed as their name. */
export const cell = (v: string | number) => { const s = String(v); const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return `"${safe.replace(/"/g, '""')}"`; };
export const csv = (table: (string | number)[][]) => "\ufeff" + table.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
export const exportOrders = (shopId: string, days: number) => withShop(shopId, (tx) => rows(tx, sql`o.payment_status <> 'pending' and o.paid_at > now() - make_interval(days => ${days})`, 5000));
