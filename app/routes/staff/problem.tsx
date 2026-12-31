import { sql } from "drizzle-orm";
import { Form, Link } from "react-router";
import { isId } from "../../../server/products/manage.ts";
import { trouble } from "../../../server/staff/desk.ts";
import { Act } from "~/components/act";
import { Bar, Field, Send } from "~/components/parts";
import { Talk } from "~/components/talk";
import { text } from "~/lib/form";
import { bad } from "~/lib/seller.server";
import { notFound } from "~/lib/shop.server";
import { only, perform, staff, type Done } from "~/lib/staff.server";
import type { Route } from "./+types/problem";

export async function loader({ params, context }: Route.LoaderArgs) {
  const me = only(context.get(staff), "owner", "operations", "support", "finance"), d = isId(params.id) ? await trouble(me.token, params.id) : null;
  if (!d) throw notFound("page");
  return { d, can: me.can("owner", "operations", "support") };
}
export async function action({ params, request, context }: Route.ActionArgs) {
  const f = await request.formData(), body = text(f, "body", 1000), what = f.get("do");
  if (!isId(params.id)) throw notFound("page");
  if (what !== "close" && body.length < 2) return bad<Done>({ problem: "Write something first." });
  return perform(context.get(staff), f, (why) => what === "close" ? sql`select staff_answer_dispute(${params.id}, '', false, ${why})` : sql`select staff_answer_dispute(${params.id}, ${body}, ${what === "note"}, null)`);
}
export default function Problem({ loaderData: { d, can }, actionData: a }: Route.ComponentProps) {
  return (
    <>
      <Bar title={d.reason} back="/staff/problems"><Link className="link" to={`/staff/orders/${d.order_id}`}>Order {d.number}</Link></Bar>
      <main className="main">
        <div><h1>{d.reason}</h1><p className="soft">{d.shop}, order {d.number}</p></div>
        <Talk messages={d.messages} me="staff" names={{ buyer: "Buyer", seller: d.shop, staff: "DwaLive" }} />
        {!d.open && <div className="note ok"><b>Closed</b><br />{d.outcome}</div>}
        {d.open && can && (
          <>
            <Form method="post" className="stack" key={d.messages.length}><Field as="textarea" label="Your answer" name="body" rows={3} maxLength={1000} error={a?.problem} hint="The buyer and the seller both see it." /><div className="row acts2"><Send name="do" value="say">Send</Send><Send className="link" name="do" value="note">Save as a private note</Send></div></Form>
            <Act link label="Close this problem" title="How did it end?" what="The buyer and the seller both see this." why="Outcome" go="Close it" values={{ do: "close" }} />
          </>
        )}
      </main>
    </>
  );
}
