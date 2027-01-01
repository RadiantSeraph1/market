import { createHmac, randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, expect, inject, test, vi } from "vitest";
import { cancelOrder, cartPage, findOrder, nudge, payPage, placeOrder, resendLink, type Checkout } from "../server/orders/buy.ts";
import { linkToken } from "../server/orders/link.ts";
import { acceptLate, askRefund, csv, money, moveOrder, orderList, sellerOrder, toPack } from "../server/orders/manage.ts";
import { buyerFee, totals } from "../server/orders/quote.ts";
import { buyerOrder } from "../server/orders/view.ts";
import { local, readLocal, saveLocal } from "../server/payments/local.ts";
import { readSigned, readTransaction } from "../server/payments/paystack.ts";
import { settle } from "../server/payments/settle.ts";
import { expireOrders, lookForLatePayments, paymentEvents } from "../server/worker/jobs.ts";

const owner = new pg.Pool({ connectionString: inject("owner"), max: 5 });
afterAll(() => owner.end());
const q = async (s: string, v: unknown[] = []) => (await owner.query(s, v)).rows;
const one = async (s: string, v: unknown[] = []) => Object.values((await q(s, v))[0])[0] as string;
let n = 0;
async function shop({ stock = 5, price = 10000, buyerPaysFee = false } = {}) {
  const slug = `pay-${++n}`;
  const id = await one("insert into shops (slug, name, city, area, status, allow_pickup, allow_paid_delivery, allow_arrange_later, buyer_pays_fee, public_phone_e164) values ($1,$1,'Accra','Osu','active',true,true,true,$2,'+233240000009') returning id", [slug, buyerPaysFee]);
  const user = await one("insert into users (name, email) values ('S',$1) returning id", [`${slug}@example.com`]);
  await q("insert into pickup_locations (shop_id, name, area, instructions) values ($1,'Osu','Osu','Blue gate')", [id]);
  const zone = await one("insert into delivery_zones (shop_id, name, fee_minor) values ($1,'Tema',2000) returning id", [id]);
  const product = await one("insert into products (shop_id, title, price_minor, status) values ($1,'Dress',$2,'published') returning id", [id, price]);
  const v: string[] = [];
  for (const o of ["S", "M"]) { v.push(await one("insert into variants (shop_id, product_id, option1) values ($1,$2,$3) returning id", [id, product, o])); await q("select adjust_stock($1,$2,'initial',null,null)", [v.at(-1), stock]); }
  return { id, user, zone, product, v };
}
type S = Awaited<ReturnType<typeof shop>>;
const want = (s: S, over: Partial<Checkout> = {}): Checkout => ({ key: randomUUID(), picks: [{ variantId: s.v[0]!, qty: 1 }], method: "pickup", zoneId: null, address: "", name: "Ama", phone: `+23324${String(++n).padStart(7, "0")}`, email: null, consent: false, shownTotal: 10000, userId: null, ...over });
async function placed(s: S, over: Partial<Checkout> = {}) {
  const r = await placeOrder(s.id, want(s, over));
  if ("problem" in r) throw new Error(r.problem);
  return r;
}
const ref = (order: string) => one("select reference from payments where order_id = $1 order by created_at desc limit 1", [order]);
async function pay(order: string, s: S, state: "success" | "pending" | "failed" = "success", amount?: number) {
  await payPage(s.id, order);
  const p = (await readLocal(await ref(order)))!;
  await saveLocal({ ...p, state, amountMinor: amount ?? p.amountMinor });
  return p.reference;
}
const order = async (id: string) => (await q("select status, payment_status as pay, stock, fulfilment, extended from orders where id = $1", [id]))[0];
const stock = async (v: string) => (await q("select on_hand as have, reserved as held from variants where id = $1", [v]))[0];
const timeUp = (id: string) => q("update orders set reserved_until = now() - interval '1 second', next_check_at = null where id = $1", [id]);
const cases = async (id: string) => (await q("select kind from reconciliation_cases where order_id = $1 and resolved_at is null", [id])).map((r) => r.kind);
const texts = async (id: string) => (await q("select template from messages_outbox where order_id = $1 order by id", [id])).map((r) => r.template);
const ledgerAgrees = async () => expect(await q("select v.id, (select slug from shops where id = v.shop_id) as shop, v.on_hand, v.reserved, sum(l.delta_on_hand) as led_have, sum(l.delta_reserved) as led_held from variants v left join inventory_ledger l on l.variant_id = v.id where v.shop_id in (select id from shops where slug like 'pay-%') group by v.id having v.on_hand <> coalesce(sum(l.delta_on_hand),0) or v.reserved <> coalesce(sum(l.delta_reserved),0)")).toEqual([]);

test("money: only 'pay for delivery now' adds delivery, and the buyer's fee leaves the seller whole", () => {
  expect(totals(10000, 2000, "pickup", false)).toEqual({ itemsMinor: 10000, deliveryMinor: 0, feeMinor: 0, totalMinor: 10000 });
  expect(totals(10000, 2000, "arrange_later", false).totalMinor).toBe(10000);
  expect(totals(10000, 2000, "delivery_paid", false).totalMinor).toBe(12000);
  expect(buyerFee(10000)).toBe(199);
  for (let m = 1; m < 200_000; m += 37) { const t = m + buyerFee(m); expect(t - Math.round(t * 0.0195)).toBeGreaterThanOrEqual(m); }
});

test("30 buyers, one left: one order; a buyer of the other size is not affected", async () => {
  const s = await shop({ stock: 1 });
  const all = await Promise.all([...Array.from({ length: 30 }, () => placeOrder(s.id, want(s))), placeOrder(s.id, want(s, { picks: [{ variantId: s.v[1]!, qty: 1 }] }))]);
  expect(all.slice(0, 30).filter((r) => "token" in r)).toHaveLength(1);
  expect(all.slice(0, 30).filter((r) => "problem" in r && r.problem === "SOLD_OUT")).toHaveLength(29);
  expect("token" in all[30]!).toBe(true);
  expect(await one("select count(*)::int from orders where shop_id = $1", [s.id])).toBe(2);
});

test("a double tap makes one order; several items are held all or none", async () => {
  const s = await shop({ stock: 2 });
  const w = want(s);
  const [a, b, c] = await Promise.all([placeOrder(s.id, w), placeOrder(s.id, w), placeOrder(s.id, w)]);
  expect(a).toEqual(b); expect(b).toEqual(c);
  expect((await stock(s.v[0]!)).held).toBe(1);
  expect(await placeOrder(s.id, want(s, { picks: [{ variantId: s.v[1]!, qty: 1 }, { variantId: s.v[0]!, qty: 2 }], shownTotal: 30000 }))).toMatchObject({ problem: "SOLD_OUT", line: { variantId: s.v[0] } });
  expect((await stock(s.v[1]!)).held).toBe(0);
});

test("the server's price is the only price, and refuses what the shop does not offer", async () => {
  const s = await shop();
  expect(await placeOrder(s.id, want(s, { shownTotal: 100 }))).toEqual({ problem: "CHANGED" });
  expect(await placeOrder(s.id, want(s, { method: "delivery_paid", zoneId: randomUUID(), shownTotal: 12000 }))).toEqual({ problem: "METHOD" });
  expect(await placeOrder(s.id, want(s, { method: "arrange_later" }))).toEqual({ problem: "METHOD" }); // no consent to share contact
  const other = await shop();
  expect(await placeOrder(other.id, want(s))).toEqual({ problem: "EMPTY" }); // another shop's item
  const phone = "+233249999999";
  for (let i = 0; i < 3; i++) await placed(s, { phone });
  expect(await placeOrder(s.id, want(s, { phone }))).toEqual({ problem: "TOO_MANY" });
});

test("paid once, however many times we are told; texts go once", async () => {
  const s = await shop();
  const { orderId, token } = await placed(s, { method: "delivery_paid", zoneId: s.zone, address: "House 4", shownTotal: 12000 });
  expect((await buyerOrder(s.id, orderId)).place).toEqual({ area: "Tema" });
  const r = await pay(orderId, s);
  await nudge(r);
  await Promise.all(Array.from({ length: 12 }, () => settle(r)));
  await paymentEvents();
  expect(await order(orderId)).toMatchObject({ status: "confirmed", pay: "paid", stock: "committed" });
  expect(await stock(s.v[0]!)).toEqual({ have: 4, held: 0 });
  expect(await texts(orderId)).toEqual(["paid"]);
  const o = (await sellerOrder(s.id, orderId))!;
  expect(o).toMatchObject({ totalMinor: 12000, deliveryMinor: 2000, place: { area: "Tema", address: "House 4" } });
  expect(await money(s.id)).toMatchObject({ goods: 10000, delivery: 2000, fees: -234, todayOrders: 1 });
  expect((await findOrder(token))!.id).toBe(orderId);
  expect(await findOrder(linkToken(randomUUID()))).toBeNull();
  await ledgerAgrees();
});

test("time runs out unpaid: back on sale. Paid later while still there: confirmed. Paid later when gone: never confirmed", async () => {
  const s = await shop({ stock: 1 });
  const a = await placed(s);
  await payPage(s.id, a.orderId);
  await timeUp(a.orderId); await expireOrders();
  expect(await order(a.orderId)).toMatchObject({ status: "expired", stock: "released" });
  await settle(await (async () => { const p = (await readLocal(await ref(a.orderId)))!; await saveLocal({ ...p, state: "success" }); return p.reference; })());
  expect(await order(a.orderId)).toMatchObject({ status: "confirmed", stock: "committed" });

  const t = await shop({ stock: 1 });
  const late = await placed(t);
  await payPage(t.id, late.orderId);
  await timeUp(late.orderId); await expireOrders();
  const quick = await placed(t);
  await settle(await pay(quick.orderId, t));
  const p = (await readLocal(await ref(late.orderId)))!; await saveLocal({ ...p, state: "success" });
  await q("update orders set next_check_at = now() where id = $1", [late.orderId]);
  await lookForLatePayments(); // no webhook ever came
  expect(await order(late.orderId)).toMatchObject({ status: "expired", pay: "paid", stock: "conflict" });
  expect(await cases(late.orderId)).toEqual(["paid_no_stock"]);
  expect(await texts(late.orderId)).toEqual(["paid_late", "decide"]);
  expect(await moveOrder(t.id, late.orderId, "ready_for_pickup", t.user)).toBe("NOT_READY");
  expect(await acceptLate(t.id, late.orderId, t.user)).toBe("OUT_OF_STOCK");
  await q("select adjust_stock($1,1,'restock',null,null)", [t.v[0]]);
  expect(await acceptLate(t.id, late.orderId, t.user)).toBeNull();
  expect(await order(late.orderId)).toMatchObject({ status: "confirmed", stock: "committed" });
  expect(await cases(late.orderId)).toEqual([]);
  await ledgerAgrees();
});

test("a MoMo prompt still open gets five more minutes once; no answer from the provider keeps the item held", async () => {
  const s = await shop();
  const { orderId } = await placed(s);
  await pay(orderId, s, "pending");
  await timeUp(orderId); await expireOrders();
  expect(await order(orderId)).toMatchObject({ stock: "reserved", extended: true });
  await timeUp(orderId);
  const down = vi.spyOn(local, "check").mockRejectedValue(new Error("no answer"));
  await expireOrders();
  expect(await order(orderId)).toMatchObject({ stock: "reserved" });
  down.mockRestore();
  await timeUp(orderId); await expireOrders();
  expect(await order(orderId)).toMatchObject({ stock: "released" });
});

test("a failed payment can be tried again; paying both attempts is caught", async () => {
  const s = await shop();
  const { orderId } = await placed(s);
  const first = await pay(orderId, s, "failed");
  const taps = await Promise.all(Array.from({ length: 8 }, () => payPage(s.id, orderId)));
  expect(taps[0]).toHaveProperty("go");
  expect(new Set(taps.map((t) => JSON.stringify(t))).size).toBe(1);
  expect(await one("select count(*)::int from payments where order_id = $1", [orderId])).toBe(2);
  await settle(await pay(orderId, s));
  const p = (await readLocal(first))!; await saveLocal({ ...p, state: "success" });
  await settle(first);
  expect(await cases(orderId)).toEqual(["duplicate_charge"]);
  expect((await stock(s.v[0]!)).have).toBe(4);
  expect((await money(s.id)).goods).toBe(10000);
});

test("a wrong amount never marks an order paid", async () => {
  const s = await shop();
  const { orderId } = await placed(s);
  await settle(await pay(orderId, s, "success", 100));
  expect(await order(orderId)).toMatchObject({ pay: "pending" });
  expect(await cases(orderId)).toEqual(["amount_mismatch"]);
});

test("cancelling: refused while money may be moving, and paying after it goes to a person", async () => {
  const s = await shop();
  const a = await placed(s);
  const r = await pay(a.orderId, s, "pending");
  expect(await cancelOrder(s.id, a.orderId)).toBe(false);
  await saveLocal({ ...(await readLocal(r))!, state: "unpaid" });
  expect(await cancelOrder(s.id, a.orderId)).toBe(true);
  expect(await stock(s.v[0]!)).toEqual({ have: 5, held: 0 });
  await saveLocal({ ...(await readLocal(r))!, state: "success" });
  await settle(r);
  expect(await cases(a.orderId)).toEqual(["paid_after_cancel"]);
});

test("each delivery choice has its own steps, one at a time, and buyers are told", async () => {
  const s = await shop();
  const go = async (over: Partial<Checkout>) => { const { orderId } = await placed(s, over); await settle(await pay(orderId, s)); return orderId; };
  const a = await go({}), b = await go({ method: "arrange_later", consent: true });
  expect((await buyerOrder(s.id, a)).place).toMatchObject({ instructions: "Blue gate" });
  expect(await moveOrder(s.id, a, "collected", s.user)).toBe("WRONG_STEP");
  expect(await moveOrder(s.id, a, "dispatched", s.user)).toBe("WRONG_STEP");
  for (const to of ["ready_for_pickup", "ready_for_pickup", "not_started", "ready_for_pickup", "collected"]) expect(await moveOrder(s.id, a, to, s.user)).toBeNull();
  expect(await order(a)).toMatchObject({ status: "completed" });
  expect(await texts(a)).toEqual(["paid", "ready_for_pickup"]);
  expect((await order(b)).fulfilment).toBe("awaiting_arrangement");
  expect((await toPack(s.id)).map((o) => o.id)).toEqual([b]);
  for (const to of ["arranged", "dispatched", "delivered"]) expect(await moveOrder(s.id, b, to, s.user)).toBeNull();
});

test("one shop can't see or touch another's orders, and a shop can't mark anything paid", async () => {
  const s = await shop(), other = await shop();
  const { orderId } = await placed(s);
  await settle(await pay(orderId, s));
  expect(await sellerOrder(other.id, orderId)).toBeNull();
  expect((await orderList(other.id, "all", "", 0)).orders).toEqual([]);
  await expect(moveOrder(other.id, orderId, "ready_for_pickup", other.user)).rejects.toThrow();
  expect(await askRefund(other.id, orderId, null, "x", randomUUID(), other.user)).toBe("NOT_READY");
  const web = new pg.Client({ connectionString: inject("web") });
  await web.connect();
  await web.query("select set_config('app.shop_id', $1, false)", [s.id]);
  for (const bad of ["update orders set payment_status = 'paid'", "update orders set fulfilment = 'delivered'", "update payments set status = 'success'", "update variants set on_hand = 99", "insert into financial_entries (shop_id, kind, amount_minor) values (current_shop(),'goods',1)", "select apply_payment('a','b','c','test',1,'GHS',1)", "select * from payment_events", "select * from messages_outbox"])
    await expect(web.query(bad), bad).rejects.toThrow(/permission denied/);
  await web.end();
});

test("refund requests: never more than was paid, and a double tap asks once", async () => {
  const s = await shop();
  const { orderId } = await placed(s);
  expect(await askRefund(s.id, orderId, null, "early", randomUUID(), s.user)).toBe("NOT_READY");
  await settle(await pay(orderId, s));
  const key = randomUUID();
  expect(await askRefund(s.id, orderId, 4000, "Torn", key, s.user)).toBeNull();
  expect(await askRefund(s.id, orderId, 4000, "Torn", key, s.user)).toBeNull();
  expect(await askRefund(s.id, orderId, 6001, "More", randomUUID(), s.user)).toBe("TOO_MUCH");
  expect((await sellerOrder(s.id, orderId))!.refunds).toHaveLength(1);
});

test("a lost link goes only to the phone on the order", async () => {
  const s = await shop();
  const { orderId } = await placed(s, { phone: "+233245550001" });
  const number = await one("select number from orders where id = $1", [orderId]);
  await resendLink(number, "+233245550002");
  expect(await texts(orderId)).toEqual([]);
  await resendLink(number, "+233245550001");
  await resendLink(number, "+233245550001");
  expect(await texts(orderId)).toEqual(["link"]);
});

test("the cart shows today's price and stock; a spreadsheet can't be made to run a buyer's name", async () => {
  const s = await shop({ stock: 2 });
  expect((await cartPage(s.id, [{ variantId: s.v[0]!, qty: 3 }])).lines[0]).toMatchObject({ priceMinor: 10000, left: 2, onSale: true });
  expect(csv([["=HYPERLINK(1)", 5, 'a"b']])).toBe('\ufeff"\'=HYPERLINK(1)","5","a""b"\r\n');
});

test("Paystack: only truly signed messages are read, and its answers are understood", () => {
  const body = Buffer.from('{"event":"charge.success","data":{"reference":"dwl-1"}}'), key = "k";
  const sig = createHmac("sha512", key).update(body).digest("hex");
  expect(readSigned(body, sig, key)).toEqual({ type: "charge.success", reference: "dwl-1" });
  for (const bad of [null, "", "ab", sig.replace(/^./, (c) => (c === "0" ? "1" : "0"))]) expect(readSigned(body, bad, key)).toBeNull();
  expect(readSigned(Buffer.from(body.toString() + " "), sig, key)).toBeNull();
  const t = { id: 4099260516, status: "success", domain: "test", amount: 12000, currency: "GHS", fees: 234, channel: "mobile_money", subaccount: { subaccount_code: "ACCT_1" } };
  expect(readTransaction(t)).toEqual({ state: "success", txn: "4099260516", account: "ACCT_1", environment: "test", amountMinor: 12000, currency: "GHS", feeMinor: 234, channel: "mobile_money" });
  expect(readTransaction({ ...t, status: "abandoned" }).state).toBe("unpaid");
  expect(readTransaction({ ...t, status: "ongoing" }).state).toBe("pending");
  expect(() => readTransaction({ ...t, status: "new-thing" })).toThrow();
});
