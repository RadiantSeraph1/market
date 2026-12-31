import { useEffect, useState } from "react";
import { Form, Link, useSearchParams } from "react-router";
import { isId } from "../../../server/products/manage.ts";
import { markPacked, orderList, type Tab } from "../../../server/orders/manage.ts";
import { Bar, Send, Thumb } from "~/components/parts";
import { Filter } from "~/components/sheet";
import { bad, seller } from "~/lib/seller.server";
import { OrderStatus, what } from "~/lib/seller-words";
import { ghs } from "~/money";
import type { Route } from "./+types/orders";

const TABS: [Tab, string][] = [["pack", "To pack"], ["going", "On the way"], ["unpaid", "Not paid yet"], ["done", "Finished"], ["all", "All"]];
export async function loader({ request, context }: Route.LoaderArgs) {
  const u = new URL(request.url).searchParams, asked = u.get("show"), page = Math.max(0, Math.min(500, Number(u.get("page")) || 0));
  const tab = TABS.find(([t]) => t === asked)?.[0] ?? "pack", find = (u.get("find") ?? "").trim().slice(0, 40);
  return { tab, find, page, ...(await orderList(context.get(seller).shop.id, tab, find, page)) };
}
export async function action({ request, context }: Route.ActionArgs) {
  const { shop, user } = context.get(seller), ids = (await request.formData()).getAll("order").filter(isId).slice(0, 50);
  if (!ids.length) return bad({ packed: 0, left: 0 });
  const packed = await markPacked(shop.id, ids, user.id);
  return { packed, left: ids.length - packed };
}
export const meta = () => [{ title: "Orders, DwaLive" }];

const EMPTY: Record<Tab, string> = { pack: "Paid orders arrive here by themselves. You don’t need to accept them.", going: "Orders you’ve packed or sent show up here.", unpaid: "Nobody is paying right now.", done: "Delivered and refunded orders show up here.", all: "Your first paid order will show up here." };
type O = Route.ComponentProps["loaderData"]["orders"][number];
/** Ready to be marked packed: paid for, in stock, and nothing left to agree with the buyer. */
const canPack = (o: O) => !o.conflict && o.fulfilment === "not_started" && (o.payment === "paid" || o.payment === "partially_refunded");
const Body = ({ o }: { o: O }) => <><Thumb photo={o.lines[0]?.photo} /><span className="g"><span className="row sb"><b className="g who-name">{o.name}</b><span className="price">{ghs(o.totalMinor)}</span></span><span className="blk">{what(o)}</span><OrderStatus o={o} /></span></>;

export default function Orders({ loaderData: { tab, find, page, orders, more }, actionData: a }: Route.ComponentProps) {
  const [now] = useSearchParams(), [picked, pick] = useState<string[] | null>(null);
  const at = (p: number) => { const q = new URLSearchParams(now); q.set("page", String(p)); return `?${q}`; };
  useEffect(() => { if (a) pick(null); }, [a]);
  const ready = orders.filter(canPack), name = TABS.find(([t]) => t === tab)![1];
  return (
    <>
      <Bar title="Orders"><Link className="link" to="/sell/packing">Packing list</Link><Filter title="Which orders?" find={find} findLabel="Name, phone or order no." options={TABS.map(([t, label]) => ({ to: t === "pack" ? "/sell/orders" : `?show=${t}`, label, on: t === tab }))} /></Bar>
      <Form method="post" className="fill">
        <main className="main">
          {a && !picked && <p className="note ok" role="status">{a.packed ? `${a.packed} order${a.packed === 1 ? "" : "s"} marked packed.` : "Nothing was changed."}{a.left > 0 && ` ${a.left} had already changed, so check ${a.left === 1 ? "it" : "them"}.`}</p>}
          {orders.length > 0 && <div className="row sb"><h1>{find ? `“${find}”` : name}</h1>{find ? <Link className="link" to="/sell/orders">Clear</Link> : ready.length > 1 && <button type="button" className="link" onClick={() => pick(picked ? null : [])}>{picked ? "Cancel" : "Select"}</button>}</div>}
          {orders.length ? (
            <div className="list">{(picked ? ready : orders).map((o) => picked
              ? <label className="row" key={o.id}><input type="checkbox" name="order" value={o.id} checked={picked.includes(o.id)} onChange={(e) => pick(e.currentTarget.checked ? [...picked, o.id] : picked.filter((x) => x !== o.id))} /><Body o={o} /></label>
              : <Link className="row" key={o.id} to={`/sell/orders/${o.id}`}><Body o={o} /></Link>)}</div>
          ) : <div><h1>{find ? `Nothing matches “${find}”` : tab === "pack" ? "Everything is packed." : `${name}: nothing here`}</h1><p className="lead">{find ? <>Try the phone number, or the 6-letter order number. <Link className="inline" to="/sell/orders">Clear</Link></> : EMPTY[tab]}</p></div>}
          {!picked && (more || page > 0) && <div className="row sb">{page > 0 ? <Link className="link" to={at(page - 1)}>Newer</Link> : <span />}{more && <Link className="link" to={at(page + 1)}>Older</Link>}</div>}
        </main>
        {picked && <div className="foot"><button type="button" className="btn pale" onClick={() => pick(picked.length === ready.length ? [] : ready.map((o) => o.id))}>{picked.length === ready.length ? "None" : "All"}</button><Send disabled={!picked.length}>{picked.length ? `Mark ${picked.length} packed` : "Mark packed"}</Send></div>}
      </Form>
    </>
  );
}
