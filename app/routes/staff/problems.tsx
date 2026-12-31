import { Link } from "react-router";
import { troubles } from "../../../server/staff/desk.ts";
import { Pager, asked } from "~/components/pager";
import { Bar, Status } from "~/components/parts";
import { only, staff } from "~/lib/staff.server";
import { when } from "~/lib/when";
import type { Route } from "./+types/problems";

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = only(context.get(staff), "owner", "operations", "support", "finance"), { page, show } = asked(request);
  return { page, closed: show === "closed", ...(await troubles(me.token, show === "closed", page)) };
}
const AT: Record<string, string> = { waiting_seller: "Waiting for the seller", waiting_buyer: "Waiting for the buyer", escalated: "With DwaLive", resolved: "Closed" };
export default function Problems({ loaderData: { list, more, page, closed } }: Route.ComponentProps) {
  return (
    <>
      <Bar title="Problems" />
      <nav className="tabs" aria-label="Which problems"><Link to="/staff/problems" aria-current={closed ? undefined : "page"}>Open</Link><Link to="?show=closed" aria-current={closed ? "page" : undefined}>Closed</Link></nav>
      <main className="main">
        {list.length ? <div className="list">{list.map((d) => <Link className="row" key={d.id} to={`/staff/problems/${d.id}`}><span className="g"><b>{d.reason}</b><br /><span className="soft">{d.shop}, order {d.number}. {when(d.at)}</span></span>{d.late ? <Status kind="bad" icon="clock">Seller hasn’t answered</Status> : <Status icon="chat-circle">{AT[d.status] ?? d.status}</Status>}</Link>)}</div> : <h1>{closed ? "None closed yet." : "No open problems."}</h1>}
        <Pager page={page} more={more} />
      </main>
    </>
  );
}
