import { Link, data, redirect } from "react-router";
import { normalizeCode } from "../../../server/live/code.ts";
import { findByCode } from "../../../server/shops/storefront.ts";
import { Icon } from "~/components/icon";
import { priceWords } from "~/components/item-card";
import { Photo } from "~/components/photo";
import { requireShop } from "~/lib/shop.server";
import type { Route } from "./+types/code";

export async function loader({ params, request }: Route.LoaderArgs) {
  const shop = await requireShop(params.shop, request);
  const code = normalizeCode(params.code);
  const found = code ? await findByCode(shop.id, code) : [];
  if (found.length === 1) throw redirect(`/s/${shop.slug}/p/${found[0]!.item.id}`);
  return data({ slug: shop.slug, code: code ?? params.code.slice(0, 12), found }, { status: found.length ? 200 : 404 });
}

export const meta: Route.MetaFunction = ({ loaderData: d }) => [{ title: d ? `Code ${d.code}` : "Code" }, { name: "robots", content: "noindex" }];

export default function Code({ loaderData: { slug, code, found } }: Route.ComponentProps) {
  return (
    <>
      <nav className="crumb"><Link to={`/s/${slug}`} style={{ display: "flex", alignItems: "center", minHeight: 44 }}><Icon name="arrow-left" />Shop</Link></nav>
      <main>
        <div className="plain">
          <span className="sign">{code}</span>
          {found.length ? (
            <h1>This code was used in {found.length} lives. Which were you watching?</h1>
          ) : (
            <>
              <div><h1>No item has this code</h1><p>Ask the seller to repeat it, or find the item in the photos.</p></div>
              <Link className="btn" to={`/s/${slug}`}>See all items</Link>
            </>
          )}
        </div>
        {found.length > 0 && (
          <ul className="pair">
            {found.map(({ live, item }) => (
              <li key={item.id} className={item.available > 0 ? undefined : "gone"}>
                <Link to={`/s/${slug}/p/${item.id}`}>
                  <Photo photo={item.photos[0]} eager decorative />
                  <span className="words"><b>{live.title}</b>{item.title}<br /><span className="price">{item.available > 0 ? priceWords(item) : "Sold out"}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
