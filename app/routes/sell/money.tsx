import { Link } from "react-router";
import { money } from "../../../server/orders/manage.ts";
import { shopSettings } from "../../../server/shops/manage.ts";
import { Bar } from "~/components/parts";
import { seller } from "~/lib/seller.server";
import { ghs } from "~/money";
import type { Route } from "./+types/money";

export async function loader({ context }: Route.LoaderArgs) {
  const { id } = context.get(seller).shop;
  const [m, s] = await Promise.all([money(id), shopSettings(id)]);
  return { m, buyerPays: s.shop.buyerPaysFee, month: new Date().toLocaleDateString("en-GB", { month: "long", timeZone: "Africa/Accra" }) };
}
export const meta = () => [{ title: "Money, DwaLive" }];
const minus = (n: number) => (n < 0 ? `− ${ghs(-n)}` : ghs(n));

export default function Money({ loaderData: { m, buyerPays, month } }: Route.ComponentProps) {
  const net = m.goods + m.delivery + m.buyerFee + m.fees + m.refunds + m.other;
  return (
    <>
      <Bar title="Money" />
      <main className="main">
        <div><h1 className="say">{minus(net)}<br />earned in {month}.</h1><p className="lead">Paystack pays you directly, normally the next working day. DwaLive never holds your money.</p></div>
        <dl className="sum">
          <div><dt>Items sold</dt><dd>{ghs(m.goods)}</dd></div>
          <div><dt>Delivery collected</dt><dd>{ghs(m.delivery)}</dd></div>
          {m.buyerFee > 0 && <div><dt>Fees buyers added</dt><dd>{ghs(m.buyerFee)}</dd></div>}
          <div><dt>Paystack’s fees</dt><dd>{minus(m.fees)}</dd></div>
          {m.refunds !== 0 && <div><dt>Refunded</dt><dd>{minus(m.refunds)}</dd></div>}
          {m.other !== 0 && <div><dt>Corrections</dt><dd>{minus(m.other)}</dd></div>}
          <div className="total"><dt>Yours</dt><dd>{minus(net)}</dd></div>
        </dl>
        <section><h2>Paid out to you</h2>
          {m.account?.last4 && <p>To your account ending {m.account.last4}.</p>}
          {m.settled.length ? <ul className="history">{m.settled.map((s, i) => <li key={i}><span className="g">{ghs(s.netMinor)}<small>{s.status}</small></span><time>{s.on}</time></li>)}</ul> : <p className="soft">Payouts will be listed here once Paystack starts paying you.</p>}
        </section>
        <section><h2>Paystack’s fee</h2><p>{buyerPays ? "Your buyers pay it. They see it before they pay." : "You pay it: GHS 1.95 on every GHS 100."} <Link className="inline" to="/sell/policies">Change this</Link></p></section>
      </main>
    </>
  );
}
