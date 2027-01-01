import { useEffect, useState } from "react";
import { Form, Link, redirect, useRevalidator } from "react-router";
import { showPhone } from "../../../server/auth/phone.ts";
import { cancelOrder, findOrder, nudge, payPage } from "../../../server/orders/buy.ts";
import { STEPS } from "../../../server/orders/manage.ts";
import { buyerOrder, openTrouble, sayTrouble, type BuyerOrder } from "../../../server/orders/view.ts";
import { Icon } from "~/components/icon";
import { Lines, Sums } from "~/components/money";
import { Bar, Field, Send } from "~/components/parts";
import { Talk } from "~/components/talk";
import { ruleBroken } from "../../../server/shops/manage.ts";
import { text } from "~/lib/form";
import { bad } from "~/lib/seller.server";
import { notFound } from "~/lib/shop.server";
import { chat, NEXT } from "~/lib/order-words";
import { ghs } from "~/money";
import type { Route } from "./+types/order";

const WRONG = ["It hasn’t arrived", "Wrong item or size", "Damaged or not as shown", "The seller isn’t answering", "Something else"];
async function need(token: string) {
  const o = await findOrder(token);
  if (!o) throw notFound("order");
  return o;
}
export async function loader({ params }: Route.LoaderArgs) {
  const at = await need(params.token), o = await buyerOrder(at.shopId, at.id);
  if (o.payment === "pending" && o.reference) await nudge(o.reference).catch(() => {});
  const { reference: _, ...rest } = o;
  const wa = o.shop.whatsappE164 ?? o.shop.publicPhoneE164;
  return { o: { ...rest, phone: showPhone(o.phone) }, slug: at.slug, steps: STEPS[o.method] as readonly string[], now: new Date().toISOString(), wa };
}
export async function action({ params, request }: Route.ActionArgs) {
  const at = await need(params.token), f = await request.formData(), what = f.get("do");
  if (what === "problem" || what === "say") {
    const body = text(f, "body", 1000), reason = WRONG.find((w) => w === f.get("reason"));
    if (body.length < 2 || (what === "problem" && !reason)) return bad({ problem: what === "problem" ? "Choose what’s wrong and tell us a little more." : "Write something first." });
    try { await (what === "problem" ? openTrouble(at.shopId, at.id, reason!, body) : sayTrouble(at.shopId, at.id, "buyer", null, body)); return null; }
    catch (e) { return bad({ problem: ruleBroken(e) === "TOO_MANY" ? "There are too many messages here. Call the seller." : "That didn’t send. Load the page again." }); }
  }
  if (what === "cancel") return (await cancelOrder(at.shopId, at.id).catch(() => null)) === false ? bad({ problem: "A payment is being checked, so this can’t be cancelled right now." }) : null;
  const next = await payPage(at.shopId, at.id).catch((e) => { console.error("could not start payment:", e.message); return null; });
  if (!next) return bad({ problem: "We couldn’t reach the payment page. Nothing was charged. Try again in a moment." });
  if ("go" in next) throw redirect(next.go);
  return null;
}
export const meta: Route.MetaFunction = ({ loaderData: d }) => [{ title: d ? `Order ${d.o.number}` : "Order" }, { name: "robots", content: "noindex" }];

/** Checks again by itself while there is something to wait for. */
function useKeepChecking(on: boolean) {
  const { revalidate } = useRevalidator();
  useEffect(() => {
    if (!on) return;
    const look = () => { if (document.visibilityState === "visible") void revalidate(); };
    const t = setInterval(look, 3000);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", look); };
  }, [on, revalidate]);
}

export default function Order({ loaderData: d, actionData: a }: Route.ComponentProps) {
  const { o } = d;
  useKeepChecking(o.payment === "pending" && (o.stock === "reserved" || o.status === "expired"));
  const problem = a?.problem && <p className="e" role="alert">{a.problem}</p>;
  if (o.payment === "pending" && o.stock === "reserved") return <Waiting {...d} problem={problem} />;
  if (o.payment === "pending") return <Ended {...d} />;
  return <Paid {...d} problem={problem} />;
}
type D = Route.ComponentProps["loaderData"];
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Accra" });

function Left({ until, now }: { until: string; now: string }) {
  const [skew] = useState(() => Date.parse(now) - Date.now());
  const [ms, set] = useState(Date.parse(until) - Date.parse(now));
  useEffect(() => { const t = setInterval(() => set(Date.parse(until) - Date.now() - skew), 1000); return () => clearInterval(t); }, [until, skew]);
  const s = Math.max(0, Math.floor(ms / 1000));
  return <span className="sign" role="timer">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span>;
}

function Waiting({ o, now, problem }: D & { problem: React.ReactNode }) {
  return (
    <div className="buyer">
      <Bar title={o.shop.name} />
      <main className="main">
        {o.attemptFailed
          ? <div><h1>The payment didn’t go through</h1><p className="lead">We haven’t received any money for this order. Check your balance and have another go. Your items are held until <b>{o.heldUntil && clock(o.heldUntil)}</b>.</p></div>
          : <div className="field full"><span>{ghs(o.totalMinor)} to {o.shop.name}</span>{o.heldUntil && <Left until={o.heldUntil} now={now} />}<h1>Waiting for your payment</h1><p>If a prompt is on your phone, enter your MoMo PIN there. Never type it here or send it to anyone.</p><p>You can go back to the live. We’ll text {o.phone} when it’s confirmed.</p></div>}
        {problem}
        <Form method="post"><Send name="do" value="pay">{o.attemptFailed ? `Try again, ${ghs(o.totalMinor)}` : "Open the payment page"}</Send></Form>
        <Lines lines={o.lines} />
        <Sums t={o} method={o.method} label="To pay" />
        <div className="note warn"><b>Did money already leave your wallet?</b><br />Don’t pay again. This page changes by itself once we confirm it.</div>
        <Form method="post"><Send className="link" name="do" value="cancel">Cancel this order</Send></Form>
      </main>
    </div>
  );
}

function Ended({ o, slug }: D) {
  const cancelled = o.status === "cancelled";
  return (
    <div className="buyer">
      <Bar title={o.shop.name} />
      <main className="main">
        <div><h1>{cancelled ? "Order cancelled" : "Time ran out"}</h1><p className="lead">We didn’t receive a payment, so your items went back on sale.</p></div>
        <Link className="btn" to={`/s/${slug}`}>Back to the shop</Link>
        <Lines lines={o.lines} />
        <div className="note warn"><b>Approved it late?</b><br />{cancelled ? "If your money still arrives, the seller has 24 hours to send the item, or you’re refunded." : "If the money arrives and the item is still here, your order goes ahead. If it’s gone, the seller has 24 hours to restock it, or you’re refunded."}</div>
      </main>
    </div>
  );
}

const DONE: Record<string, string> = { not_started: "Seller is packing", ready_for_pickup: "Ready to pick up", collected: "Collected", awaiting_arrangement: "Agree delivery with the seller", arranged: "Delivery agreed", packed: "Packed", dispatched: "On the way", delivered: "Delivered" };
function What({ o }: { o: BuyerOrder | D["o"] }) {
  if (o.stock === "conflict") return null;
  if (o.method === "pickup") return <div className="note"><b>Pick it up in {o.place.area}</b><br />{o.place.instructions}{o.place.hours && <><br />{o.place.hours}</>}<br />Show order number <b>{o.number}</b>.</div>;
  if (o.method === "arrange_later") return <div className="note warn"><b>Delivery is not paid yet</b><br />Agree the rider, price and time with {o.shop.name}. They have your phone number.</div>;
  return <div className="note ok"><b>Delivery is paid: {ghs(o.deliveryMinor)}</b><br />To {o.place.area}, {o.place.address}{o.place.estimate && <>. {o.place.estimate}</>}<br />Don’t pay the rider for delivery again.</div>;
}

function Paid({ o, slug, steps, wa, problem }: D & { problem: React.ReactNode }) {
  const at = steps.indexOf(o.fulfilment), late = o.stock === "conflict", back = o.payment === "refunded";
  const refunding = o.refunds.filter((r) => r.status !== "rejected" && r.status !== "failed");
  return (
    <div className="buyer">
      <Bar title={`Order ${o.number}`} />
      <main className="main">
        {back ? <div><h1>Refunded</h1><p className="lead">{ghs(o.totalMinor)} is on its way back to you.</p></div>
          : late ? <div><h1>We got your money, but after time ran out</h1><p className="lead">The item had already sold. {o.shop.name} has 24 hours to send you one, or you’re refunded. We’ll text you either way.</p></div>
            : <div className="field leaf full"><span className="sign">Paid</span><h1>{at > 0 ? NEXT[o.fulfilment]! : <>{ghs(o.totalMinor)} to {o.shop.name}</>}</h1><p>We’ve texted this page’s link to {o.phone}.</p></div>}
        {!back && !late && (
          <ol className="steps">
            <li className="done">Paid</li>
            {steps.map((s, i) => <li key={s} className={i < at || (i === at && i > 0) ? "done" : i === at ? "at" : undefined} aria-current={i === at ? "step" : undefined}>{DONE[s]}</li>)}
          </ol>
        )}
        {!back && <What o={o} />}
        {refunding.map((r, i) => <div className="note" key={i}><b>Refund of {ghs(r.amountMinor)}</b><br />{r.status === "processed" ? "Sent back to you." : r.status === "requested" ? "The seller has asked for it. DwaLive checks it next." : "On its way. MoMo can take up to 10 working days."}</div>)}
        {wa && <a className="btn pale" href={chat(wa, `Hello ${o.shop.name}, this is about my order ${o.number}.`)} target="_blank" rel="noreferrer"><Icon name="whatsapp-logo" />Message {o.shop.name}</a>}
        <Lines lines={o.lines} />
        <Sums t={o} method={o.method} label="Total paid" />
        {problem}
        {o.trouble && <section><h2>{o.trouble.reason}</h2><Talk messages={o.trouble.messages} me="buyer" names={{ buyer: "You", seller: o.shop.name, staff: "DwaLive" }} />
          {o.trouble.open ? <Form method="post" className="stack" key={o.trouble.messages.length}><Field as="textarea" label="Add a message" name="body" rows={2} maxLength={1000} hint={`${o.shop.name} and DwaLive both see it.`} /><Send className="btn pale" name="do" value="say">Send</Send></Form> : <div className="note ok"><b>Closed</b><br />{o.trouble.outcome}</div>}</section>}
        {!o.trouble?.open && <details className="wrong"><summary>Something is wrong</summary><Form method="post" className="stack"><Field as="select" label="What’s wrong?" name="reason" defaultValue=""><option value="" disabled>Choose</option>{WRONG.map((w) => <option key={w}>{w}</option>)}</Field><Field as="textarea" label="Tell us more" name="body" rows={3} maxLength={1000} hint={`${o.shop.name} has 48 hours to answer. DwaLive can see it too.`} /><Send name="do" value="problem">Send</Send></Form></details>}
        <Link className="link" to={`/s/${slug}`}>Keep shopping</Link>
      </main>
    </div>
  );
}
