import { createHash, randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, expect, inject, test, vi } from "vitest";
import { withShop } from "../server/db/client.ts";
import { askRefund, moveOrder } from "../server/orders/manage.ts";
import { openTrouble, sayTrouble } from "../server/orders/view.ts";
import { local, saveLocal } from "../server/payments/local.ts";
import { settle } from "../server/payments/settle.ts";
import { codeAt, recoveryHash, seal, stepOf, unseal } from "../server/staff/code.ts";
import { makeOwner } from "../server/staff/owner.ts";
import { act, enrol, passCode, rows, currentStaff, type Role } from "../server/staff/session.ts";
import { followRefunds, sendMessages, sendRefunds } from "../server/worker/jobs.ts";

const owner = new pg.Pool({ connectionString: inject("owner") });
const q = async (text: string, v: unknown[] = []) => (await owner.query(text, v)).rows;
const one = async (text: string, v: unknown[] = []) => Object.values((await q(text, v))[0] ?? {})[0] as never;
const session = async (user: string, passed = true) => {
  const token = randomBytes(32).toString("base64url");
  await q("insert into staff_sessions (token_hash, user_id, passed_at, fresh_until) values ($1,$2,$3,$4)", [createHash("sha256").update(token).digest(), user, passed ? new Date() : null, passed ? new Date(Date.now() + 300_000) : null]);
  return token;
};
const person = async (role?: Role) => {
  const id = await one("insert into users (name, email, email_verified) values ('P', $1, true) returning id", [`${randomUUID()}@example.com`]) as string;
  if (role) await q("insert into platform_staff (user_id, role) values ($1,$2)", [id, role]);
  return { id, token: role ? await session(id) : "" };
};
type P = Awaited<ReturnType<typeof person>>;
const as = {} as Record<Role, P>;
async function shop(status = "active") {
  const s = randomUUID().slice(0, 8), seller = await person();
  const id = await one("insert into shops (slug, name, status, city, area, public_phone_e164) values ($1,$1,$2,'Accra','Osu','+233201112222') returning id", [`st-${s}`, status]) as string;
  await q("insert into shop_members (shop_id, user_id, role) values ($1,$2,'owner')", [id, seller.id]);
  const product = await one("insert into products (shop_id, title, price_minor, status) values ($1,'Dress',10000,'published') returning id", [id]) as string;
  const variant = await one("insert into variants (shop_id, product_id) values ($1,$2) returning id", [id, product]) as string;
  await q("select adjust_stock($1,20,'initial',null,null)", [variant]);
  await q("insert into pickup_locations (shop_id, name, area, instructions) values ($1,'Osu','Osu','Blue gate')", [id]);
  return { id, seller, product, variant };
}
type S = Awaited<ReturnType<typeof shop>>;
async function pay(s: S, order: string) {
  const reference = `dwl-${randomUUID()}`;
  await q("insert into payments (shop_id, order_id, provider, environment, reference, provider_account_ref, amount_minor) values ($1,$2,'local','test',$3,'local',10000)", [s.id, order, reference]);
  await saveLocal({ reference, amountMinor: 10000, email: "x@example.com", account: "local", returnUrl: "http://localhost", orderNumber: "X", state: "success" });
  await settle(reference);
}
async function paidOrder(s: S) {
  const id = await one(`insert into orders (shop_id, number, checkout_key, access_token_hash, buyer_name, buyer_phone_e164, method, pickup_location_id, items_minor, total_minor) values ($1,$2,$3,$4,'Ama','+233241234567','pickup',(select id from pickup_locations where shop_id = $1),10000,10000) returning id`, [s.id, randomBytes(3).toString("hex").toUpperCase(), randomUUID(), randomBytes(32)]) as string;
  await q("insert into order_items (shop_id, order_id, variant_id, title, unit_price_minor, qty) values ($1,$2,$3,'Dress',10000,1)", [s.id, id, s.variant]);
  await q("select reserve_order($1, interval '15 minutes')", [id]);
  await pay(s, id);
  return id;
}
const refundOf = async (order: string) => (await q("select r.* from refunds r join payments p on p.id = r.payment_id where p.order_id = $1 order by r.created_at", [order]))[0]!;
const now = () => q("update refunds set try_at = now() - interval '1 second' where status in ('pending','needs_attention')");
const decide = (who: P, refund: string, yes = true) => act(who.token, sql`select staff_decide_refund(${refund}, ${yes}, 'checked')`);

beforeAll(async () => {
  await makeOwner(inject("owner"), "boss@example.com", "Boss");
  const id = await one("select id from users where email = 'boss@example.com'") as string;
  as.owner = { id, token: await session(id) };
  for (const r of ["operations", "moderation", "support", "finance", "reporting"] as const) as[r] = await person(r);
});
afterAll(() => owner.end());

test("authenticator codes match the published examples, and secrets are stored encrypted", () => {
  const key = Buffer.from("12345678901234567890");
  expect([59, 1111111109, 1234567890, 2000000000].map((t) => codeAt(key, Math.floor(t / 30)))).toEqual(["287082", "081804", "005924", "279037"]);
  expect(stepOf(key, "287082", 59_000)).toBe(1);
  expect(stepOf(key, "287082", 200_000)).toBe(null);
  const s = seal(key);
  expect(s).not.toContain(key.toString("base64").slice(0, 10));
  expect(unseal(s)).toEqual(key);
  expect(() => unseal(s.slice(0, -4) + "AAA=")).toThrow();
});

test("the second step: nothing opens without it, a code works once, and so does a recovery code", async () => {
  const p = await person("finance"), token = await session(p.id, false);
  const get = async () => (await currentStaff(new Headers({ cookie: `staff=${token}` })))!;
  expect(await rows(token, sql`select id from shops`)).toEqual([]);
  expect(await act(token, sql`select staff_resolve_case(${randomUUID()}, 'because')`)).toBe("NOT_ALLOWED");
  const app = (await enrol(await get()))!, bits = [...app.typed.replace(/ /g, "")].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const secret = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2))), code = codeAt(secret, Math.floor(Date.now() / 30_000));
  expect(await passCode(await get(), "000000" === code ? "111111" : "000000")).toEqual({ problem: "wrong" });
  const r = await passCode(await get(), code);
  if ("problem" in r) throw new Error(r.problem);
  expect(r.recovery).toHaveLength(10);
  expect(await get()).toMatchObject({ passed: true, fresh: true, confirmed: true });
  expect(await enrol(await get())).toBe(null);
  expect(await passCode(await get(), code)).toEqual({ problem: "wrong" }); // seen over a shoulder: useless
  expect(await passCode(await get(), r.recovery![0]!.toUpperCase())).toEqual({ recovery: null });
  expect(await passCode(await get(), r.recovery![0]!)).toEqual({ problem: "wrong" });
  for (let i = 0; i < 4; i++) await passCode(await get(), "000000");
  expect(await passCode(await get(), r.recovery![1]!)).toEqual({ problem: "too-many" });
  expect(recoveryHash("ABCDE-fghij")).toEqual(recoveryHash("abcdefghij"));
});

test("a session ends after 30 quiet minutes, 12 hours, or the moment the person is removed", async () => {
  const p = await person("support");
  const sees = async (t: string) => (await rows(t, sql`select 1 from shops limit 1`)).length + (await rows(t, sql`select staff_me() as me`)).filter((r) => r.me).length > 0;
  await shop();
  expect(await sees(p.token)).toBe(true);
  await q("update staff_sessions set seen_at = now() - interval '31 minutes' where user_id = $1", [p.id]);
  expect(await sees(p.token)).toBe(false);
  await q("update staff_sessions set seen_at = now(), created_at = now() - interval '13 hours' where user_id = $1", [p.id]);
  expect(await sees(p.token)).toBe(false);
  const t = await session(p.id);
  expect(await sees(t)).toBe(true);
  expect(await act(as.owner.token, sql`select staff_set_roles(${p.id}, '{}', 'left the team')`)).toBe(null);
  expect(await sees(t)).toBe(false);
});

test("each role reads only what it needs, and nobody reads buyers' contacts in bulk", async () => {
  const s = await shop(); await paidOrder(s);
  const count = async (p: P, table: string) => (await rows(p.token, sql`select 1 from ${sql.identifier(table)} limit 1`)).length;
  await act(as.finance.token, sql`select staff_ask_account(${s.id}, 'ACCT_abcdef1', '1234', 'first')`);
  const may: Record<string, Role[]> = {
    orders: ["owner", "operations", "support", "finance"], payments: ["owner", "operations", "support", "finance"], products: ["owner", "operations", "moderation", "support"],
    financial_entries: ["owner", "finance"], platform_staff: ["owner"], payment_account_requests: ["owner", "finance"],
  };
  for (const [table, roles] of Object.entries(may)) for (const [role, p] of Object.entries(as)) expect(`${table} ${role} ${await count(p, table)}`).toBe(`${table} ${role} ${roles.includes(role as Role) ? 1 : 0}`);
  for (const bad of ["select buyer_phone_e164 from orders", "select * from messages_outbox", "select * from staff_sessions", "select * from staff_second_factor", "select phone_e164 from users", "select secret_ref from payment_accounts", "select payload from payment_events",
    "update orders set total_minor = 1", "insert into platform_staff (user_id, role) values (gen_random_uuid(), 'finance')", "update refunds set status = 'approved'", "delete from audit_log", "update shops set status = 'active'", "insert into financial_entries (shop_id, kind, amount_minor) values (gen_random_uuid(), 'goods', 5)"])
    await expect(rows(as.owner.token, sql.raw(bad)), bad).rejects.toThrow();
});

test("actions: the right roles only, a reason always, a fresh code for the sensitive ones", async () => {
  const s = await shop(), order = await paidOrder(s), none = randomUUID();
  const tries: [string, ReturnType<typeof sql>, Role[]][] = [
    ["suspend", sql`select staff_set_shop(${none}, true, 'reason')`, ["owner", "operations", "moderation"]],
    ["open", sql`select staff_review_shop(${none}, true, '')`, ["owner", "operations"]],
    ["remove item", sql`select staff_set_product(${none}, true, 'reason')`, ["owner", "moderation"]],
    ["refund", sql`select staff_decide_refund(${none}, true, 'reason')`, ["owner", "finance"]],
    ["case", sql`select staff_resolve_case(${none}, 'reason')`, ["owner", "finance"]],
    ["ask refund", sql`select staff_ask_refund(${none}, 100, ${none}, 'reason')`, ["owner", "support"]],
    ["account", sql`select staff_decide_account(${none}, true, 'reason')`, ["owner"]],
    ["invite", sql`select staff_invite('x@example.com', '{finance}')`, ["owner"]],
    ["roles", sql`select staff_set_roles(${none}, '{finance}', 'reason')`, ["owner"]],
    ["reset", sql`select staff_reset_second_factor(${as.owner.id}, 'reason')`, ["owner"]],
    ["switch", sql`select staff_switch('nothing', false, 'reason')`, ["owner"]],
    ["contact", sql`select * from staff_contact(${none})`, ["owner", "operations", "support"]],
    ["totals", sql`select * from staff_totals(now(), now())`, ["owner", "operations", "moderation", "finance", "reporting"]],
  ];
  for (const [name, call, roles] of tries) for (const [role, p] of Object.entries(as)) {
    const got = await act(p.token, call);
    if (roles.includes(role as Role) && name !== "reset") expect(got, `${name} as ${role}`).not.toBe("NOT_ALLOWED"); else expect(got, `${name} as ${role}`).toBe("NOT_ALLOWED");
  }
  expect(await act(as.operations.token, sql`select staff_set_shop(${s.id}, true, ' ')`)).toBe("WHY");
  await q("update staff_sessions set fresh_until = null where user_id = $1", [as.operations.id]);
  expect(await act(as.operations.token, sql`select staff_set_shop(${s.id}, true, 'fake goods')`)).toBe("CODE_NEEDED");
  await q("update staff_sessions set fresh_until = now() + interval '5 minutes' where user_id = $1", [as.operations.id]);
  expect(await act(as.operations.token, sql`select staff_set_shop(${s.id}, true, 'fake goods')`)).toBe(null);
  // Buyers who already paid can still be served; the seller can still pack.
  expect(await moveOrder(s.id, order, "ready_for_pickup", s.seller.id)).toBe(null);
  const [log] = await rows(as.owner.token, sql`select action, reason, actor_role from audit_log where shop_id = ${s.id} order by id desc limit 1`);
  expect(log).toEqual({ action: "shop.suspended", reason: "fake goods", actor_role: "operations" });
  expect((await rows(as.operations.token, sql`select distinct actor_user_id as a from audit_log`)).map((r) => r.a)).toEqual([as.operations.id]);
});

test("nobody can promote themselves, and the owner can be neither copied nor removed", async () => {
  expect(await act(as.finance.token, sql`select staff_set_roles(${as.finance.id}, '{finance,operations}', 'please')`)).toBe("NOT_ALLOWED");
  expect(await act(as.owner.token, sql`select staff_invite('second@example.com', '{owner}')`)).toBe("NOT_ALLOWED");
  expect(await act(as.owner.token, sql`select staff_set_roles(${as.finance.id}, '{owner}', 'handover')`)).toBe("NOT_ALLOWED");
  expect(await act(as.owner.token, sql`select staff_set_roles(${as.owner.id}, '{}', 'leaving')`)).toBe("NOT_ALLOWED");
  await expect(makeOwner(inject("owner"), "thief@example.com", "T")).rejects.toThrow("already an owner");
  await expect(withShop(randomUUID(), (tx) => tx.execute(sql`select staff_invite('a@example.com', '{finance}')`))).rejects.toThrow();
  await q("insert into staff_invites (email, roles, invited_by, expires_at) values ('late@example.com', '{finance}', $1, now() - interval '1 minute')", [as.owner.id]);
  expect((await rows(as.owner.token, sql`select staff_known('late@example.com') as ok`))[0]!.ok).toBe(false);
});

test("a refund: asked by the seller, approved by someone else, sent once, and written in the books once", async () => {
  const s = await shop(), order = await paidOrder(s);
  expect(await askRefund(s.id, order, 4000, "torn", randomUUID(), s.seller.id)).toBe(null);
  const r = await refundOf(order), sent = vi.spyOn(local, "refund");
  await sendRefunds();
  expect(sent).not.toHaveBeenCalled(); // nobody has approved it
  const two = await Promise.all([decide(as.finance, r.id as string), decide(as.owner, r.id as string)]);
  expect(two.sort()).toEqual(["GONE", null]);
  await Promise.all([sendRefunds(), sendRefunds()]);
  expect(sent.mock.calls.filter(([x]) => x.key === r.id)).toHaveLength(1);
  await now(); await Promise.all([followRefunds(), followRefunds()]); await now(); await followRefunds();
  expect((await refundOf(order)).status).toBe("processed");
  expect(await one("select payment_status from orders where id = $1", [order])).toBe("partially_refunded");
  expect((await q("select amount_minor from financial_entries where order_id = $1 and kind = 'refund'", [order])).map((x) => Number(x.amount_minor))).toEqual([-4000]);
  expect(await askRefund(s.id, order, 6001, "more", randomUUID(), s.seller.id)).toBe("TOO_MUCH");
  await sendMessages();
  expect(await one("select status from messages_outbox where order_id = $1 and template = 'refunded'", [order])).toBe("sent");
  sent.mockRestore();
});

test("the person who asked cannot approve; a lost answer waits for a person instead of paying twice", async () => {
  const s = await shop(), order = await paidOrder(s), key = randomUUID();
  const ask = sql`select staff_ask_refund(${order}, 10000, ${key}, 'never sent')`;
  expect([await act(as.owner.token, ask), await act(as.owner.token, ask)]).toEqual([null, null]);
  const r = await refundOf(order);
  expect(await decide(as.owner, r.id as string)).toBe("OWN");
  expect(await decide(as.finance, r.id as string)).toBe(null);
  const down = vi.spyOn(local, "refund").mockRejectedValue(new Error("timed out"));
  await sendRefunds(); await now(); await sendRefunds(); await followRefunds();
  expect(down.mock.calls.filter(([x]) => x.key === r.id)).toHaveLength(1);
  expect(await refundOf(order)).toMatchObject({ status: "needs_attention", error: "timed out" });
  down.mockRestore();
  expect(await act(as.finance.token, sql`select staff_resend_refund(${r.id}, 'not in Paystack')`)).toBe(null);
  await sendRefunds();
  expect(await act(as.finance.token, sql`select staff_resend_refund(${r.id}, 'again')`)).toBe("GONE");
  await now(); await followRefunds();
  expect(await one("select payment_status from orders where id = $1", [order])).toBe("refunded");
});

test("a second payment is put forward for refund by itself, once, and does not touch the seller's books", async () => {
  const s = await shop(), order = await paidOrder(s);
  await pay(s, order);
  await sendRefunds(); await sendRefunds();
  const r = await refundOf(order);
  expect(r).toMatchObject({ status: "requested", requested_by: null, amount_minor: "10000" });
  await decide(as.finance, r.id as string); await sendRefunds(); await now(); await followRefunds();
  expect((await refundOf(order)).status).toBe("processed");
  expect(await one("select payment_status from orders where id = $1", [order])).toBe("paid");
  expect(await one("select count(*)::int from financial_entries where order_id = $1 and kind = 'refund'", [order])).toBe(0);
  expect(await one("select count(*)::int from reconciliation_cases where order_id = $1 and resolved_at is null", [order])).toBe(0);
});

test("where a shop is paid: the first account needs the owner, a change needs two people", async () => {
  const s = await shop(), latest = () => one("select id from payment_account_requests where shop_id = $1 order by created_at desc limit 1", [s.id]) as Promise<string>;
  const ask = (p: P, ref: string) => act(p.token, sql`select staff_ask_account(${s.id}, ${ref}, '1234', 'seller sent it')`);
  const yes = async (p: P) => act(p.token, sql`select staff_decide_account(${await latest()}, true, 'called the seller')`);
  expect(await ask(as.owner, "sk_live_oops")).toBe("BAD_ACCOUNT");
  expect(await ask(as.owner, "ACCT_first001")).toBe(null);
  expect(await ask(as.finance, "ACCT_other001")).toBe("WAITING");
  expect(await yes(as.finance)).toBe("NOT_ALLOWED");
  expect(await yes(as.owner)).toBe(null);
  expect(await ask(as.owner, "ACCT_second01")).toBe(null);
  expect(await yes(as.owner)).toBe("OWN");
  expect(await one("select provider_ref from payment_accounts where shop_id = $1", [s.id])).toBe("ACCT_first001");
});

test("opening a shop, taking an item down, and the seller cannot put it back", async () => {
  const s = await shop("draft");
  await q("insert into shop_verifications (shop_id, check_type, state) values ($1,'manual_review','submitted')", [s.id]);
  expect(await act(as.operations.token, sql`select staff_review_shop(${s.id}, false, '')`)).toBe("WHY");
  expect(await act(as.operations.token, sql`select staff_review_shop(${s.id}, true, '')`)).toBe(null);
  expect(await one("select status from shops where id = $1", [s.id])).toBe("active");
  await withShop(s.id, (tx) => tx.execute(sql`select report_item(${s.product}, 'fake', 'copy of a brand')`));
  expect(await act(as.moderation.token, sql`select staff_set_product(${s.product}, true, 'fake brand')`)).toBe(null);
  expect(await one("select state from reports where product_id = $1", [s.product])).toBe("actioned");
  await expect(withShop(s.id, (tx) => tx.execute(sql`update products set status = 'published' where id = ${s.product}`))).rejects.toThrow();
  expect(await one("select status from products where id = $1", [s.product])).toBe("removed_by_platform");
});

test("something is wrong: buyer, seller and staff talk in one place; private notes stay private", async () => {
  const s = await shop(), order = await paidOrder(s), other = await shop();
  await openTrouble(s.id, order, "Wrong item", "It is blue");
  await expect(openTrouble(s.id, order, "Again", "x")).rejects.toThrow();
  await expect(sayTrouble(other.id, order, "seller", null, "not my shop")).rejects.toThrow();
  await sayTrouble(s.id, order, "seller", s.seller.id, "Sorry, sending red");
  const [d] = await rows<{ id: string }>(as.support.token, sql`select id from disputes where order_id = ${order}`);
  await act(as.support.token, sql`select staff_answer_dispute(${d!.id}, 'Seller has done this before', true, null)`);
  await act(as.support.token, sql`select staff_answer_dispute(${d!.id}, 'We are checking', false, null)`);
  const seen = await withShop(s.id, (tx) => tx.execute(sql`select body from dispute_messages order by id`));
  expect(seen.rows.map((r) => r.body)).toEqual(["It is blue", "Sorry, sending red", "We are checking"]);
  expect(await act(as.finance.token, sql`select staff_answer_dispute(${d!.id}, 'hello', false, null)`)).toBe("NOT_ALLOWED");
  expect(await act(as.support.token, sql`select staff_answer_dispute(${d!.id}, '', false, 'Red dress sent')`)).toBe(null);
  await expect(sayTrouble(s.id, order, "buyer", null, "more")).rejects.toThrow();
});
