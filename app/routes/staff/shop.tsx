import { sql } from "drizzle-orm";
import { showPhone } from "../../../server/auth/phone.ts";
import { isId } from "../../../server/products/manage.ts";
import { shop } from "../../../server/staff/desk.ts";
import { Act } from "~/components/act";
import { Bar, Field, Status, Thumb } from "~/components/parts";
import { text } from "~/lib/form";
import { notFound } from "~/lib/shop.server";
import { only, perform, staff } from "~/lib/staff.server";
import { ghs } from "~/money";
import { ShopStatus } from "./shops";
import type { Route } from "./+types/shop";

export async function loader({ params, context }: Route.LoaderArgs) {
  const me = only(context.get(staff), "owner", "operations", "moderation", "support", "finance"), s = isId(params.id) ? await shop(me.token, params.id) : null;
  if (!s) throw notFound("page");
  return { s: { ...s, phone: s.phone && showPhone(s.phone) }, can: { open: me.can("owner", "operations"), pause: me.can("owner", "operations", "moderation"), items: me.can("owner", "moderation"), ask: me.can("owner", "finance"), decide: me.can("owner") } };
}
export async function action({ params, request, context }: Route.ActionArgs) {
  const me = context.get(staff), f = await request.formData(), id = params.id, item = f.get("item");
  if (!isId(id)) throw notFound("page");
  return perform(me, f, (why) => {
    switch (f.get("do")) {
      case "open": return sql`select staff_review_shop(${id}, true, ${why})`;
      case "fix": return sql`select staff_review_shop(${id}, false, ${why})`;
      case "pause": return sql`select staff_set_shop(${id}, true, ${why})`;
      case "restore": return sql`select staff_set_shop(${id}, false, ${why})`;
      case "remove": case "put-back": if (isId(item)) return sql`select staff_set_product(${item}, ${f.get("do") === "remove"}, ${why})`; break;
      case "account": return sql`select staff_ask_account(${id}, ${text(f, "ref", 60)}, ${text(f, "last4", 4)}, ${why})`;
      case "account-yes": case "account-no": if (isId(item)) return sql`select staff_decide_account(${item}, ${f.get("do") === "account-yes"}, ${why})`;
    }
    throw notFound("page");
  });
}
export default function Shop({ loaderData: { s, can } }: Route.ComponentProps) {
  return (
    <>
      <Bar title={s.name} back="/staff/shops"><a className="link" href={`/s/${s.slug}`} target="_blank" rel="noreferrer">See the shop</a></Bar>
      <main className="main">
        <div className="row"><div className="g"><h1>{s.name}</h1><p className="soft">{s.area}, {s.city}{s.phone && `. ${s.phone}`}</p></div><ShopStatus s={s} /></div>
        {s.why && <div className="note warn"><b>Paused because</b><br />{s.why}</div>}
        {s.waiting && (
          <section className="note">
            <b>Before you open this shop</b><br />Do the social pages look real and match the shop? Is anything on the banned list? Are the photos their own? A confirmed phone number is not proof of who they are.
            {can.open && <div className="row acts2"><Act label="Open the shop" title={`Open ${s.name}?`} what="Buyers will be able to order straight away. We’ll text the seller." values={{ do: "open" }} why="Note for the record, if any" /><Act link label="Ask for changes" title="What needs changing?" what="The seller sees exactly what you write." why="What to change" values={{ do: "fix" }} /></div>}
          </section>
        )}
        <section><h2>Social pages</h2>{s.links.length ? <div className="list">{s.links.map((l) => <a className="row" key={l.network} href={/^https:\/\//.test(l.url) ? l.url : undefined} target="_blank" rel="noreferrer noopener"><span className="g"><b>{l.network}</b><br /><span className="soft">{l.url}</span></span></a>)}</div> : <p>They didn’t give any.</p>}</section>
        <section><h2>Delivery and rules</h2><p>{[s.pickup && `Pickup${s.places.length ? ` in ${s.places.map((p) => p.area).join(", ")}` : ""}`, s.later && "Arrange delivery later", s.paid && `Paid delivery to ${s.zones.map((z) => `${z.name} ${ghs(z.feeMinor)}`).join(", ")}`].filter(Boolean).join(". ") || "Nothing set."}</p><p><b>Returns:</b> {s.returns ?? "Not written yet."}</p></section>
        <section><h2>Where they’re paid</h2>
          {s.account ? <p>Paystack account ending <b>{s.account.last4}</b> ({s.account.environment === "test" ? "test" : "live"}).</p> : <p>Not connected, so buyers can’t pay yet.</p>}
          {s.request ? <div className="note warn"><b>{s.request.by} asked to {s.account ? "change this to" : "use"} the account ending {s.request.last4}</b><br />{s.request.reason}{can.decide && <div className="row acts2">{!(s.request.mine && s.account) && <Act label="Approve" title={`Pay ${s.name} into the account ending ${s.request.last4}?`} what="Call the seller on the number above first. We’ll text them about the change." values={{ do: "account-yes", item: s.request.id }} why="How did you check?" />}<Act link label="Say no" title="Turn this down?" values={{ do: "account-no", item: s.request.id }} /></div>}</div>
            : can.ask && <Act label={s.account ? "Change the account" : "Connect their account"} title="Where Paystack pays this shop" what="Add the seller’s account in Paystack first, then paste its code here. Never paste a bank or wallet number." go="Ask for approval" values={{ do: "account" }}><Field label="Paystack code" name="ref" placeholder="ACCT_..." autoComplete="off" maxLength={60} /><Field label="Last 4 digits" name="last4" inputMode="numeric" maxLength={4} autoComplete="off" /></Act>}
        </section>
        {s.products.length > 0 && <section><h2>Items</h2><div className="list">{s.products.map((p) => <div className="row" key={p.id}><Thumb photo={p.photo} /><div className="g"><b>{p.title}</b><div className="soft">{ghs(p.priceMinor)}</div>{p.status === "removed_by_platform" ? <Status kind="bad" icon="warning">Taken down</Status> : p.status !== "published" && <span className="soft">Not on sale</span>}</div>{can.items && (p.status === "removed_by_platform" ? <Act link label="Put back" title={`Put back ${p.title}?`} what="It goes back to the seller, not on sale. They choose when to sell it again." values={{ do: "put-back", item: p.id }} /> : <Act link label="Take down" title={`Take down ${p.title}?`} what="It disappears from the shop at once. We’ll text the seller. Orders already paid still go ahead." values={{ do: "remove", item: p.id }} />)}</div>)}</div></section>}
        {can.pause && (s.status === "active" ? <Act link label="Pause this shop" title={`Pause ${s.name}?`} what="Nobody can order from it until you restore it. The seller can still pack orders already paid, and sees your reason." why="Reason the seller will see" values={{ do: "pause" }} /> : s.status === "suspended" && <Act label="Open it again" title={`Open ${s.name} again?`} values={{ do: "restore" }} />)}
      </main>
    </>
  );
}
