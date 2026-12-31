import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { Form, Link } from "react-router";
import { showPhone } from "../../../server/auth/phone.ts";
import { isId } from "../../../server/products/manage.ts";
import { order } from "../../../server/staff/desk.ts";
import { rows } from "../../../server/staff/session.ts";
import { Act } from "~/components/act";
import { Sums } from "~/components/money";
import { Bar, Field, Send } from "~/components/parts";
import { cedis, pesewas, text } from "~/lib/form";
import { bad } from "~/lib/seller.server";
import { notFound } from "~/lib/shop.server";
import { only, perform, staff, type Done } from "~/lib/staff.server";
import { CASE, EVENT, REFUND, plain, state } from "~/lib/staff-words";
import { when } from "~/lib/when";
import { ghs } from "~/money";
import type { Route } from "./+types/order";

export async function loader({ params, context }: Route.LoaderArgs) {
  const me = only(context.get(staff), "owner", "operations", "support", "finance"), o = isId(params.id) ? await order(me.token, params.id) : null;
  if (!o) throw notFound("page");
  return { o, key: randomUUID(), can: { contact: me.can("owner", "operations", "support"), refund: me.can("owner", "support") } };
}
type Contact = { name: string; phone: string; email: string | null; place: { area?: string; address?: string } | null };
export async function action({ params, request, context }: Route.ActionArgs): Promise<ReturnType<typeof bad<Done>> | Done | { contact: Contact }> {
  const me = only(context.get(staff), "owner", "operations", "support", "finance"), f = await request.formData(), id = params.id, key = f.get("key");
  if (!isId(id)) throw notFound("page");
  if (f.get("do") === "contact") {
    only(me, "owner", "operations", "support");
    const [c] = await rows<Contact>(me.token, sql`select name, phone, email, place from staff_contact(${id})`);
    return { contact: { ...c!, phone: showPhone(c!.phone) } };
  }
  const amount = pesewas(text(f, "amount", 14));
  if (!amount || !isId(key)) return bad<Done>({ problem: "Write the amount in cedis, like 50." });
  return perform(me, f, (why) => sql`select staff_ask_refund(${id}, ${amount}, ${key}, ${why})`);
}
export default function Order({ loaderData: { o, key, can }, actionData: a }: Route.ComponentProps) {
  const c = a && "contact" in a ? a.contact : null, paid = o.pays.find((p) => p.applied), used = o.refunds.reduce((n, r) => n + (["rejected", "failed"].includes(r.status) ? 0 : Number(r.amount)), 0), left = Number(o.total) - used;
  return (
    <>
      <Bar title={`Order ${o.number}`} back="/staff/orders" />
      <main className="main">
        <div><h1>{state(o)}</h1><p className="soft"><Link className="inline" to={`/staff/shops/${o.shop_id}`}>{o.shop}</Link>, {when(o.at)}</p></div>
        {o.cases.map((k) => <div className="note warn" key={k}><b>{CASE[k]?.[0] ?? k}</b><br />{CASE[k]?.[1]}</div>)}
        {o.trouble && <Link className="btn pale" to={`/staff/problems/${o.trouble}`}>See the buyer’s problem</Link>}
        <div className="list">{o.lines.map((l, i) => <div className="row" key={i}><span className="g"><b>{l.title}</b><br /><span className="soft">{[l.live_code, l.option1, l.option2, `${l.qty} piece${l.qty === 1 ? "" : "s"}`].filter(Boolean).join(", ")}</span></span><span className="price">{ghs(Number(l.price) * l.qty)}</span></div>)}</div>
        <Sums t={{ itemsMinor: Number(o.items), deliveryMinor: Number(o.delivery), feeMinor: Number(o.fee), totalMinor: Number(o.total) }} method={o.method} label={paid ? "Buyer paid" : "To pay"} />
        {can.contact && <section><h2>Buyer</h2>{c ? <p><b>{c.name}</b><br /><a className="inline" href={`tel:${c.phone.replace(/\s/g, "")}`}>{c.phone}</a>{c.email && <><br />{c.email}</>}{c.place?.address && <><br />{c.place.area}, {c.place.address}</>}</p> : <Form method="post"><p className="soft">Your name goes in the record when you look.</p><Send className="link" name="do" value="contact">Show name and phone</Send></Form>}</section>}
        <section><h2>Payments</h2>{o.pays.map((p) => <p key={p.reference}><b>{ghs(Number(p.amount))}, {p.status}</b>{p.channel && ` by ${plain(p.channel)}`}, {when(p.at)}<br /><span className="soft wrap">{p.reference}{p.txn && `. Paystack ${p.txn}`}</span></p>)}
          {o.refunds.map((r) => <p key={r.id}><b>Refund of {ghs(Number(r.amount))}</b>: {REFUND[r.status]}<br /><span className="soft">{r.reason}</span></p>)}
          {can.refund && paid && left > 0 && <Act label="Ask for a refund" title="Give the money back?" what="Someone else approves it before anything is sent. It comes out of what the seller is due." values={{ key }}><Field label="How much, GHS" name="amount" inputMode="decimal" defaultValue={cedis(left)} /></Act>}
        </section>
        <section><h2>What happened</h2><ul className="history">{o.events.map((e, i) => <li key={i}><span className="g">{EVENT[e.event] ?? e.event}{e.detail?.to ? ` ${plain(e.detail.to)}` : e.detail?.result ? `: ${plain(e.detail.result)}` : ""}</span><time>{when(e.at)}</time></li>)}</ul></section>
      </main>
    </>
  );
}
