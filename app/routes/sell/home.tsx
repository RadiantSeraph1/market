import { Form, Link } from "react-router";
import { appUrl } from "../../../server/config.ts";
import { opening, requestOpening, type Gap } from "../../../server/shops/manage.ts";
import { productList } from "../../../server/products/manage.ts";
import { Icon } from "~/components/icon";
import { Bar, Send, Thumb } from "~/components/parts";
import { Share } from "~/components/share";
import { bad, seller } from "~/lib/seller.server";
import type { Route } from "./+types/home";

export async function loader({ context }: Route.LoaderArgs) {
  const { shop } = context.get(seller);
  const [open, products] = await Promise.all([shop.status === "draft" ? opening(shop.id) : null, productList(shop.id)]);
  return { shop, open, url: `${appUrl()}/s/${shop.slug}`, restock: products.filter((p) => p.status === "published" && p.short).slice(0, 6), selling: products.filter((p) => p.status === "published").length };
}

export async function action({ context }: Route.ActionArgs) {
  const problem = await requestOpening(context.get(seller).shop.id);
  return problem ? bad({ problem: "Something is still missing. Check the list below." }) : null;
}

export const meta = () => [{ title: "Your shop, DwaLive" }];

const STEPS: [Gap[], string, string, string][] = [
  [["phone"], "Confirm your phone number", "/sell/setup", "Buyers and DwaLive can reach you"],
  [["delivery", "pickup", "zones"], "Say how buyers get their items", "/sell/delivery", "Pickup, delivery or both"],
  [["policies"], "Write your returns policy", "/sell/policies", "One or two sentences is enough"],
  [["product"], "Put your first product on sale", "/sell/products/new", "A photo, a price and how many you have"],
];

export default function Home({ loaderData: { shop, open, url, restock, selling }, actionData: a }: Route.ComponentProps) {
  const waiting = open?.review?.state === "submitted";
  const title = shop.status === "suspended" ? "Your shop is paused." : shop.status === "closed" ? "Your shop is closed."
    : !open ? (selling ? `${selling} product${selling === 1 ? "" : "s"} on sale.` : "Nothing is on sale yet.")
      : waiting ? "We’re checking your shop." : open.gaps.length ? "Get your shop ready." : "Ready to open.";
  return (
    <>
      <Bar title={shop.name}>{shop.status === "active" && <Share url={url} title={shop.name} />}<Link className="ib" to="/sell/shop" aria-label="Shop settings"><Icon name="storefront" /></Link></Bar>
      <main className="main">
        <h1 className="say">{title}</h1>
        {shop.status === "suspended" && <p>Buyers can’t see it. Contact DwaLive support to sort this out. Orders already paid still need to be sent.</p>}
        {open && (
          <>
            {waiting ? <p>A person at DwaLive looks at every new shop, and then it opens. You can keep adding products. <Link className="inline" to={`/s/${shop.slug}`}>See it as a buyer</Link></p>
              : open.review?.state === "failed" ? <div className="note warn"><b>Something to fix first</b><br />{open.review.note}</div>
                : !open.gaps.length && <p>Check how it looks to buyers, then ask us to open it. <Link className="inline" to={`/s/${shop.slug}`}>See it as a buyer</Link></p>}
            {!waiting && (
              <ol className="checks">
                {STEPS.map(([gaps, label, to, why]) => {
                  const done = !gaps.some((g) => open.gaps.includes(g));
                  return <li key={to} className={done ? "done" : undefined}><Link to={to}><span className="tick">{done && <Icon name="check" />}</span><span className="g"><b>{label}</b><small>{done ? "Done" : why}</small></span><Icon name="caret-right" /></Link></li>;
                })}
              </ol>
            )}
            {!waiting && !open.gaps.length && <Form method="post"><Send>Ask to open my shop</Send></Form>}
            {a?.problem && <p className="e" role="alert">{a.problem}</p>}
          </>
        )}
        {!open && !selling && shop.status === "active" && <Link className="btn" to="/sell/products/new">Add a product</Link>}
        {restock.length > 0 && (
          <section><h2>Running out</h2>
            <div className="list">{restock.map((p) => <Link className="row" key={p.id} to={`/sell/products/${p.id}/stock`}><Thumb photo={p.photo} small /><span className="g"><b>{p.title}</b><br /><span className="soft">{p.short}</span></span><Icon name="caret-right" /></Link>)}</div>
          </section>
        )}
      </main>
    </>
  );
}
