import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, expect, inject, test } from "vitest";
import { addresses, claimOrders, dropAddress, keepAddress, myOrders } from "../server/auth/buyer.ts";

const owner = new pg.Pool({ connectionString: inject("owner") });
afterAll(() => owner.end());
const one = async (s: string, v: unknown[] = []) => Object.values((await owner.query(s, v)).rows[0])[0] as string;
const phoneOf = () => `+23355${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`;
const person = (phone: string | null, proved: boolean) => one("insert into users (name, email, phone_e164, phone_verified) values ('B',$1,$2,$3) returning id", [`${randomUUID()}@example.com`, phone, proved]);
async function shop() {
  const id = await one("insert into shops (slug, name, status, city, area) values ($1,'S','active','Accra','Osu') returning id", [`by-${randomUUID().slice(0, 8)}`]);
  return { id, zone: await one("insert into delivery_zones (shop_id, name, fee_minor) values ($1,'Tema',2000) returning id", [id]) };
}
const order = (s: { id: string }, phone: string, days = 0, user: string | null = null) => one(`insert into orders (shop_id, number, checkout_key, access_token_hash, buyer_name, buyer_phone_e164, buyer_user_id, method, items_minor, total_minor, created_at, contact_share_consent)
  values ($1,$2,$3,$4,'Ama',$5,$6,'arrange_later',5000,5000, now() - make_interval(days => $7), true) returning id`, [s.id, randomBytes(3).toString("hex").toUpperCase(), randomUUID(), randomBytes(32), phone, user, days]);

test("past guest orders join an account only when it has proved the phone, and never someone else's", async () => {
  const s = await shop(), phone = phoneOf(), me = await person(null, false), other = await person(phoneOf(), true);
  await order(s, phone); await order(s, phone, 91); await order(s, phone, 0, other);
  expect(await claimOrders(me)).toBe(0);
  await owner.query("update users set phone_e164 = $2 where id = $1", [me, phone]);
  expect(await claimOrders(me)).toBe(0); // typed, but not proved
  await owner.query("update users set phone_verified = true where id = $1", [me]);
  expect(await claimOrders(other)).toBe(0);
  expect(await claimOrders(me)).toBe(1); // not the one from 91 days ago, and not the other person's
  expect(await claimOrders(me)).toBe(0);
  expect((await myOrders(me)).map((o) => o.link)).toEqual([expect.stringMatching(/^\/o\/[\w-]{32}$/)]);
  expect(await myOrders(other)).toHaveLength(1);
});

test("saved addresses: newest five, no repeats, and only your own", async () => {
  const s = await shop(), me = await person(null, false), other = await person(null, false), a = { name: "Ama", phone: "+233240000001" };
  for (const n of [1, 2, 3, 4, 5, 6]) await keepAddress(me, s.id, s.zone, { ...a, details: `House ${n}` });
  await keepAddress(me, s.id, s.zone, { ...a, details: "house 6" });
  await keepAddress(me, s.id, randomUUID(), { ...a, details: "nowhere" });
  const mine = await addresses(me);
  expect(mine.map((x) => x.details)).toEqual(["house 6", "House 5", "House 4", "House 3", "House 2"]);
  await dropAddress(other, mine[0]!.id);
  expect(await addresses(me)).toHaveLength(5);
  await dropAddress(me, mine[0]!.id);
  expect(await addresses(me)).toHaveLength(4);
});
