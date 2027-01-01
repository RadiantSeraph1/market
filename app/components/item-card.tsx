import { Link, useViewTransitionState } from "react-router";
import type { Item } from "../../server/shops/storefront.ts";
import { ghs } from "~/money";
import { Photo } from "./photo";

export const stockWords = (n: number) => (n <= 0 ? "Sold out" : n < 4 ? `${n} left` : "");
export const priceWords = (i: Pick<Item, "priceMinor" | "priceVaries">) => (i.priceVaries ? "From " : "") + ghs(i.priceMinor);

export function ItemCard({ shop, item }: { shop: string; item: Item }) {
  const to = `/s/${shop}/p/${item.id}`;
  const moving = useViewTransitionState(to);
  const gone = item.available <= 0;
  return (
    <li className={gone ? "gone" : undefined}>
      <Link to={to} viewTransition prefetch="intent">
        <Photo photo={item.photos[0]} shade={!gone && !!item.code} moving={moving} decorative>
          {item.code && <span className="sign">{item.code}</span>}
        </Photo>
        <span className="words">
          <b>{item.title}</b>
          <span className="price">{gone ? "Sold out" : priceWords(item)}</span> {!gone && stockWords(item.available) && <small>{stockWords(item.available)}</small>}
        </span>
      </Link>
    </li>
  );
}
