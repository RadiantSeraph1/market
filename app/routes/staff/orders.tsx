import { Link } from "react-router";
import { ghanaPhone } from "../../../server/auth/phone.ts";
import { orders } from "../../../server/staff/desk.ts";
import { Find, Pager, asked } from "~/components/pager";
import { Bar } from "~/components/parts";
import { only, staff } from "~/lib/staff.server";
import { state } from "~/lib/staff-words";
import { when } from "~/lib/when";
import { ghs } from "~/money";
import type { Route } from "./+types/orders";

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = only(context.get(staff), "owner", "operations", "support", "finance"), { find, page } = asked(request);
  return { find, page, ...(await orders(me.token, ghanaPhone(find) ?? find, page)) };
}
export default function Orders({ loaderData: { find, page, list, more } }: Route.ComponentProps) {
  return (
    <>
      <Bar title="Orders" />
      <main className="main">
        <Find value={find} label="Order number, phone or payment reference" />
        {list.length ? <div className="list">{list.map((o) => <Link className="row" key={o.id} to={`/staff/orders/${o.id}`}><span className="g"><b>{o.number}</b> {o.shop}<br /><span className="soft">{state(o)}. {when(o.at)}</span></span><span className="price">{ghs(Number(o.total))}</span></Link>)}</div> : <p className="lead">{find ? "No order matches. Type the whole number." : "No orders yet."}</p>}
        <Pager page={page} more={more} />
      </main>
    </>
  );
}
