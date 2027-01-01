import { Form, Link } from "react-router";
import { isId, moveStock, productForEdit, stockHistory, type StockMove } from "../../../server/products/manage.ts";
import { Icon } from "~/components/icon";
import { Bar, Field, Send } from "~/components/parts";
import { text } from "~/lib/form";
import { bad, seller } from "~/lib/seller.server";
import { notFound } from "~/lib/shop.server";
import { ghs } from "~/money";
import type { Route } from "./+types/stock";

export async function loader({ params, context }: Route.LoaderArgs) {
  const { shop } = context.get(seller);
  const product = await productForEdit(shop.id, params.id);
  if (!product) throw notFound("page");
  return { product, history: await stockHistory(shop.id, params.id) };
}

const REASONS: Record<string, [StockMove, 1 | -1]> = { sold: ["offline_sale", -1], add: ["restock", 1], returned: ["return", 1], damaged: ["damage", -1], fewer: ["correction", -1], more: ["correction", 1] };
export async function action({ request, context }: Route.ActionArgs) {
  const { shop, user } = context.get(seller);
  const f = await request.formData();
  const why = REASONS[String(f.get("why"))], variant = f.get("variant"), n = Number(f.get("n") ?? 1);
  if (!why || !isId(variant) || !Number.isInteger(n) || n < 1 || n > 9999) return bad({ problem: "Type how many, from 1 upwards." });
  const problem = await moveStock(shop.id, user.id, variant, n * why[1], why[0], text(f, "note", 200) || null);
  return problem ? bad({ problem: "There aren’t that many free. One may be held for a buyer who is paying now." }) : null;
}

export const meta: Route.MetaFunction = ({ loaderData: d }) => [{ title: `Stock of ${d?.product.title ?? "product"}, DwaLive` }];

const WHAT: Record<string, string> = { initial: "First stock", restock: "Restocked", offline_sale: "Sold in person", correction: "Corrected", damage: "Damaged", return: "Returned", sale: "Sold on DwaLive", late_sale: "Sold on DwaLive, paid late" };
const when = (d: Date | string) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });

export default function Stock({ loaderData: { product: p, history }, actionData: a }: Route.ComponentProps) {
  const name = (v: { option1: string | null; option2: string | null }) => [v.option1, v.option2].filter(Boolean).join(", ");
  const moves = history.filter((h) => h.delta !== 0);
  return (
    <>
      <Bar title="Stock" back={`/sell/products/${p.id}`} />
      <main className="main">
        <div className="row end"><span className="th big">{p.photos[0] && <img src={`/media/${p.photos[0].key}`} alt="" />}</span><div className="g"><h1>{p.title}</h1><span className="price">{ghs(p.priceMinor)}</span></div></div>
        <p>Sold one in person? Tap minus so nobody buys it online too.</p>
        {a?.problem && <p className="e" role="alert">{a.problem}</p>}
        <div className="list">
          {p.variants.map((v) => {
            const words = name(v) || "In stock", free = v.onHand - v.held;
            return (
              <Form method="post" className="row" key={v.id}>
                <input type="hidden" name="variant" value={v.id} />
                <div className="g"><b className="size">{words}</b>{v.held > 0 && <div className="soft sm">{v.held} being paid for now</div>}</div>
                <button className="step" name="why" value="sold" disabled={free <= 0} aria-label={`Sold one in person: ${words}`}><Icon name="minus" /></button>
                <b className="many">{free}</b>
                <button className="step" name="why" value="add" aria-label={`Add one: ${words}`}><Icon name="plus" /></button>
              </Form>
            );
          })}
        </div>
        <details>
          <summary>Change by more than one</summary>
          <Form method="post" className="stack" key={history[0]?.id}>
            {p.variants.length > 1 ? <Field as="select" label="Which?" name="variant">{p.variants.map((v) => <option key={v.id} value={v.id}>{name(v)}</option>)}</Field> : <input type="hidden" name="variant" value={p.variants[0]?.id} />}
            <Field as="select" label="What happened?" name="why"><option value="add">New stock came in</option><option value="sold">Sold in person</option><option value="returned">A buyer returned it</option><option value="damaged">Damaged or lost</option><option value="fewer">I counted fewer</option><option value="more">I counted more</option></Field>
            <Field label="How many?" name="n" inputMode="numeric" pattern="[0-9]*" maxLength={4} required />
            <Field label="Note (optional)" name="note" maxLength={200} />
            <Send>Save</Send>
          </Form>
        </details>
        <section><h2>History</h2>
          {moves.length ? <ul className="history">{moves.map((h) => <li key={h.id}><span className="g">{WHAT[h.reason] ?? h.reason}{name(h) && `, ${name(h)}`}{h.note && <small>{h.note}</small>}</span><b>{h.delta > 0 ? `+${h.delta}` : h.delta}</b><time>{when(h.at)}</time></li>)}</ul> : <p className="soft">No changes yet. <Link className="inline" to={`/sell/products/${p.id}`}>Add stock</Link></p>}
        </section>
      </main>
    </>
  );
}
