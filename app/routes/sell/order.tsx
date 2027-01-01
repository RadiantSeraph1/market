import { randomUUID } from "node:crypto";
import { useRef } from "react";
import { Form, Link } from "react-router";
import { showPhone } from "../../../server/auth/phone.ts";
import { STEPS, acceptLate, askRefund, moveOrder, sellerOrder } from "../../../server/orders/manage.ts";
import { sayTrouble } from "../../../server/orders/view.ts";
import { ruleBroken } from "../../../server/shops/manage.ts";
import { isId } from "../../../server/products/manage.ts";
import { Icon } from "~/components/icon";
import { Lines, Sums } from "~/components/money";
import { Bar, Field, Send, Status, Thumb } from "~/components/parts";
import { Talk } from "~/components/talk";
import { cedis, pesewas, text } from "~/lib/form";
import { chat } from "~/lib/order-words";
import { bad, seller } from "~/lib/seller.server";
import { DO, METHOD, STEP, hoursLeft, what } from "~/lib/seller-words";
import { notFound } from "~/lib/shop.server";
import { when } from "~/lib/when";
import { ghs } from "~/money";
import type { Route } from "./+types/order";

export async function loader({ params, context }: Route.LoaderArgs) {
  const o = isId(params.id) ? await sellerOrder(context.get(seller).shop.id, params.id) : null;
  if (!o) throw notFound("page");
  const steps = STEPS[o.method] as readonly string[], at = steps.indexOf(o.fulfilment);
  return { o: { ...o, shown: showPhone(o.phone) }, shop: context.get(seller).shop.name, back: at > 0 ? steps[at - 1]! : null, next: steps[at + 1] ?? null, key: randomUUID(), now: new Date().toISOString() };
}
const WORDS: Record<string, string> = { NOT_READY: "This order can’t be changed right now.", WRONG_STEP: "Someone already changed this order. Check it again.", OUT_OF_STOCK: "Your stock says none are left. Add one to your stock first, then try again.", REFUNDING: "A refund has already been asked for.", TOO_MUCH: "That’s more than the buyer paid." };
export async function action({ params, request, context }: Route.ActionArgs) {
  const { shop, user } = context.get(seller), f = await request.formData(), what = f.get("do");
  if (!isId(params.id)) throw notFound("page");
  let problem: string | null = "NOT_READY";
  if (what === "move") problem = await moveOrder(shop.id, params.id, text(f, "to", 30), user.id);
  if (what === "accept") problem = await acceptLate(shop.id, params.id, user.id);
  if (what === "say") { const body = text(f, "body", 1000); if (body.length < 2) return bad({ problem: "Write something first." }); problem = await sayTrouble(shop.id, params.id, "seller", user.id, body).then(() => null, ruleBroken); }
  if (what === "refund") {
    const key = f.get("key"), typed = text(f, "amount", 14), amount = typed ? pesewas(typed) : null, reason = text(f, "reason", 300);
    if (!isId(key) || (typed && !amount)) return bad({ problem: "Write the amount in cedis, like 50." });
    if (reason.length < 3) return bad({ problem: "Say why, so DwaLive can approve it." });
    problem = await askRefund(shop.id, params.id, amount, reason, key, user.id);
  }
  return problem ? bad({ problem: WORDS[problem] ?? "That didn’t work. Try again." }) : null;
}
export const meta: Route.MetaFunction = ({ loaderData: d }) => [{ title: `Order ${d?.o.number ?? ""}, DwaLive` }];

const EVENT: Record<string, string> = { placed: "Order placed", cancelled: "Buyer cancelled", expired: "Not paid in time", refund_asked: "You asked for a refund", late_accepted: "You chose to send it", refund_done: "Refunded", refund_rejected: "Refund not approved", problem: "Buyer reported a problem" };
const REFUND: Record<string, string> = { requested: "Waiting for DwaLive to approve", approved: "Approved", pending: "On its way to the buyer", processed: "Sent to the buyer", needs_attention: "DwaLive is sorting out a problem", rejected: "Not approved", failed: "Didn’t go through" };

export default function Order({ loaderData: { o, shop, back, next, key, now }, actionData: a }: Route.ComponentProps) {
  const ask = useRef<HTMLDialogElement>(null);
  const paid = o.payment === "paid" || o.payment === "partially_refunded", asked = o.refunds.reduce((n, r) => n + (["rejected", "failed"].includes(r.status) ? 0 : r.amountMinor), 0);
  const canRefund = paid && asked < o.totalMinor;
  return (
    <>
      <Bar title={`Order ${o.number}`} back="/sell/orders" />
      <main className="main">
        {a?.problem && <p className="e" role="alert">{a.problem}</p>}
        {o.conflict ? <div className="field rust full"><h1>{o.name} paid after time ran out</h1><p>{o.lines.map((l) => l.title + (l.option && `, ${l.option}`)).join(" and ")} had already sold. <b>{hoursLeft(o.decideBy, now)}</b>: send it, or let them have their money back.</p></div>
          : <div className="row"><div className="g"><h1>{o.name}</h1><div className="soft">{o.shown}</div></div>{o.payment === "refunded" ? <Status icon="arrow-left">Refunded</Status> : paid ? <Status kind="ok" icon="check-circle">Paid</Status> : <Status kind="warn" icon="clock">{o.status === "pending_payment" ? "Not paid yet" : "Never paid"}</Status>}</div>}
        {paid && !o.conflict && (o.method === "delivery_paid" ? <div className="note ok"><b>Delivery is PAID: {ghs(o.deliveryMinor)}</b><br />{o.place.area}, {o.place.address}<br />Don’t collect delivery money again.</div>
          : o.method === "arrange_later" ? <div className="note warn"><b>Delivery is NOT paid</b><br />Agree the rider, price and time with {o.name}.</div>
            : <div className="note"><b>{METHOD.pickup[1]}</b><br />Ask for the order number, {o.number}, before you hand it over.</div>)}
        {!paid && o.payment === "pending" && <p className="note">Don’t send anything until this says Paid. A screenshot isn’t proof.</p>}
        {o.duplicate && <p className="note warn"><b>The buyer paid twice.</b><br />DwaLive returns the second payment. You don’t need to do anything.</p>}
        {o.trouble && <section><h2>{o.trouble.open ? `${o.name} says: ${o.trouble.reason.toLowerCase()}` : o.trouble.reason}</h2><Talk messages={o.trouble.messages} me="seller" names={{ buyer: o.name, seller: "You", staff: "DwaLive" }} />
          {o.trouble.open ? <Form method="post" className="stack" key={o.trouble.messages.length}><Field as="textarea" label="Your answer" name="body" rows={2} maxLength={1000} hint={`${o.name} and DwaLive both see it.`} /><Send className="btn pale" name="do" value="say">Send</Send></Form> : <div className="note ok"><b>Closed</b><br />{o.trouble.outcome}</div>}</section>}
        <Lines lines={o.lines} />
        <Sums t={{ itemsMinor: o.itemsMinor, deliveryMinor: o.deliveryMinor, feeMinor: o.feeMinor, totalMinor: o.totalMinor }} method={o.method} label={paid || o.payment === "refunded" ? "Buyer paid" : "To pay"} />
        {paid && <a className="btn pale" href={chat(o.phone, `Hello ${o.name}, this is ${shop} about your order ${o.number}.`)} target="_blank" rel="noreferrer"><Icon name="whatsapp-logo" />WhatsApp {o.name}</a>}
        {o.refunds.map((r, i) => <div className="note" key={i}><b>Refund of {ghs(r.amountMinor)}</b><br />{REFUND[r.status]}</div>)}
        <section><h2>What happened</h2><ul className="history">{o.events.map((e, i) => <li key={i}><span className="g">{e.event === "fulfilment" ? STEP[e.detail.to ?? ""] ?? "Moved back to packing" : e.event === "payment" ? { confirmed: "Payment confirmed", duplicate_charge: "Paid a second time", mismatch: "Payment didn’t match, being checked" }[e.detail.result ?? ""] ?? "Paid after time ran out" : EVENT[e.event] ?? e.event}</span><time>{when(e.at)}</time></li>)}</ul></section>
        {back && paid && !o.conflict && <Form method="post"><input type="hidden" name="to" value={back} /><Send className="link" name="do" value="move">Tapped by mistake? Go back a step</Send></Form>}
        {canRefund && !o.conflict && <button type="button" className="link" onClick={() => ask.current!.showModal()}>Ask to refund this order</button>}
        {o.next && <section><h2>Next to pack</h2><div className="list"><Link className="row" to={`/sell/orders/${o.next.id}`}><Thumb photo={o.next.lines[0]?.photo} small /><span className="g"><b>{o.next.name}</b><br /><span className="soft">{what(o.next)}</span></span><Icon name="caret-right" /></Link></div></section>}
      </main>
      {o.conflict ? (
        <div className="foot">{canRefund && <button type="button" className="btn pale" onClick={() => ask.current!.showModal()}>Refund</button>}{!asked && <Form method="post"><Send name="do" value="accept">I have one to send</Send></Form>}</div>
      ) : next && paid && <Form method="post" className="foot"><input type="hidden" name="to" value={next} /><Send name="do" value="move">{DO[next]}</Send></Form>}
      <dialog ref={ask} className="up" onClick={(e) => { if (e.target === ask.current) ask.current.close(); }}>
        <Form method="post" className="stack" onSubmit={() => ask.current!.close()}>
          <div><h2>Give the money back?</h2><p>DwaLive checks it, then Paystack returns the money from what you’re due. The item doesn’t go back into your stock by itself.</p></div>
          <input type="hidden" name="key" value={key} />
          <Field label="How much, GHS" name="amount" inputMode="decimal" defaultValue={cedis(o.totalMinor - asked)} hint={`The buyer paid ${ghs(o.totalMinor)}`} />
          <Field label="Why?" name="reason" maxLength={300} placeholder="Wrong size sent" defaultValue={o.conflict ? "Paid late, sold out" : ""} />
          <div className="two"><button type="button" className="btn pale" onClick={() => ask.current!.close()}>Not now</button><button className="btn" name="do" value="refund">Ask for the refund</button></div>
        </Form>
      </dialog>
    </>
  );
}
