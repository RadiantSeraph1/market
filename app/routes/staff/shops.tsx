import { Link } from "react-router";
import { shops } from "../../../server/staff/desk.ts";
import { Icon } from "~/components/icon";
import { Filter } from "~/components/sheet";
import { Pager, asked } from "~/components/pager";
import { Bar, Status } from "~/components/parts";
import { only, staff } from "~/lib/staff.server";
import { when } from "~/lib/when";
import type { Route } from "./+types/shops";

const TABS = [["active", "Open"], ["waiting", "Waiting to open"], ["suspended", "Paused"], ["draft", "Not finished"], ["all", "All"]] as const;
export async function loader({ request, context }: Route.LoaderArgs) {
  const me = only(context.get(staff), "owner", "operations", "moderation", "support", "finance"), a = asked(request), show = TABS.find(([t]) => t === a.show)?.[0] ?? "active";
  return { show, find: a.find, page: a.page, ...(await shops(me.token, show, a.find, a.page)) };
}
export const ShopStatus = ({ s }: { s: { status: string; waiting: boolean } }) => s.waiting ? <Status kind="warn" icon="clock">Waiting to open</Status> : s.status === "active" ? <Status kind="ok" icon="check-circle">Open</Status> : s.status === "suspended" ? <Status kind="bad" icon="warning">Paused</Status> : <Status icon="clock">{s.status === "draft" ? "Not finished" : "Closed"}</Status>;
export default function Shops({ loaderData: { show, find, page, list, more } }: Route.ComponentProps) {
  return (
    <>
      <Bar title="Shops"><Filter title="Which shops?" find={find} findLabel="Shop name" options={TABS.map(([t, label]) => ({ to: `?show=${t}`, label, on: t === show }))} /></Bar>
      <main className="main">
        <div className="row sb"><h1>{find ? `“${find}”` : TABS.find(([t]) => t === show)![1]}</h1>{find && <Link className="link" to="/staff/shops">Clear</Link>}</div>
        {list.length ? <div className="list">{list.map((s) => <Link className="row" key={s.id} to={`/staff/shops/${s.id}`}><span className="g"><b>{s.name}</b><br /><span className="soft">{s.area}, {s.city}. Joined {when(s.at).split(",")[0]}</span></span><ShopStatus s={s} /><Icon name="caret-right" /></Link>)}</div> : <p className="lead">{find ? "No shop has that name." : "No shops here."}</p>}
        <Pager page={page} more={more} />
      </main>
    </>
  );
}
