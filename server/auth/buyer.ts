import { sql } from "drizzle-orm";
import { withShop } from "../db/client.ts";
import { linkToken } from "../orders/link.ts";
import { authDb } from "./auth.ts";

/** What a signed-in buyer keeps with us. Every query names the user, who comes from their session. */
export type Address = { id: string; name: string; phone: string; area: string; details: string };
export const addresses = async (userId: string) => (await authDb().execute<Address>(sql`select id, recipient as name, phone_e164 as phone, area, details from buyer_addresses where user_id = ${userId} order by created_at desc limit 5`)).rows;
export const dropAddress = (userId: string, id: string) => authDb().execute(sql`delete from buyer_addresses where user_id = ${userId} and id = ${id}`);
/** Keeps the newest five, and never the same place twice. */
export async function keepAddress(userId: string, shopId: string, zoneId: string, a: { name: string; phone: string; details: string }) {
  const { rows: [zone] } = await withShop(shopId, (tx) => tx.execute<{ name: string }>(sql`select name from delivery_zones where id = ${zoneId}`));
  if (!zone) return;
  await authDb().transaction(async (tx) => {
    await tx.execute(sql`delete from buyer_addresses where user_id = ${userId} and lower(details) = lower(${a.details}) and lower(area) = lower(${zone.name})`);
    await tx.execute(sql`insert into buyer_addresses (user_id, recipient, phone_e164, area, details) values (${userId}, ${a.name}, ${a.phone}, ${zone.name}, ${a.details})`);
    await tx.execute(sql`delete from buyer_addresses where user_id = ${userId} and id not in (select id from buyer_addresses where user_id = ${userId} order by created_at desc limit 5)`);
  });
}
export const setName = (userId: string, name: string) => authDb().execute(sql`update users set name = ${name} where id = ${userId}`);
export const claimOrders = async (userId: string) => (await authDb().execute<{ n: number }>(sql`select claim_orders(${userId}) as n`)).rows[0]!.n;
export async function myOrders(userId: string) {
  const { rows } = await authDb().execute<{ number: string; checkout_key: string; shop: string; slug: string; items: string; total_minor: string; payment: string; status: string; fulfilment: string; stock: string; at: string }>(sql`select o.*, to_json(o.at) #>> '{}' as at from my_orders(${userId}) o`);
  return rows.map(({ checkout_key, total_minor, ...o }) => ({ ...o, link: `/o/${linkToken(checkout_key)}`, totalMinor: Number(total_minor) }));
}
