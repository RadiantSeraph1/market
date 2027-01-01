import { sql, type SQL } from "drizzle-orm";
import { rows } from "./session.ts";

/** What the console reads. The database returns only the rows this person's roles may see. */
export const PAGE = 50;
const iso = (c: string) => sql.raw(`to_json(${c}) #>> '{}'`);
const page = async <T extends Record<string, unknown>>(token: string, q: SQL, p: number) => { const r = await rows<T>(token, sql`${q} limit ${PAGE + 1} offset ${p * PAGE}`); return { list: r.slice(0, PAGE), more: r.length > PAGE }; };
const like = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;

export type Todo = { openings: number; reports: number; refunds: number; cases: number; disputes: number; accounts: number; stuck_messages: number; stuck_payments: number };
export const todo = async (t: string) => (await rows<Todo>(t, sql`select * from staff_todo()`))[0]!;
type Total = { shop_id: string; shop: string; orders: string; goods: string; delivery: string; buyer_fees: string; provider_fees: string; platform_fees: string; refunds: string };
export const totals = async (t: string, month: string) => (await rows<Total>(t, sql`select * from staff_totals(${month + "-01"}::timestamptz, ${month + "-01"}::timestamptz + interval '1 month')`)).map((r) => ({ id: r.shop_id, shop: r.shop, orders: Number(r.orders), goods: Number(r.goods), delivery: Number(r.delivery), buyerFees: Number(r.buyer_fees), providerFees: Number(r.provider_fees), platformFees: Number(r.platform_fees), refunds: Number(r.refunds) }));

export type ShopRow = { id: string; slug: string; name: string; status: string; city: string; area: string; waiting: boolean; at: string };
export const shops = (t: string, show: string, find: string, p: number) => page<ShopRow>(t, sql`
  select s.id, s.slug, s.name, s.status, s.city, s.area, exists (select from shop_verifications v where v.shop_id = s.id and v.check_type = 'manual_review' and v.state = 'submitted') as waiting, ${iso("s.created_at")} as at
  from shops s where ${find ? sql`(s.name ilike ${like(find)} or s.slug ilike ${like(find)})` : show === "waiting" ? sql`exists (select from shop_verifications v where v.shop_id = s.id and v.check_type = 'manual_review' and v.state = 'submitted')` : show === "all" ? sql`true` : sql`s.status = ${show}::shop_status`}
  order by s.created_at desc, s.id`, p);
export async function shop(t: string, id: string) {
  const [s] = await rows<{ id: string; slug: string; name: string; status: string; city: string; area: string; phone: string | null; about: string | null; returns: string | null; delivery: string | null; pickup: boolean; later: boolean; paid: boolean; why: string | null; waiting: boolean; note: string | null }>(t, sql`
    select s.id, s.slug, s.name, s.status, s.city, s.area, s.public_phone_e164 as phone, s.about, s.returns_policy as returns, s.delivery_policy as delivery, s.allow_pickup as pickup, s.allow_arrange_later as later, s.allow_paid_delivery as paid, s.suspended_reason as why,
      coalesce((select v.state = 'submitted' from shop_verifications v where v.shop_id = s.id and v.check_type = 'manual_review' order by v.created_at desc limit 1), false) as waiting,
      (select v.note from shop_verifications v where v.shop_id = s.id and v.check_type = 'manual_review' order by v.created_at desc limit 1) as note
    from shops s where s.id = ${id}`);
  if (!s) return null;
  const [links, places, zones, products, accounts, requests] = await Promise.all([
    rows<{ network: string; url: string }>(t, sql`select network, url from shop_social_links where shop_id = ${id} order by network`),
    rows<{ area: string; instructions: string }>(t, sql`select area, instructions from pickup_locations where shop_id = ${id} and active`),
    rows<{ name: string; fee: string }>(t, sql`select name, fee_minor as fee from delivery_zones where shop_id = ${id} and active order by fee_minor`),
    rows<{ id: string; title: string; description: string | null; status: string; price: string; photo: string | null }>(t, sql`select p.id, p.title, p.description, p.status, p.price_minor as price, (select object_key from product_images i where i.product_id = p.id order by position limit 1) as photo from products p where p.shop_id = ${id} order by p.created_at desc limit 60`),
    rows<{ status: string; last4: string | null; environment: string }>(t, sql`select status, display_last4 as last4, environment from payment_accounts where shop_id = ${id}`),
    rows<{ id: string; last4: string; by: string; mine: boolean; reason: string }>(t, sql`select r.id, r.last4, u.name as by, r.requested_by = staff_me() as mine, r.reason from payment_account_requests r join users u on u.id = r.requested_by where r.shop_id = ${id} and r.state = 'open'`),
  ]);
  return { ...s, links, places, zones: zones.map((z) => ({ name: z.name, feeMinor: Number(z.fee) })), products: products.map((p) => ({ ...p, priceMinor: Number(p.price) })), account: accounts[0] ?? null, request: requests[0] ?? null };
}

export type ReportRow = { id: string; reason: string; detail: string | null; at: string; shop_id: string; shop: string; slug: string; product_id: string | null; title: string | null; photo: string | null; status: string | null };
export const reports = (t: string, p: number) => page<ReportRow>(t, sql`
  select r.id, r.reason, r.detail, ${iso("r.created_at")} as at, s.id as shop_id, s.name as shop, s.slug, p.id as product_id, p.title, p.status, (select object_key from product_images i where i.product_id = p.id order by position limit 1) as photo
  from reports r join shops s on s.id = r.shop_id left join products p on p.id = r.product_id where r.state = 'open' order by r.created_at, r.id`, p);

export type OrderRow = { id: string; number: string; shop: string; total: string; payment: string; status: string; fulfilment: string; stock: string; at: string };
const ORDER = sql`select o.id, o.number, s.name as shop, o.total_minor as total, o.payment_status as payment, o.status, o.fulfilment, o.stock, ${iso("o.created_at")} as at from orders o join shops s on s.id = o.shop_id`;
export const orders = (t: string, find: string, p: number) => page<OrderRow>(t, find ? sql`${ORDER} where o.id in (select id from staff_find_orders(${find})) order by o.created_at desc` : sql`${ORDER} order by o.created_at desc, o.id`, p);
export async function order(t: string, id: string) {
  const [o] = await rows<OrderRow & { shop_id: string; method: string; items: string; delivery: string; fee: string }>(t, sql`select o.*, x.shop_id, x.method, x.items_minor as items, x.delivery_minor as delivery, x.buyer_fee_minor as fee from (${ORDER}) o join orders x on x.id = o.id where o.id = ${id}`);
  if (!o) return null;
  const [lines, events, pays, back, cases, trouble] = await Promise.all([
    rows<{ title: string; option1: string | null; option2: string | null; live_code: string | null; qty: number; price: string }>(t, sql`select title, option1, option2, live_code, qty, unit_price_minor as price from order_items where order_id = ${id} order by id`),
    rows<{ event: string; detail: Record<string, string>; at: string }>(t, sql`select event, detail, ${iso("created_at")} as at from order_events where order_id = ${id} order by order_events.id`),
    rows<{ reference: string; status: string; amount: string; applied: boolean; txn: string | null; channel: string | null; at: string }>(t, sql`select reference, status, amount_minor as amount, applied, provider_txn_id as txn, channel, ${iso("created_at")} as at from payments where order_id = ${id} order by payments.created_at`),
    rows<{ id: string; status: string; amount: string; reason: string }>(t, sql`select r.id, r.status, r.amount_minor as amount, r.reason from refunds r join payments p on p.id = r.payment_id where p.order_id = ${id} order by r.created_at`),
    rows<{ kind: string }>(t, sql`select kind from reconciliation_cases where order_id = ${id} and resolved_at is null`),
    rows<{ id: string }>(t, sql`select id from disputes where order_id = ${id} order by opened_at desc limit 1`),
  ]);
  return { ...o, lines, events, pays, refunds: back, cases: cases.map((c) => c.kind), trouble: trouble[0]?.id ?? null };
}

export type RefundRow = { id: string; status: string; amount: string; reason: string; error: string | null; sent: boolean; by: string | null; mine: boolean; order_id: string; number: string; shop: string; at: string };
export const refunds = (t: string) => rows<RefundRow>(t, sql`
  select r.id, r.status, r.amount_minor as amount, r.reason, r.error, r.provider_refund_id is not null as sent, u.name as by, coalesce(r.requested_by = staff_me(), false) as mine, o.id as order_id, o.number, s.name as shop, ${iso("r.created_at")} as at
  from refunds r join payments p on p.id = r.payment_id join orders o on o.id = p.order_id join shops s on s.id = r.shop_id left join users u on u.id = r.requested_by
  where r.status in ('requested','approved','pending','needs_attention') order by r.status = 'needs_attention' desc, r.status = 'requested' desc, r.created_at limit 200`);
export type CaseRow = { id: string; kind: string; order_id: string | null; number: string | null; shop: string | null; at: string };
export const cases = (t: string) => rows<CaseRow>(t, sql`select c.id, c.kind, c.order_id, o.number, s.name as shop, ${iso("c.opened_at")} as at from reconciliation_cases c left join orders o on o.id = c.order_id left join shops s on s.id = c.shop_id where c.resolved_at is null order by c.opened_at limit 200`);
export const accountRequests = (t: string) => rows<{ shop_id: string; shop: string; last4: string }>(t, sql`select r.shop_id, s.name as shop, r.last4 from payment_account_requests r join shops s on s.id = r.shop_id where r.state = 'open' order by r.created_at`);

export type TroubleRow = { id: string; reason: string; status: string; number: string; shop: string; late: boolean; at: string };
export const troubles = (t: string, closed: boolean, p: number) => page<TroubleRow>(t, sql`select d.id, d.reason, d.status, o.number, s.name as shop, d.closed_at is null and d.status = 'waiting_seller' and d.respond_by < now() as late, ${iso("d.opened_at")} as at
  from disputes d join orders o on o.id = d.order_id join shops s on s.id = d.shop_id where d.closed_at is ${closed ? sql`not null` : sql`null`} order by d.opened_at ${closed ? sql`desc` : sql``}`, p);
export async function trouble(t: string, id: string) {
  const [d] = await rows<{ id: string; reason: string; status: string; outcome: string | null; order_id: string; number: string; shop: string; open: boolean }>(t, sql`select d.id, d.reason, d.status, d.outcome, d.order_id, o.number, s.name as shop, d.closed_at is null as open from disputes d join orders o on o.id = d.order_id join shops s on s.id = d.shop_id where d.id = ${id}`);
  return d ? { ...d, messages: await rows<{ who: "buyer" | "seller" | "staff"; body: string; internal: boolean; at: string }>(t, sql`select author_kind as who, body, internal, ${iso("created_at")} as at from dispute_messages where dispute_id = ${id} order by dispute_messages.id`) } : null;
}

export const people = async (t: string) => ({
  team: await rows<{ id: string; name: string; email: string; roles: string[] }>(t, sql`select u.id, u.name, u.email, array_agg(p.role::text order by p.role) as roles from platform_staff p join users u on u.id = p.user_id where p.revoked_at is null group by u.id order by bool_or(p.role = 'owner') desc, u.email`),
  invites: await rows<{ id: string; email: string; roles: string[]; late: boolean }>(t, sql`select id, email, roles::text[] as roles, expires_at < now() as late from staff_invites where accepted_at is null and revoked_at is null order by created_at desc`),
});
export type LogRow = { id: string; who: string | null; role: string; action: string; type: string; target: string; reason: string | null; after: unknown; shop: string | null; at: string };
const LOG = sql`select l.id, u.email as who, l.actor_role as role, l.action, l.target_type as type, l.target_id as target, l.reason, l.after, s.name as shop, ${iso("l.created_at")} as at from audit_log l left join users u on u.id = l.actor_user_id left join shops s on s.id = l.shop_id`;
export const log = (t: string, find: string, p: number) => page<LogRow>(t, sql`${LOG} ${find ? sql`where l.action ilike ${like(find)} or u.email ilike ${like(find)} or s.name ilike ${like(find)} or l.target_id = ${find}` : sql``} order by l.id desc`, p);
export const wholeLog = (t: string) => rows<LogRow>(t, sql`${LOG} order by l.id desc limit 20000`);
export const switches = async (t: string) => (await rows<{ checkout: boolean; new_shops: boolean }>(t, sql`select switch_on('checkout') as checkout, switch_on('new_shops') as new_shops`))[0]!;
