import { Link } from "react-router";
import { totals } from "../../../server/staff/desk.ts";
import { Bar } from "~/components/parts";
import { only, staff } from "~/lib/staff.server";
import { ghs } from "~/money";
import type { Route } from "./+types/numbers";

const step = (m: string, by: number) => { const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + by); return d.toISOString().slice(0, 7); };
export async function loader({ request, context }: Route.LoaderArgs) {
  const me = only(context.get(staff), "owner", "operations", "moderation", "finance", "reporting"), now = new Date().toISOString().slice(0, 7), want = new URL(request.url).searchParams.get("month") ?? "", month = /^20\d\d-(0[1-9]|1[0-2])$/.test(want) && want <= now ? want : now;
  return { month, before: step(month, -1), after: month < now ? step(month, 1) : null, list: await totals(me.token, month) };
}
export default function Numbers({ loaderData: { month, before, after, list } }: Route.ComponentProps) {
  const sum = (k: "orders" | "goods" | "delivery" | "providerFees" | "platformFees" | "refunds") => list.reduce((n, r) => n + r[k], 0);
  return (
    <>
      <Bar title="Numbers"><a className="link" href={`/staff/numbers.csv?month=${month}`} download>Export</a></Bar>
      <main className="main wide">
        <div className="row"><h1 className="g">{new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</h1><Link className="link" to={`?month=${before}`}>Before</Link>{after && <Link className="link" to={`?month=${after}`}>After</Link>}</div>
        {list.length ? (
          <div className="scroll"><table><thead><tr><th>Shop</th><th>Orders</th><th>Items</th><th>Delivery</th><th>Paystack fees</th><th>Refunded</th><th>DwaLive income</th></tr></thead>
            <tbody>{list.map((r) => <tr key={r.id}><td>{r.shop}</td><td>{r.orders}</td><td>{ghs(r.goods)}</td><td>{ghs(r.delivery)}</td><td>{ghs(r.providerFees)}</td><td>{ghs(r.refunds)}</td><td>{ghs(r.platformFees)}</td></tr>)}</tbody>
            <tfoot><tr><td>All shops</td><td>{sum("orders")}</td><td>{ghs(sum("goods"))}</td><td>{ghs(sum("delivery"))}</td><td>{ghs(sum("providerFees"))}</td><td>{ghs(sum("refunds"))}</td><td>{ghs(sum("platformFees"))}</td></tr></tfoot></table></div>
        ) : <p className="lead">No sales in this month.</p>}
      </main>
    </>
  );
}
