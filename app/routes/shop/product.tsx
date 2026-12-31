import { useState } from "react";
import { Link } from "react-router";
import { productPage } from "../../../server/shops/storefront.ts";
import { Icon } from "~/components/icon";
import { priceWords, stockWords } from "~/components/item-card";
import { Photo } from "~/components/photo";
import { notFound, requireShop } from "~/lib/shop.server";
import { ghs } from "~/money";
import type { Route } from "./+types/product";

export async function loader({ params, request }: Route.LoaderArgs) {
  const shop = await requireShop(params.shop, request);
  const page = await productPage(shop.id, params.product);
  if (!page) throw notFound("item");
  return { slug: shop.slug, ...page };
}

export const meta: Route.MetaFunction = ({ loaderData: d }) => (d ? [{ title: `${d.item.title}, ${d.shop.name}` }] : []);

export default function Product({ loaderData: { slug, shop, item, next } }: Route.ComponentProps) {
  const [picked, pick] = useState<string>();
  const option = item.options.find((o) => o.id === picked);
  const gone = item.available <= 0;
  const ways = [shop.allowPickup && `pick it up in ${shop.area}`, shop.allowPaidDelivery && "pay for delivery", shop.allowArrangeLater && "arrange delivery with the seller"].filter(Boolean) as string[];
  return (
    <main className={gone ? "item gone" : "item"}>
      <div className="big">
        <Link className="back" to={`/s/${slug}`} viewTransition aria-label={`Back to ${shop.name}`}><Icon name="arrow-left" /></Link>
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
                  <input type="radio" name="option" value={o.id} disabled={o.available <= 0} checked={picked === o.id} onChange={() => pick(o.id)} />
                  <span>{o.name}</span>
                  {stockWords(o.available) && <small>{stockWords(o.available)}</small>}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {gone && <p><b>Sold out.</b> If the seller restocks it, you can buy it here with the same code.</p>}
        {item.description && <p>{item.description}</p>}
        {ways.length > 0 && <p>At checkout you can {new Intl.ListFormat("en", { type: "disjunction" }).format(ways)}.</p>}
      </div>
      <div className="buy">
        {gone ? <Link className="btn" to={`/s/${slug}`}>See what’s still on sale</Link> : <button type="button" className="btn" style={{ width: "100%" }} aria-disabled="true">Buying is not built yet</button>}
      </div>
    </main>
  );
}
