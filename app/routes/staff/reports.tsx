import { sql } from "drizzle-orm";
import { Link } from "react-router";
import { isId } from "../../../server/products/manage.ts";
import { reports } from "../../../server/staff/desk.ts";
import { Act } from "~/components/act";
import { Pager, asked } from "~/components/pager";
import { Bar, Thumb } from "~/components/parts";
import { notFound } from "~/lib/shop.server";
import { only, perform, staff } from "~/lib/staff.server";
import { when } from "~/lib/when";
import type { Route } from "./+types/reports";

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = only(context.get(staff), "owner", "operations", "moderation", "support"), { page } = asked(request);
  return { page, can: me.can("owner", "moderation"), ...(await reports(me.token, page)) };
}
export async function action({ request, context }: Route.ActionArgs) {
  const f = await request.formData(), id = f.get("item");
  if (!isId(id)) throw notFound("page");
  return perform(context.get(staff), f, (why) => f.get("do") === "remove" ? sql`select staff_set_product(${id}, true, ${why})` : sql`select staff_close_report(${id}, ${why})`);
}
export default function Reports({ loaderData: { list, more, page, can } }: Route.ComponentProps) {
  return (
    <>
      <Bar title="Reports" />
      <main className="main">
        <h1>{list.length ? "Reported by buyers" : "No open reports."}</h1>
        <div className="list">{list.map((r) => (
          <div className="row top" key={r.id}><Thumb photo={r.photo} />
            <div className="g"><b>{r.title ?? r.shop}</b><div className="soft"><Link className="inline" to={`/staff/shops/${r.shop_id}`}>{r.shop}</Link>, {when(r.at)}</div><p><b>{r.reason}</b>{r.detail && <>. {r.detail}</>}</p>
              {can && <div className="row acts2">{r.product_id && r.status !== "removed_by_platform" && <Act label="Take it down" title={`Take down ${r.title}?`} what="It disappears from the shop at once, and we’ll text the seller." values={{ do: "remove", item: r.product_id }} />}<Act link label="Nothing wrong" title="Close this report?" what="The item stays on sale." go="Close it" values={{ do: "close", item: r.id }} /></div>}
            </div>
          </div>
        ))}</div>
        <Pager page={page} more={more} />
      </main>
    </>
  );
}
