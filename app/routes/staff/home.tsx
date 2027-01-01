import { Link } from "react-router";
import { todo, totals } from "../../../server/staff/desk.ts";
import { Icon } from "~/components/icon";
import { Bar } from "~/components/parts";
import { staff } from "~/lib/staff.server";
import { ghs } from "~/money";
import type { Route } from "./+types/home";

export async function loader({ context }: Route.LoaderArgs) {
  const me = context.get(staff), month = new Date().toISOString().slice(0, 7);
  const list = me.can("owner", "operations", "moderation", "finance", "reporting") ? await totals(me.token, month) : null;
  const sum = (k: "goods" | "delivery" | "platformFees" | "refunds" | "orders") => list!.reduce((n, r) => n + r[k], 0);
  return { t: await todo(me.token), month: new Date().toLocaleDateString("en-GB", { month: "long", timeZone: "Africa/Accra" }), sales: list && { sold: sum("goods") + sum("delivery"), ours: sum("platformFees"), back: sum("refunds"), orders: sum("orders"), shops: list.length },
    can: { shops: me.can("owner", "operations"), reports: me.can("owner", "moderation"), money: me.can("owner", "finance"), help: me.can("owner", "operations", "support") } };
}
const n = (x: number, one: string, many = `${one}s`) => `${x} ${x === 1 ? one : many}`;
export default function Home({ loaderData: { t, month, sales, can } }: Route.ComponentProps) {
  const jobs = [
    can.money && t.refunds > 0 && [n(t.refunds, "refund"), "to decide or check", "/staff/money"],
    can.money && t.cases > 0 && [n(t.cases, "payment problem"), "still open", "/staff/money"],
    can.money && t.accounts > 0 && [n(t.accounts, "payout account"), "to approve", "/staff/money"],
    can.help && t.disputes > 0 && [n(t.disputes, "buyer problem"), "open", "/staff/problems"],
    can.reports && t.reports > 0 && [n(t.reports, "reported item"), "to look at", "/staff/reports"],
    can.shops && t.openings > 0 && [n(t.openings, "shop"), "waiting to open", "/staff/shops?show=waiting"],
  ].filter(Boolean) as [string, string, string][];
  return (
    <>
      <Bar title="Overview" />
      <main className="main">
        <h1 className="say">{jobs.length ? `${jobs[0]![0]} ${jobs[0]![1]}${jobs.length > 1 ? `, and ${n(jobs.length - 1, "other thing")}.` : "."}` : "Nothing is waiting for you."}</h1>
        {(t.stuck_messages > 0 || t.stuck_payments > 0) && <div className="note warn"><b>Something isn’t working</b>{t.stuck_payments > 0 && <><br />{n(t.stuck_payments, "payment message")} couldn’t be checked with Paystack.</>}{t.stuck_messages > 0 && <><br />{n(t.stuck_messages, "text")} couldn’t be sent this week.</>}</div>}
        {jobs.length > 0 && <div className="list">{jobs.map(([a, b, to]) => <Link className="row" key={a} to={to}><span className="g"><b>{a}</b> {b}</span><Icon name="caret-right" /></Link>)}</div>}
        {sales && <section><h2>{month} so far</h2><dl className="sum"><div><dt>Sold by {n(sales.shops, "shop")}, {n(sales.orders, "order")}</dt><dd>{ghs(sales.sold)}</dd></div><div><dt>Refunded</dt><dd>{ghs(sales.back)}</dd></div><div className="total"><dt>DwaLive’s own income</dt><dd>{ghs(sales.ours)}</dd></div></dl><p className="soft">What shops sell is their money, not DwaLive’s.</p></section>}
      </main>
    </>
  );
}
