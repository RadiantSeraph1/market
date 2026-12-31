import { randomUUID } from "node:crypto";
import { useState, type ReactNode } from "react";
import { Form, Link, redirect } from "react-router";
import { allowHit, currentUser } from "../../../server/auth/auth.ts";
import { addresses, keepAddress } from "../../../server/auth/buyer.ts";
import { ghanaPhone } from "../../../server/auth/phone.ts";
import { cartPage, payPage, placeOrder, type Line } from "../../../server/orders/buy.ts";
import { totals, type Method } from "../../../server/orders/quote.ts";
import { paymentsReady } from "../../../server/payments/provider.ts";
import { isId } from "../../../server/products/manage.ts";
import { Icon, type IconName } from "~/components/icon";
import { Lines, Sums } from "~/components/money";
import { Bar, Field, Send } from "~/components/parts";
import { Photo } from "~/components/photo";
import { useOnline } from "~/components/online";
import { cartCookie, readCart } from "~/lib/cart.server";
import { text, type Errors } from "~/lib/form";
import { allowVisitor, bad } from "~/lib/seller.server";
import { requireShop } from "~/lib/shop.server";
import { ghs } from "~/money";
import type { Route } from "./+types/checkout";

export async function loader({ params, request }: Route.LoaderArgs) {
  const shop = await requireShop(params.shop, request);
  const [cart, user] = await Promise.all([cartPage(shop.id, readCart(request)), currentUser(request.headers)]);
  if (!cart.lines.length || cart.lines.some((l) => !l.onSale || l.left < l.qty)) throw redirect(`/s/${shop.slug}/cart`);
  const saved = user ? (await addresses(user.id)).map((s) => ({ ...s, phone: s.phone.replace("+233", "0") })) : [];
  return { saved, slug: shop.slug, key: randomUUID(), open: !shop.preview && paymentsReady(), you: user && { name: user.name.includes("@") || user.email.startsWith(user.name) ? "" : user.name, email: user.email, phone: user.phone?.replace("+233", "0") ?? "" }, ...cart };
}

const METHODS = ["pickup", "arrange_later", "delivery_paid"];
type Bad = { errors?: Errors; problem?: string; soldOut?: Pick<Line, "productId" | "title" | "option" | "photo"> };
export async function action({ params, request }: Route.ActionArgs) {
  const shop = await requireShop(params.shop, request);
  if (shop.preview) return bad<Bad>({ problem: "This shop isn’t open yet." });
  const f = await request.formData(), errors: Errors = {};
  const method = String(f.get("method") ?? "") as Method, name = text(f, "name", 60), phone = ghanaPhone(text(f, "phone", 24)), email = text(f, "email", 120).toLowerCase(), address = text(f, "address", 200);
  const zoneId = String(f.get("zone") ?? ""), key = f.get("key");
  if (!METHODS.includes(method)) errors.method = "Choose how you’ll get it.";
  if (method === "delivery_paid" && !isId(zoneId)) errors.zone = "Choose your area.";
  if (method === "delivery_paid" && address.length < 4) errors.address = "Tell the rider where to come.";
  if (method === "arrange_later" && f.get("consent") !== "yes") errors.consent = "Tick this so the seller can contact you.";
  if (name.length < 2) errors.name = "Enter your name.";
  if (!phone) errors.phone = "Enter a Ghana phone number, like 024 123 4567.";
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.email = "Check this email, or leave it empty.";
  if (Object.keys(errors).length) return bad<Bad>({ errors });
  if (!isId(key)) return bad<Bad>({ problem: "Load this page again, then pay." });
  if (!(await allowHit(`order:${phone}`, 12, 60)) || !(await allowVisitor(request, "order", 200, 10))) return bad<Bad>({ problem: "Too many orders from this phone. Wait a while, then try again." });
  const picks = readCart(request), user = await currentUser(request.headers);
  const r = await placeOrder(shop.id, { key, picks, method, zoneId: method === "delivery_paid" ? zoneId : null, address: method === "delivery_paid" ? address : "", name, phone: phone!, email: email || null, consent: method === "arrange_later", shownTotal: Number(f.get("total")), userId: user?.id ?? null });
  if ("problem" in r) {
    if (r.problem === "SOLD_OUT") return bad<Bad>({ soldOut: { productId: r.line.productId, title: r.line.title, option: r.line.option, photo: r.line.photo } });
    return bad<Bad>({ problem: { EMPTY: "Your cart is empty.", CHANGED: "The seller just changed a price or delivery fee. Check the new total, then pay.", METHOD: "The seller no longer offers that. Choose again.", NO_PAYMENTS: "This shop can’t take payments yet. Message the seller.", PAUSED: "Buying is paused for a short while. Nothing has been charged. Try again soon.", TOO_MANY: "You have 3 orders here waiting for payment. Pay or cancel one first." }[r.problem] });
  }
  if (user && f.get("save") === "yes" && method === "delivery_paid") await keepAddress(user.id, shop.id, zoneId, { name, phone: phone!, details: address }).catch((e) => console.error("could not save address:", e.message));
  const headers = { "Set-Cookie": cartCookie(shop.slug, []) };
  // If the payment company can't be reached the order still stands, and its page offers to try again.
  const next = await payPage(shop.id, r.orderId).catch((e) => { console.error("could not start payment:", e.message); return { stay: true as const }; });
  throw redirect("go" in next ? next.go : `/o/${r.token}`, { headers });
}
export const meta: Route.MetaFunction = () => [{ title: "Checkout" }, { name: "robots", content: "noindex" }];

function Way({ value, icon, title, text, cost, on, set, children }: { value: Method; icon: IconName; title: string; text: string; cost: string; on: boolean; set: (m: Method) => void; children?: ReactNode }) {
  return (
    <div>
      <label className="pick"><Icon name={icon} /><span className="g"><b>{title}</b><span className="soft">{text}</span><span className="cost">{cost}</span></span><input type="radio" name="method" value={value} checked={on} onChange={() => set(value)} /></label>
      {on && children && <div className="more">{children}</div>}
    </div>
  );
}

export default function Checkout({ loaderData: { saved, slug, key, open, you, shop, pickup, zones, lines, itemsMinor }, actionData: a }: Route.ComponentProps) {
  const ways = [pickup && shop.allowPickup && "pickup", shop.allowArrangeLater && "arrange_later", zones.length && shop.allowPaidDelivery && "delivery_paid"].filter(Boolean) as Method[];
  const [method, set] = useState<Method | null>(ways.length === 1 ? ways[0]! : null);
  const zoneOf = (area: string) => zones.find((z) => z.name.toLowerCase() === area.toLowerCase())?.id;
  const usable = saved.filter((s) => zoneOf(s.area)), [zoneId, setZone] = useState(usable[0] ? zoneOf(usable[0].area)! : ""), [house, setHouse] = useState(usable[0]?.details ?? "");
  const online = useOnline(), e = a?.errors ?? {};
  if (a?.soldOut) return <Gone slug={slug} item={a.soldOut} />;
  const t = totals(itemsMinor, zones.find((z) => z.id === zoneId)?.feeMinor ?? 0, method, shop.buyerPaysFee);
  return (
    <div className="buyer">
      <Bar title="Checkout" back={`/s/${slug}/cart`} />
      <Form method="post" className="fill" noValidate>
        <input type="hidden" name="key" value={key} /><input type="hidden" name="total" value={t.totalMinor} />
        <main className="main">
          {a?.problem && <p className="e" role="alert">{a.problem}</p>}
          <Lines lines={lines} />
          <fieldset><legend>How will you get it?</legend>
            {e.method && <p className="e" role="alert">{e.method}</p>}
            <div className="ways">
              {ways.includes("pickup") && <Way value="pickup" icon="storefront" title="Pick it up" text={`From ${pickup!.area}. Directions after you pay.`} cost="Free" on={method === "pickup"} set={set} />}
              {ways.includes("delivery_paid") && (
                <Way value="delivery_paid" icon="moped" title="Pay for delivery now" text="The seller’s price for your area." cost={`From ${ghs(zones[0]!.feeMinor)}`} on={method === "delivery_paid"} set={set}>
                  <Field as="select" label="Your area" name="zone" value={zoneId} onChange={(ev) => setZone(ev.currentTarget.value)} error={e.zone} hint={ways.includes("arrange_later") ? "Not listed? Choose “Arrange delivery later”." : undefined}>
                    <option value="">Choose area</option>
                    {zones.map((z) => <option key={z.id} value={z.id}>{z.name}, {ghs(z.feeMinor)}</option>)}
                  </Field>
                  <Field label="House, street or landmark" name="address" maxLength={200} autoComplete="street-address" value={house} onChange={(ev) => setHouse(ev.currentTarget.value)} error={e.address} />
                  {usable.length > 1 && <div className="saved">{usable.filter((s) => s.details !== house).map((s) => <button type="button" className="link" key={s.id} onClick={() => { setZone(zoneOf(s.area)!); setHouse(s.details); }}>Use {s.details}, {s.area}</button>)}</div>}
                  {you && !usable.some((s) => s.details === house) && <label className="tick-line"><input type="checkbox" name="save" value="yes" /><span>Save this address for next time</span></label>}
                </Way>
              )}
              {ways.includes("arrange_later") && (
                <Way value="arrange_later" icon="handshake" title="Arrange delivery later" text="You and the seller agree the rider and price." cost="Not included in this payment" on={method === "arrange_later"} set={set}>
                  <label className="tick-line"><input type="checkbox" name="consent" value="yes" /><span>Share my name and phone with {shop.name} so we can arrange it</span></label>
                  {e.consent && <p className="e" role="alert">{e.consent}</p>}
                </Way>
              )}
            </div>
          </fieldset>
          <section className="stack"><h2>Who is it for?</h2>
            <Field label="Name" name="name" autoComplete="name" maxLength={60} defaultValue={you?.name || saved[0]?.name} error={e.name} />
            <Field label="Phone number" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="024 123 4567" defaultValue={you?.phone || saved[0]?.phone} error={e.phone} hint="We text your order link here. No account needed." />
            <Field label="Email (optional)" name="email" type="email" autoComplete="email" defaultValue={you?.email} error={e.email} />
          </section>
          <Sums t={t} method={method} label="To pay now" />
          <p className="hint">{shop.name} gets your name, phone{method === "delivery_paid" && ", address"} and order so they can hand it over. {shop.returnsPolicy && `Returns: ${shop.returnsPolicy}`}</p>
        </main>
        <div className="foot">{!open ? <span className="btn" aria-disabled="true">This shop can’t take payments yet</span> : <Send disabled={!online}>{online ? `Pay ${ghs(t.totalMinor)}` : "You’re offline"}</Send>}</div>
      </Form>
    </div>
  );
}

function Gone({ slug, item }: { slug: string; item: NonNullable<Bad["soldOut"]> }) {
  return (
    <main className="buyer">
      <div className="hero gone"><Photo photo={item.photo ? { key: item.photo, alt: "" } : null} shade eager decorative /><div className="cap"><span className="sign">Gone</span></div></div>
      <div className="main">
        <div><h1>{item.title}{item.option && `, ${item.option},`} just sold out</h1><p className="lead">Another buyer got it first. <b>Nothing has been charged.</b></p></div>
        <Link className="btn" to={`/s/${slug}/p/${item.productId}`}>See what’s left of this item</Link>
        <Link className="btn pale" to={`/s/${slug}/cart`}>Back to your cart</Link>
      </div>
    </main>
  );
}
