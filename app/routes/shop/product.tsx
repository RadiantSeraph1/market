import { sql } from "drizzle-orm";
import { useState } from "react";
import { Link, useFetcher } from "react-router";
import { allowHit } from "../../../server/auth/auth.ts";
import { withShop } from "../../../server/db/client.ts";
import { isId } from "../../../server/products/manage.ts";
import { allowVisitor } from "~/lib/seller.server";
import { text } from "~/lib/form";
import { Field, Send } from "~/components/parts";
import { MAX_QTY } from "../../../server/orders/quote.ts";
import { productPage } from "../../../server/shops/storefront.ts";
import { Icon } from "~/components/icon";
import { priceWords, stockWords } from "~/components/item-card";
import { Photo } from "~/components/photo";
import { cartCount } from "~/lib/cart.server";
import { notFound, requireShop } from "~/lib/shop.server";
import { ghs } from "~/money";
import type { Route } from "./+types/product";

export async function loader({ params, request }: Route.LoaderArgs) {
  const shop = await requireShop(params.shop, request);
  const page = await productPage(shop.id, params.product);
  if (!page) throw notFound("item");
  return { slug: shop.slug, inCart: cartCount(request), ...page };
}

const REASONS = ["It’s fake or copied", "It’s not allowed to be sold", "The photo or price is misleading", "Something else"];
export async function action({ params, request }: Route.ActionArgs) {
  const shop = await requireShop(params.shop, request), f = await request.formData(), reason = REASONS.find((r) => r === f.get("reason"));
  if (!reason || !isId(params.product)) return { reported: false };
  // Limited per shop as well, so one angry person cannot bury the team.
  if ((await allowVisitor(request, "report-ip", 5, 60)) && (await allowHit(`report:${params.product}`, 10, 60 * 24))) await withShop(shop.id, (tx) => tx.execute(sql`select report_item(${params.product}, ${reason}, ${text(f, "detail", 500)})`));
  return { reported: true };
}
export const meta: Route.MetaFunction = ({ loaderData: d }) => (d ? [{ title: `${d.item.title}, ${d.shop.name}` }] : []);

export default function Product({ loaderData: { slug, shop, item, next, inCart } }: Route.ComponentProps) {
  const [state, set] = useState<{ of: string; picked?: string; qty: number; missed?: boolean }>({ of: item.id, qty: 1 });
  const { picked, qty, missed } = state.of === item.id ? state : { picked: undefined, qty: 1, missed: false };
  const change = (x: Partial<typeof state>) => set({ of: item.id, picked, qty, missed, ...x });
  const cart = useFetcher<{ gone: boolean }>(), report = useFetcher<{ reported: boolean }>();
  const only = item.optionLabel ? undefined : item.options[0];
  const option = item.options.find((o) => o.id === picked) ?? only;
  const most = Math.min(MAX_QTY, option?.available ?? MAX_QTY);
  const send = (what: "add" | "buy") => (option ? cart.submit({ do: what, variant: option.id, qty: String(Math.min(qty, most)) }, { method: "post", action: `/s/${slug}/cart` }) : change({ missed: true }));
  const gone = item.available <= 0;
  const ways = [shop.allowPickup && `pick it up in ${shop.area}`, shop.allowPaidDelivery && "pay for delivery", shop.allowArrangeLater && "arrange delivery with the seller"].filter(Boolean) as string[];
  return (
    <main className={gone ? "item gone" : "item"}>
      <div className="big">
        <Link className="back" to={`/s/${slug}`} viewTransition aria-label={`Back to ${shop.name}`}><Icon name="arrow-left" /></Link>
        {inCart > 0 && <Link className="back bag" to={`/s/${slug}/cart`} aria-label={`Your cart, ${inCart} item${inCart === 1 ? "" : "s"}`}><Icon name="tote" /><em>{inCart}</em></Link>}
        <Photo photo={item.photos[0]} eager moving />
        {next && (
          <Link className="next" to={`/s/${slug}/p/${next.id}`}>
            <Photo photo={next.photo} decorative /><span>Next <b>{next.code}</b></span><Icon name="caret-right" />
          </Link>
        )}
      </div>
      <div className="details" key={item.id}>
        <div>
          <div className="top">
            {item.code ? <span className="sign">{item.code}</span> : <span />}
            <span className="price">{option ? ghs(option.priceMinor) : priceWords(item)}</span>
          </div>
          <h1>{item.title}</h1>
          {shop.buyerPaysFee && <p className="soft" style={{ marginTop: 6 }}>A payment fee of about 2% is added at checkout.</p>}
        </div>
        {item.optionLabel && (
          <fieldset>
            <legend>{item.optionLabel}</legend>
            <div className="options">
              {item.options.map((o) => (
                <label key={o.id}>
                  <input type="radio" name="option" value={o.id} disabled={o.available <= 0} checked={picked === o.id} onChange={() => change({ picked: o.id, missed: false, qty: Math.min(qty, o.available) })} />
                  <span>{o.name}</span>
                  {stockWords(o.available) && <small>{stockWords(o.available)}</small>}
                </label>
              ))}
            </div>
            {missed && <p className="e" role="alert" style={{ marginTop: 10 }}>Choose one first.</p>}
          </fieldset>
        )}
        {!gone && <div className="row howmany"><h2 className="g">How many?</h2><button type="button" className="step" aria-label="One fewer" disabled={qty <= 1} onClick={() => change({ qty: qty - 1 })}><Icon name="minus" /></button><b>{qty}</b><button type="button" className="step" aria-label="One more" disabled={qty >= most} onClick={() => change({ qty: qty + 1 })}><Icon name="plus" /></button></div>}
        {gone && <p><b>Sold out.</b> If the seller restocks it, you can buy it here with the same code.</p>}
        {item.description && <p>{item.description}</p>}
        {ways.length > 0 && <p>At checkout you can {new Intl.ListFormat("en", { type: "disjunction" }).format(ways)}.</p>}
        {report.data?.reported ? <p className="soft">Thank you. A person at DwaLive will look at it.</p> : <details className="wrong"><summary>Report this item</summary><report.Form method="post" className="stack"><Field as="select" label="What’s wrong with it?" name="reason" required defaultValue=""><option value="" disabled>Choose</option>{REASONS.map((r) => <option key={r}>{r}</option>)}</Field><Field label="Anything else?" name="detail" maxLength={500} /><Send className="btn pale">Send to DwaLive</Send></report.Form></details>}
      </div>
      <div className="buy">
        {gone ? <Link className="btn" to={`/s/${slug}`}>See what’s still on sale</Link> : <div className="two-buy"><button type="button" className="btn pale" onClick={() => send("add")} aria-busy={cart.state !== "idle" || undefined}>Add to cart</button><button type="button" className="btn" onClick={() => send("buy")} aria-busy={cart.state !== "idle" || undefined}>Buy now</button></div>}
        {cart.data?.gone && <p className="e" role="alert">Someone just bought the last one.</p>}
      </div>
    </main>
  );
}
