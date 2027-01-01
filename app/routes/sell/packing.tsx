import { Form, Link } from "react-router";
import { showPhone } from "../../../server/auth/phone.ts";
import { moveOrder, toPack } from "../../../server/orders/manage.ts";
import { isId } from "../../../server/products/manage.ts";
import { Icon } from "~/components/icon";
import { Bar, Send, Thumb } from "~/components/parts";
import { bad, seller } from "~/lib/seller.server";
import { METHOD } from "~/lib/seller-words";
import type { Route } from "./+types/packing";

export async function loader({ request, context }: Route.LoaderArgs) {
  const live = new URL(request.url).searchParams.get("live");
  return { orders: (await toPack(context.get(seller).shop.id, isId(live) ? live : undefined)).map((o) => ({ ...o, shown: showPhone(o.phone) })) };
}
export async function action({ request, context }: Route.ActionArgs) {
  const { shop, user } = context.get(seller), f = await request.formData(), id = f.get("order");
  if (!isId(id)) return bad({ problem: "Try again." });
  const problem = await moveOrder(shop.id, id, f.get("to") === "packed" ? "packed" : "ready_for_pickup", user.id);
  return problem ? bad({ problem: "Someone already changed that order." }) : null;
}
export const meta = () => [{ title: "Packing list, DwaLive" }];

const GROUPS = [["delivery_paid", "Delivery already paid", "packed"], ["arrange_later", "Delivery still to arrange", null], ["pickup", "Buyer picks up", "ready_for_pickup"]] as const;
export default function Packing({ loaderData: { orders }, actionData: a }: Route.ComponentProps) {
  return (
    <>
      <Bar title="Packing list" back="/sell/orders">{orders.length > 0 && <a className="link" href="/sell/orders.csv" download>Export</a>}</Bar>
      <main className="main">
        {a?.problem && <p className="e" role="alert">{a.problem}</p>}
        {!orders.length && <div><h1>All packed.</h1><p className="lead">New paid orders will show up here.</p></div>}
        {GROUPS.map(([m, title, to]) => {
          const mine = orders.filter((o) => o.method === m);
          return mine.length > 0 && (
            <section key={m}><h2 className="row">{<Icon name={METHOD[m][0]} />}{title}</h2>
              <div className="list pack">{mine.map((o) => (
                <article key={o.id}>
                  {o.lines.map((l, i) => <div className="row" key={i}><Thumb photo={l.photo} small /><div className="g">{l.code && <span className="sign chip">{l.code}</span>}<span className="name">{l.title}{l.option && `, ${l.option}`}</span></div><b className="many">×{l.qty}</b></div>)}
                  <div className="row"><div className="g"><Link className="inline" to={`/sell/orders/${o.id}`}>{o.name}</Link>, {o.shown}<div className="soft">{o.number}{m === "delivery_paid" && `. ${o.place.area}, ${o.place.address}`}</div></div>
                    {to ? <Form method="post" className="no-print"><input type="hidden" name="order" value={o.id} /><Send className="btn small" name="to" value={to}><Icon name="check" />Packed</Send></Form> : <Link className="btn small no-print" to={`/sell/orders/${o.id}`}>Arrange</Link>}
                  </div>
                </article>
              ))}</div>
            </section>
          );
        })}
        {orders.length > 0 && <button type="button" className="link no-print" onClick={() => print()}>Print this list</button>}
      </main>
    </>
  );
}
