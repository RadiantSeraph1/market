import { sql } from "drizzle-orm";
import { platformDb } from "../db/platform.ts";
import { provider, type Check } from "./provider.ts";

/** Asks the provider about one payment and records the answer. Safe to run any number of times. */
export async function settle(reference: string): Promise<Check["state"]> {
  const is = await provider().check(reference);
  if (is.state === "failed") {
    await platformDb().execute(sql`update payments set status = 'failed', verified_at = now() where reference = ${reference} and status in ('created','pending')`);
    return is.state;
  }
  if (is.state !== "success") return is.state;
  await platformDb().transaction(async (tx) => {
    const [r] = (await tx.execute<{ result: string }>(sql`
      select apply_payment(${reference}, ${is.txn}, ${is.account}, ${is.environment}, ${is.amountMinor}, ${is.currency}, ${is.feeMinor}) as result`)).rows;
    const result = r!.result;
    if (result === "already_processed" || result === "unknown_reference") return;
    await tx.execute(sql`update payments set channel = ${is.channel} where reference = ${reference}`);
    await tx.execute(sql`insert into order_events (shop_id, order_id, event, detail) select shop_id, order_id, 'payment', jsonb_build_object('result', ${result}::text) from payments where reference = ${reference}`);
    if (result === "confirmed" || result.startsWith("paid_")) {
      const template = result === "confirmed" ? "paid" : "paid_late";
      await tx.execute(sql`insert into messages_outbox (shop_id, order_id, channel, recipient, template, params, dedupe_key)
        select o.shop_id, o.id, 'sms', o.buyer_phone_e164, ${template}, '{}', ${template} || ':' || o.id from payments p join orders o on o.id = p.order_id where p.reference = ${reference} on conflict do nothing`);
      if (template === "paid_late") // the seller has 24 hours to decide
        await tx.execute(sql`insert into messages_outbox (shop_id, order_id, channel, recipient, template, params, dedupe_key)
          select o.shop_id, o.id, 'sms', s.public_phone_e164, 'decide', '{}', 'decide:' || o.id from payments p join orders o on o.id = p.order_id join shops s on s.id = o.shop_id
          where p.reference = ${reference} and s.public_phone_e164 is not null on conflict do nothing`);
    }
  });
  return "success";
}
