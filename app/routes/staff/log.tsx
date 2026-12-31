import { log } from "../../../server/staff/desk.ts";
import { Find, Pager, asked } from "~/components/pager";
import { Bar } from "~/components/parts";
import { staff } from "~/lib/staff.server";
import { did, plain } from "~/lib/staff-words";
import { when } from "~/lib/when";
import type { Route } from "./+types/log";

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = context.get(staff), { find, page } = asked(request);
  return { find, page, all: me.can("owner"), ...(await log(me.token, find, page)) };
}
export default function Log({ loaderData: { list, more, page, find, all } }: Route.ComponentProps) {
  return (
    <>
      <Bar title="Record"><a className="link" href="/staff/log.csv" download>Export</a></Bar>
      <main className="main">
        <div><h1>{all ? "Everything staff have done" : "What you’ve done"}</h1><p className="lead">Nobody can change or delete this, including you.</p></div>
        <Find value={find} label="Person, shop or action" />
        <div className="list">{list.map((l) => <div className="row top" key={l.id}><div className="g"><b>{did(l.action)}</b>{l.shop && `, ${l.shop}`}<div className="soft">{l.who ?? "The server"} ({plain(l.role)})</div>{l.reason && <p>“{l.reason}”</p>}</div><time className="soft">{when(l.at)}</time></div>)}</div>
        {!list.length && <p>Nothing {find ? "matches" : "yet"}.</p>}
        <Pager page={page} more={more} />
      </main>
    </>
  );
}
