import { sql } from "drizzle-orm";
import { Link } from "react-router";
import { isId } from "../../../server/products/manage.ts";
import { accountRequests, cases, refunds } from "../../../server/staff/desk.ts";
import { Act } from "~/components/act";
import { Icon } from "~/components/icon";
import { Bar } from "~/components/parts";
import { notFound } from "~/lib/shop.server";
import { only, perform, staff } from "~/lib/staff.server";
import { CASE, REFUND } from "~/lib/staff-words";
import { when } from "~/lib/when";
import { ghs } from "~/money";
import type { Route } from "./+types/money";

export async function loader({ context }: Route.LoaderArgs) {
  const me = only(context.get(staff), "owner", "operations", "support", "finance"), [r, c, a] = await Promise.all([refunds(me.token), cases(me.token), accountRequests(me.token)]);
  return { r, c, a, can: me.can("owner", "finance") };
}
export async function action({ request, context }: Route.ActionArgs) {
  const f = await request.formData(), id = f.get("item"), what = f.get("do");
  if (!isId(id)) throw notFound("page");
  return perform(context.get(staff), f, (why) => what === "again" ? sql`select staff_resend_refund(${id}, ${why})` : what === "case" ? sql`select staff_resolve_case(${id}, ${why})` : sql`select staff_decide_refund(${id}, ${what === "yes"}, ${why})`);
}
export default function Money({ loaderData: { r, c, a, can } }: Route.ComponentProps) {
  return (
    <>
      <Bar title="Refunds" />
      <main className="main">
        <h1>{r.length || c.length || a.length ? "Money that needs a person" : "Nothing to decide."}</h1>
        {r.length > 0 && <section><h2>Refunds</h2><div className="list">{r.map((x) => (
          <div className="row top" key={x.id}><div className="g"><b>{ghs(Number(x.amount))}</b> to the buyer of <Link className="inline" to={`/staff/orders/${x.order_id}`}>{x.number}</Link><div className="soft">{x.shop}. Asked by {x.by ?? "the seller or DwaLive"}, {when(x.at)}</div><p>{x.reason}</p>
            {x.status === "needs_attention" && <div className="note warn"><b>{REFUND[x.status]}</b><br />{x.error ?? "Paystack is waiting for the buyer’s details."}</div>}
            {x.status === "requested" ? can && (x.mine ? <p className="soft">You asked for this one, so someone else approves it.</p> : <div className="row acts2"><Act label="Approve" title={`Send ${ghs(Number(x.amount))} back?`} what={<>It goes to the buyer of order {x.number}, out of what {x.shop} is due. You can’t undo it.</>} go={`Send ${ghs(Number(x.amount))}`} values={{ do: "yes", item: x.id }} /><Act link label="Turn down" title="Turn this refund down?" values={{ do: "no", item: x.id }} /></div>)
              : x.status === "needs_attention" && !x.sent ? can && <Act label="Send it again" title="Is it missing in Paystack?" what="Look for this refund in Paystack first. If it’s already there, sending again could pay the buyer twice." go="It’s not there, send again" why="What did you see in Paystack?" values={{ do: "again", item: x.id }} /> : x.status !== "needs_attention" && <span className="soft">{REFUND[x.status]}</span>}
          </div></div>
        ))}</div></section>}
        {a.length > 0 && <section><h2>Payout accounts to approve</h2><div className="list">{a.map((x) => <Link className="row" key={x.shop_id} to={`/staff/shops/${x.shop_id}`}><span className="g"><b>{x.shop}</b><br /><span className="soft">Account ending {x.last4}</span></span><Icon name="caret-right" /></Link>)}</div></section>}
        {c.length > 0 && <section><h2>Payment problems</h2><div className="list">{c.map((x) => <div className="row top" key={x.id}><div className="g"><b>{CASE[x.kind]?.[0] ?? x.kind}</b><div className="soft">{x.shop}{x.order_id && <>, order <Link className="inline" to={`/staff/orders/${x.order_id}`}>{x.number}</Link></>}. {when(x.at)}</div><p>{CASE[x.kind]?.[1]}</p>{can && <Act link label="Mark as sorted" title="Is this sorted out?" what="This only closes the problem. It doesn’t move any money." go="Mark as sorted" why="What did you do?" values={{ do: "case", item: x.id }} />}</div></div>)}</div></section>}
      </main>
    </>
  );
}
