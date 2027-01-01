import { Link } from "react-router";
import { liveList } from "../../../server/live/manage.ts";
import { Icon } from "~/components/icon";
import { Bar, Status } from "~/components/parts";
import { seller } from "~/lib/seller.server";
import type { Route } from "./+types/lives";

export const loader = async ({ context }: Route.LoaderArgs) => ({ lives: await liveList(context.get(seller).shop.id) });
export const meta = () => [{ title: "Live sales, DwaLive" }];

export const liveStatus = (s: string) =>
  s === "live" ? <Status kind="live" icon="broadcast">On now</Status> : s === "published" ? <Status kind="ok" icon="check">Ready</Status> : s === "ended" ? <Status icon="check">Ended</Status> : s === "archived" ? <Status icon="x">Off sale</Status> : <Status icon="clock">Draft</Status>;

export default function Lives({ loaderData: { lives } }: Route.ComponentProps) {
  return (
    <>
      <Bar title="Live sales">{lives.length > 0 && <Link className="link add" to="/sell/live/new"><Icon name="plus" /><span>Set up a new live</span></Link>}</Bar>
      <main className="main">
        {!lives.length && <div><h1>Give each item a code</h1><p className="lead">Pick what you’ll show and each item gets a code: D01, D02, D03. On TikTok you say the code, and buyers type it here to buy.</p></div>}
        {!lives.length && <Link className="btn" to="/sell/live/new">Set up a new live</Link>}
        {lives.map((l) => (
          <Link className="strip full" key={l.id} to={l.status === "draft" ? `/sell/live/${l.id}/edit` : `/sell/live/${l.id}`}>
            <span className="shots">{l.photos.map((p, i) => <span key={i}>{p && <img src={`/media/small/${p}`} alt="" loading="lazy" />}</span>)}</span>
            <span className="row"><span className="g"><b>{l.title}</b><span className="soft">{l.count} item{l.count === 1 ? "" : "s"}{l.status === "ended" ? ", codes still work" : ""}</span></span>{liveStatus(l.status)}</span>
          </Link>
        ))}
        {lives.length > 0 && <div className="note"><b>You don’t need this screen while you stream</b><br />Say the code and show the item. Buyers do the rest.</div>}
      </main>
    </>
  );
}
