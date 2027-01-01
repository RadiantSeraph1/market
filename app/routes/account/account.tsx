import { data, Form, Link } from "react-router";
import { confirmPhone, sendPhoneCode, type Problem } from "../../../server/auth/auth.ts";
import { addresses, claimOrders, dropAddress, myOrders, setName } from "../../../server/auth/buyer.ts";
import { ghanaPhone, showPhone } from "../../../server/auth/phone.ts";
import { isId } from "../../../server/products/manage.ts";
import { Icon } from "~/components/icon";
import { Bar, Field, Send } from "~/components/parts";
import { text } from "~/lib/form";
import { bad, requireUser } from "~/lib/seller.server";
import { when } from "~/lib/when";
import { ghs } from "~/money";
import { waiting } from "~/lib/waiting.server";
import type { Route } from "./+types/account";

export async function loader({ request }: Route.LoaderArgs) {
  const u = await requireUser(request), [orders, places] = await Promise.all([myOrders(u.id), addresses(u.id)]);
  const [who, sent] = u.phone ? [] : (await waiting("phone").read(request)).split(" ");
  return { codeTo: who === u.id ? sent : undefined, orders, places: places.map((p) => ({ ...p, phone: showPhone(p.phone) })), email: u.email, phone: u.phone && showPhone(u.phone), name: u.email.startsWith(u.name) ? "" : u.name };
}
type Reply = { error?: string; nameError?: string; codeTo?: string; found?: number };
const WHY: Record<Problem, string> = { "not-sent": "We couldn’t text that number just now. Try again in a minute.", "too-many": "Too many tries for now. Try again tomorrow.", wrong: "That code is wrong or has run out.", "in-use": "That phone number belongs to another DwaLive account. Sign in with that one." };
export async function action({ request }: Route.ActionArgs) {
  const u = await requireUser(request), f = await request.formData(), what = f.get("do"), id = f.get("id");
  if (what === "change") return data(null, { headers: { "Set-Cookie": await waiting("phone").clear() } });
  if (what === "forget" && isId(id)) { await dropAddress(u.id, id); return null; }
  if (what === "name") { const name = text(f, "name", 60); if (name.length < 2) return bad<Reply>({ nameError: "Enter your name." }); await setName(u.id, name); return null; }
  if (u.phone) return { found: await claimOrders(u.id) } satisfies Reply as Reply;
  const phone = ghanaPhone(text(f, "phone", 24));
  if (!phone) return bad<Reply>({ error: "Enter a Ghana phone number, like 024 123 4567." });
  if (what === "text") { const p = await sendPhoneCode(u, phone, request.headers); return p ? bad<Reply>({ error: WHY[p] }) : data({ codeTo: phone } satisfies Reply as Reply, await waiting("phone").set(`${u.id} ${phone}`)); }
  const p = await confirmPhone(u, phone, text(f, "code", 12).replace(/\D/g, ""), request.headers, false);
  return p ? bad<Reply>({ error: WHY[p], codeTo: p === "wrong" ? phone : undefined }) : { found: await claimOrders(u.id) } satisfies Reply as Reply;
}
export const meta = () => [{ title: "Your orders, DwaLive" }, { name: "robots", content: "noindex" }];

const MOVED: Record<string, string> = { not_started: "Paid, being packed", packed: "Packed", ready_for_pickup: "Ready to pick up", collected: "Collected", dispatched: "On the way", delivered: "Delivered", awaiting_arrangement: "Agree delivery with the seller", arranged: "Delivery agreed" };
const now = (o: Route.ComponentProps["loaderData"]["orders"][number]) => o.payment === "refunded" ? "Refunded" : o.payment === "pending" ? (o.status === "pending_payment" ? "Waiting for your payment" : "Not paid") : o.stock === "conflict" ? "Paid late, seller is deciding" : MOVED[o.fulfilment] ?? "Paid";

export default function Account({ loaderData: { orders, places, email, phone, name, codeTo }, actionData }: Route.ComponentProps) {
  const a: Reply | null = actionData ?? (codeTo ? { codeTo } : null);
  return (
    <div className="buyer">
      <Bar title="Your orders"><Form method="post" action="/sell/sign-out"><button className="link">Sign out</button></Form></Bar>
      <main className="main">
        {orders.length ? <div className="list">{orders.map((o) => <Link className="row" key={o.number + o.at} to={o.link}><span className="g"><b>{o.items}</b><br /><span className="soft">{o.shop}, {when(o.at)}</span><br />{now(o)}</span><span className="price">{ghs(o.totalMinor)}</span><Icon name="caret-right" /></Link>)}</div>
          : <div><h1>No orders here yet</h1><p className="lead">Orders you make while signed in show up here.</p></div>}

        <section className="stack"><h2>Bought without signing in?</h2>
          {a?.found !== undefined ? <p role="status">{a.found ? `Added ${a.found} order${a.found === 1 ? "" : "s"}.` : "We found no other orders from the last 90 days with your phone number."}</p>
            : phone ? <Form method="post"><p>We’ll look for orders made with {phone} in the last 90 days.</p><Send className="link" name="do" value="find">Find them</Send></Form>
              : a?.codeTo ? <Form method="post" className="stack" key="code"><input type="hidden" name="phone" value={a.codeTo} /><Field label="Code we texted you" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} autoFocus error={a.error} /><Send name="do" value="prove">Add my orders</Send><Send className="link" name="do" value="change" formNoValidate>Use a different number, or send it again</Send></Form>
                : <Form method="post" className="stack" key="phone"><Field label="Phone you used" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="024 123 4567" error={a?.error} hint="We’ll text you a code, so nobody else can see your orders." /><Send className="btn pale" name="do" value="text">Text me a code</Send></Form>}
        </section>

        {places.length > 0 && <section><h2>Saved addresses</h2><div className="list">{places.map((p) => <Form method="post" className="row" key={p.id}><input type="hidden" name="id" value={p.id} /><span className="g"><b>{p.details}</b><br /><span className="soft">{p.area}. {p.name}, {p.phone}</span></span><button className="link" name="do" value="forget">Remove</button></Form>)}</div></section>}

        <section><h2>You</h2><Form method="post" className="stack"><Field label="Name" name="name" autoComplete="name" maxLength={60} defaultValue={name} error={a?.nameError} hint={`Signed in as ${email}`} /><Send className="btn pale" name="do" value="name">Save name</Send></Form></section>
      </main>
    </div>
  );
}
