import { sql } from "drizzle-orm";
import { ROLES, type Role } from "../../../server/staff/session.ts";
import { isId } from "../../../server/products/manage.ts";
import { appUrl } from "../../../server/config.ts";
import { send } from "../../../server/messages/send.ts";
import { people } from "../../../server/staff/desk.ts";
import { Act } from "~/components/act";
import { Sheet } from "~/components/sheet";
import { Bar, Field, Status } from "~/components/parts";
import { text } from "~/lib/form";
import { bad } from "~/lib/seller.server";
import { notFound } from "~/lib/shop.server";
import { only, perform, staff, type Done } from "~/lib/staff.server";
import type { Route } from "./+types/people";

export const loader = async ({ context }: Route.LoaderArgs) => people(only(context.get(staff), "owner").token);
export async function action({ request, context }: Route.ActionArgs) {
  const me = only(context.get(staff), "owner"), f = await request.formData(), id = f.get("item"), what = f.get("do");
  const roles = f.getAll("role").filter((r): r is Role => (ROLES as readonly unknown[]).includes(r)), list = sql`(select coalesce(array_agg(x::staff_role), '{}') from jsonb_array_elements_text(${JSON.stringify(what === "remove" ? [] : roles)}::jsonb) x)`;
  if (what === "invite" || what === "roles") { if (!roles.length) return bad<Done>({ problem: "Choose at least one role." }); }
  if (what === "invite") {
    const email = text(f, "email", 200).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return bad<Done>({ problem: "Check the email address." });
    const r = await perform(me, f, () => sql`select staff_invite(${email}, ${list})`);
    if ("ok" in r) await send({ channel: "email", to: email, subject: "Join the DwaLive team", text: `You have been invited to help run DwaLive. Sign in within 3 days with this email address: ${appUrl()}/staff/sign-in` }).catch((e) => console.error("invitation email failed:", e.message));
    return r;
  }
  if (!isId(id)) throw notFound("page");
  return perform(me, f, (why) => what === "uninvite" ? sql`select staff_uninvite(${id})` : what === "reset" ? sql`select staff_reset_second_factor(${id}, ${why})` : sql`select staff_set_roles(${id}, ${list}, ${why})`);
}
const ABOUT: Record<string, string> = { operations: "Opens and pauses shops, helps with orders", moderation: "Takes down banned items", support: "Answers buyers, asks for refunds", finance: "Approves refunds, sorts out payments", reporting: "Sees totals only" };
const Roles = ({ has = [] }: { has?: string[] }) => <fieldset className="roles"><legend>What can they do?</legend>{Object.entries(ABOUT).map(([r, about]) => <label className="tick-line" key={r}><input type="checkbox" name="role" value={r} defaultChecked={has.includes(r)} /><span><b className="cap1">{r}</b><br /><span className="soft">{about}</span></span></label>)}</fieldset>;
export default function People({ loaderData: { team, invites } }: Route.ComponentProps) {
  return (
    <>
      <Bar title="Team" />
      <main className="main">
        <div><h1>{team.length === 1 ? "Just you so far" : `${team.length} people`}</h1>{team.length === 1 && <p className="lead">You need one more person with finance. Nobody can approve a refund they asked for, or change a shop’s payout account alone.</p>}</div>
        <div className="list">{team.map((p) => <div className="row top" key={p.id}><div className="g"><b>{p.name}</b><div className="soft">{p.email}</div><span className="cap1">{p.roles.join(", ")}</span></div>{!p.roles.includes("owner") && <Sheet icon="dots-three" label={`More for ${p.name}`} title={p.name}>{() => <div className="choices"><Act link label="Change" title={`What can ${p.name} do?`} what="They’re signed out and sign in again." go="Save" values={{ do: "roles", item: p.id }}><Roles has={p.roles} /></Act><Act link label="Lost phone" title={`Did ${p.name} lose their phone?`} what="Call them first to be sure it’s them. They’ll set up their authenticator app again." go="Reset it" values={{ do: "reset", item: p.id }} /><Act link label="Remove" title={`Remove ${p.name}?`} what="They’re signed out at once and can’t get back in." values={{ do: "remove", item: p.id }} /></div>}</Sheet>}</div>)}</div>
        <Act label="Invite someone" title="Invite someone" what="They have 3 days to sign in with this email." go="Send the invitation" why={false} values={{ do: "invite" }}><Field label="Email" name="email" type="email" autoComplete="off" /><Roles /></Act>
        {invites.length > 0 && <section><h2>Invited</h2><div className="list">{invites.map((i) => <div className="row" key={i.id}><div className="g"><b>{i.email}</b><br /><span className="cap1 soft">{i.roles.join(", ")}</span></div>{i.late && <Status icon="clock">Ran out</Status>}<Act link label="Cancel" title={`Cancel the invitation to ${i.email}?`} go="Cancel it" why={false} values={{ do: "uninvite", item: i.id }} /></div>)}</div></section>}
      </main>
    </>
  );
}
