import { sql } from "drizzle-orm";
import { platformDb } from "../db/platform.ts";
import { send } from "../messages/send.ts";
import { words } from "../messages/words.ts";
import { settle } from "../payments/settle.ts";

/**
 * The tables are the queue: each job claims rows by moving their next-try time forward, so several workers can run
 * together, and a worker that dies half way loses nothing. The row simply comes round again.
 */
const db = () => platformDb();
const words1 = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);
async function each<T>(rows: T[], work: (r: T) => Promise<unknown>, atOnce = 8) {
  const left = rows.slice();
  await Promise.all(Array.from({ length: Math.min(atOnce, left.length) }, async () => { for (let r; (r = left.shift()); ) await work(r); }));
  return rows.length;
}

/** Messages from the payment company, and pages asking "is it paid yet?". */
export async function paymentEvents() {
  const { rows } = await db().execute<{ id: string; reference: string | null; type: string; attempts: number }>(sql`
    update payment_events set attempts = attempts + 1, try_at = now() + make_interval(secs => least(3600, 15 * power(2, attempts)))
    where id in (select id from payment_events where processed_at is null and try_at <= now() order by id limit 50 for update skip locked)
    returning id, reference, event_type as type, attempts`);
  return each(rows, async (r) => {
    try {
      // Whatever the message claims, only the provider's own answer counts.
      if (r.reference && (r.type === "look" || r.type.startsWith("charge."))) await settle(r.reference);
      await db().execute(sql`update payment_events set processed_at = now(), error = null where id = ${r.id}`);
    } catch (e) {
      console.error(`payment event ${r.id} failed (try ${r.attempts}):`, words1(e));
      await db().execute(sql`update payment_events set error = ${words1(e)}, processed_at = case when event_type = 'look' and attempts >= 3 then now() end where id = ${r.id}`);
    }
  });
}

type Due = { id: string; extended: boolean; late: number };
/** Orders whose time is up. Paystack is asked before anything goes back on sale. */
export async function expireOrders() {
  const { rows } = await db().execute<Due>(sql`
    update orders set next_check_at = now() + interval '1 minute'
    where id in (select id from orders where stock = 'reserved' and payment_status = 'pending' and reserved_until <= now() and (next_check_at is null or next_check_at <= now()) order by reserved_until limit 50 for update skip locked)
    returning id, extended, extract(epoch from now() - reserved_until)::int as late`);
  return each(rows, async (o) => {
    try {
      const states = await askAll(o.id);
      if (states.includes("success")) return;
      if (states.includes("pending") && !o.extended)
        await db().execute(sql`update orders set extended = true, reserved_until = now() + interval '5 minutes', next_check_at = null where id = ${o.id} and stock = 'reserved' and payment_status = 'pending'`);
      else await db().transaction(async (tx) => {
        const [r] = (await tx.execute<{ ok: boolean }>(sql`select release_order(${o.id}, 'expired') as ok`)).rows;
        if (!r!.ok) return;
        // The buyer's payment page may still be open, so keep looking for a late payment for three days.
        await tx.execute(sql`update orders set next_check_at = now() + interval '1 hour', checks = 0 where id = ${o.id}`);
        await tx.execute(sql`insert into order_events (shop_id, order_id, event) select shop_id, id, 'expired' from orders where id = ${o.id}`);
      });
    } catch (e) {
      // No answer from the provider: keep holding the item and ask again in a minute.
      (o.late > 600 ? console.error : console.warn)(`order ${o.id} is ${o.late}s past its time and cannot be checked:`, words1(e));
    }
  });
}
async function askAll(orderId: string) {
  const { rows } = await db().execute<{ reference: string }>(sql`select reference from payments where order_id = ${orderId} order by created_at`);
  const states = [];
  for (const { reference } of rows) states.push(await settle(reference));
  return states;
}

const LATER = ["5 hours", "18 hours", "48 hours"]; // 1, 6, 24 and 72 hours after the order ended
export async function lookForLatePayments() {
  const { rows } = await db().execute<{ id: string; checks: number }>(sql`
    update orders set next_check_at = now() + interval '10 minutes'
    where id in (select id from orders where payment_status = 'pending' and stock = 'released' and next_check_at <= now() order by next_check_at limit 50 for update skip locked)
    returning id, checks`);
  return each(rows, async (o) => {
    try {
      await askAll(o.id);
      const next = LATER[o.checks];
      await db().execute(next ? sql`update orders set checks = checks + 1, next_check_at = now() + ${next}::interval where id = ${o.id}` : sql`update orders set next_check_at = null where id = ${o.id}`);
    } catch (e) { console.warn(`order ${o.id}: late payment check failed:`, words1(e)); }
  });
}

const TRIES = 6;
export async function sendMessages() {
  const { rows } = await db().execute<{ id: string; channel: "sms" | "email"; recipient: string; template: string; params: Record<string, string>; attempts: number; number: string; key: string; shop: string; total: string; buyer: string; method: string }>(sql`
    with mine as (
      update messages_outbox set attempts = attempts + 1, try_at = now() + make_interval(secs => 30 * power(2, attempts))
      where id in (select id from messages_outbox where status = 'queued' and try_at <= now() order by id limit 50 for update skip locked) returning *)
    select m.id, m.channel, m.recipient, m.template, m.params, m.attempts, o.number, o.checkout_key as key, s.name as shop, o.total_minor as total, o.buyer_name as buyer, o.method::text
    from mine m join orders o on o.id = m.order_id join shops s on s.id = o.shop_id`);
  return each(rows, async (m) => {
    try {
      await send({ channel: m.channel, to: m.recipient, text: words(m.template, { ...m, total: Number(m.total) }, m.params) });
      await db().execute(sql`update messages_outbox set status = 'sent', sent_at = now(), error = null where id = ${m.id}`);
    } catch (e) {
      console.error(`message ${m.id} failed (try ${m.attempts}):`, words1(e));
      await db().execute(sql`update messages_outbox set error = ${words1(e)}, status = ${m.attempts >= TRIES ? "failed" : "queued"} where id = ${m.id}`);
    }
  });
}

/** Orders cancelled by the buyer are also watched, in case their payment still arrives. */
export async function tidy() {
  await db().execute(sql`update orders set next_check_at = now() + interval '1 hour' where status = 'cancelled' and stock = 'released' and payment_status = 'pending' and next_check_at is null and checks = 0 and created_at > now() - interval '4 days'`);
  await db().execute(sql`delete from payment_events where event_type = 'look' and processed_at < now() - interval '1 day'`);
  return 0;
}
