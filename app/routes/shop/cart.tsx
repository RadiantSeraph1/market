import { Form, Link, data, redirect } from "react-router";
import { cartPage } from "../../../server/orders/buy.ts";
import { MAX_QTY } from "../../../server/orders/quote.ts";
import { Icon } from "~/components/icon";
import { Lines } from "~/components/money";
import { Bar } from "~/components/parts";
import { cartCookie, readCart } from "~/lib/cart.server";
import { requireShop } from "~/lib/shop.server";
import { ghs } from "~/money";
import type { Route } from "./+types/cart";

export async function loader({ params, request }: Route.LoaderArgs) {
  const shop = await requireShop(params.shop, request);
  return { slug: shop.slug, ...(await cartPage(shop.id, readCart(request))) };
}

export async function action({ params, request }: Route.ActionArgs) {
  const shop = await requireShop(params.shop, request);
  const f = await request.formData(), id = String(f.get("variant") ?? ""), what = f.getAll("do").at(-1);
  let cart = readCart(request);
  const was = cart.find((p) => p.variantId === id)?.qty ?? 0;
  const qty = Math.max(1, Math.min(MAX_QTY, Number.parseInt(String(f.get("qty") ?? "1"), 10) || 1));
  const { lines } = await cartPage(shop.id, [{ variantId: id, qty }]).catch(() => ({ lines: [] }));
  const line = lines[0];
  if (what === "remove") cart = cart.filter((p) => p.variantId !== id);
  else if (line?.onSale && line.left > 0) {
    const n = Math.min(MAX_QTY, line.left, what === "set" ? qty : what === "buy" ? Math.max(was, qty) : was + qty);
    cart = was ? cart.map((p) => (p.variantId === id ? { ...p, qty: n } : p)) : [...cart, { variantId: id, qty: n }];
  } else return data({ gone: true }, { status: 409 });
  const headers = { "Set-Cookie": cartCookie(shop.slug, cart) };
  if (what === "buy") throw redirect(`/s/${shop.slug}/checkout`, { headers });
  return data({ gone: false }, { headers });
}
export const meta: Route.MetaFunction = () => [{ title: "Your cart" }, { name: "robots", content: "noindex" }];

export default function Cart({ loaderData: { slug, shop, lines, itemsMinor } }: Route.ComponentProps) {
  const short = lines.some((l) => !l.onSale || l.left < l.qty);
  return (
    <div className="buyer">
      <Bar title="Your cart" back={`/s/${slug}`} />
      {lines.length ? (
        <>
          <main className="main">
            <Lines lines={lines} extra={(i) => {
              const l = lines[i]!, ok = l.onSale && l.left > 0;
              return (
                <Form method="post" className="count">
                  <input type="hidden" name="variant" value={l.variantId} />
                  {ok && (<>
                    <button className="step" name="qty" value={l.qty - 1} disabled={l.qty <= 1} aria-label={`One fewer ${l.title}`}><Icon name="minus" /></button>
                    <b>{l.qty}</b>
                    <button className="step" name="qty" value={l.qty + 1} disabled={l.qty >= Math.min(l.left, MAX_QTY)} aria-label={`One more ${l.title}`}><Icon name="plus" /></button>
                    <input type="hidden" name="do" value="set" /></>)}
                  {(!ok || l.left < l.qty) && <span className="low">{ok ? `Only ${l.left} left` : "Sold out"}</span>}
                  <button className="link" name="do" value="remove" formNoValidate>Remove</button>
                </Form>
              );
            }} />
            <p className="note">Someone else can still buy these. {shop.name} holds them for you once you tap Pay.</p>
          </main>
          <div className="foot">{short ? <span className="btn" aria-disabled="true">Fix your cart first</span> : <Link className="btn" to={`/s/${slug}/checkout`}>Checkout, {ghs(itemsMinor)}</Link>}</div>
        </>
      ) : (
        <main className="main"><div><h1>Nothing here yet</h1><p className="lead">Type a code from the live to find your first item.</p></div><Link className="btn" to={`/s/${slug}`}>Back to the shop</Link></main>
      )}
    </div>
  );
}
