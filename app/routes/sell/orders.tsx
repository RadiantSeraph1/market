import { Form, Link, useSearchParams } from "react-router";
import { orderList, type Tab } from "../../../server/orders/manage.ts";
import { Bar, Thumb } from "~/components/parts";
import { seller } from "~/lib/seller.server";
import { OrderStatus, what } from "~/lib/seller-words";
import { ghs } from "~/money";
import type { Route } from "./+types/orders";

const TABS: [Tab, string][] = [["pack", "To pack"], ["going", "On the way"], ["unpaid", "Not paid yet"], ["done", "Finished"], ["all", "All"]];
export async function loader({ request, context }: Route.LoaderArgs) {
  const u = new URL(request.url).searchParams, asked = u.get("show"), page = Math.max(0, Math.min(500, Number(u.get("page")) || 0));
  const tab = TABS.find(([t]) => t === asked)?.[0] ?? "pack", find = (u.get("find") ?? "").trim().slice(0, 40);
  return { tab, find, page, ...(await orderList(context.get(seller).shop.id, tab, find, page)) };
}
export const meta = () => [{ title: "Orders, DwaLive" }];

const EMPTY: Record<Tab, string> = { pack: "Paid orders arrive here by themselves. You don’t need to accept them.", going: "Orders you’ve packed or sent show up here.", unpaid: "Nobody is paying right now.", done: "Delivered and refunded orders show up here.", all: "Your first paid order will show up here." };
export default function Orders({ loaderData: { tab, find, page, orders, more } }: Route.ComponentProps) {
  const [now] = useSearchParams();
  const at = (p: number) => { const q = new URLSearchParams(now); q.set("page", String(p)); return `?${q}`; };
  return (
    <>
      <Bar title="Orders"><Link className="link" to="/sell/packing">Packing list</Link></Bar>
      {!find && <nav className="tabs" aria-label="Which orders">{TABS.map(([t, label]) => <Link key={t} to={t === "pack" ? "/sell/orders" : `?show=${t}`} aria-current={t === tab ? "page" : undefined}>{label}</Link>)}</nav>}
      <main className="main">
        <Form className="search" role="search"><label className="hidden-label" htmlFor="find">Find an order</label><input id="find" name="find" type="search" defaultValue={find} placeholder="Name, phone or order number" /><button className="btn pale">Find</button></Form>
        {find && <p>Orders matching “{find}”. <Link className="inline" to="/sell/orders">Clear</Link></p>}
        {orders.length ? (
          <div className="list">{orders.map((o) => (
            <Link className="row" key={o.id} to={`/sell/orders/${o.id}`}>
              <Thumb photo={o.lines[0]?.photo} />
              <span className="g"><span className="row sb"><b className="g who-name">{o.name}</b><span className="price">{ghs(o.totalMinor)}</span></span><span className="blk">{what(o)}</span><OrderStatus o={o} /></span>
            </Link>
          ))}</div>
        ) : <div><h1>{find ? "No match" : tab === "pack" ? "Everything is packed." : "Nothing here"}</h1><p className="lead">{find ? "Try the phone number, or the 6-letter order number." : EMPTY[tab]}</p></div>}
        {(more || page > 0) && <div className="row sb">{page > 0 ? <Link className="link" to={at(page - 1)}>Newer</Link> : <span />}{more && <Link className="link" to={at(page + 1)}>Older</Link>}</div>}
      </main>
    </>
  );
}
