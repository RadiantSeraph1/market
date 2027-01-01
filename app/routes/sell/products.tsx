import { Link, useSearchParams } from "react-router";
import { productList } from "../../../server/products/manage.ts";
import { Icon } from "~/components/icon";
import { Bar } from "~/components/parts";
import { Photo } from "~/components/photo";
import { seller } from "~/lib/seller.server";
import { ghs } from "~/money";
import type { Route } from "./+types/products";

export const loader = async ({ context }: Route.LoaderArgs) => ({ products: await productList(context.get(seller).shop.id) });
export const meta = () => [{ title: "Products, DwaLive" }];

type P = Route.ComponentProps["loaderData"]["products"][number];
const SHOW: [string, string, (p: P) => boolean][] = [
  ["", "On sale", (p) => p.status === "published" && p.available > 0],
  ["out", "Sold out", (p) => p.status === "published" && p.available <= 0],
  ["hidden", "Hidden", (p) => p.status !== "published"],
];

export default function Products({ loaderData: { products } }: Route.ComponentProps) {
  const show = useSearchParams()[0].get("show") ?? "";
  const list = products.filter((SHOW.find(([k]) => k === show) ?? SHOW[0]!)[2]);
  return (
    <>
      <Bar title="Products">{products.length > 0 && <Link className="link add" to="/sell/products/new"><Icon name="plus" /><span>Add a product</span></Link>}</Bar>
      <main className="main">
        {products.length === 0 ? (
          <div className="empty"><h1>Add what you sell</h1><p className="lead">Take a photo, set a price, and say how many you have. Codes like D01 come later, when you set up a live.</p><Link className="btn" to="/sell/products/new">Add a product</Link></div>
        ) : (
          <>
            <nav className="tabs full" aria-label="Show">{SHOW.map(([k, label, is]) => <Link key={k} to={k ? `?show=${k}` : "?"} replace aria-current={k === show ? "true" : undefined}>{label} {products.filter(is).length || ""}</Link>)}</nav>
            {list.length ? (
              <ul className="grid full">
                {list.map((p) => (
                  <li key={p.id} className={p.available <= 0 ? "gone" : undefined}>
                    <Link to={`/sell/products/${p.id}`}>
                      <Photo photo={p.photo ? { key: p.photo, alt: "" } : null} decorative />
                      <span className="words"><b>{p.title}</b><span className="price">{ghs(p.priceMinor)}</span><br />
                        <small className={p.available < 4 ? "low" : undefined}>{p.status === "draft" ? "Draft" : p.status === "removed_by_platform" ? "Taken down by DwaLive" : p.available > 0 ? `${p.available} in stock` : "Sold out"}</small></span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="soft">Nothing here.</p>}
          </>
        )}
      </main>
    </>
  );
}
