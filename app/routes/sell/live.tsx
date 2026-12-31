import { useEffect, useRef } from "react";
import { Form, Link, useFetcher, useRevalidator } from "react-router";
import { appUrl } from "../../../server/config.ts";
import { getLive, setLive, showItem, type Live, type Problem } from "../../../server/live/manage.ts";
import { isId } from "../../../server/products/manage.ts";
import { Icon } from "~/components/icon";
import { Bar, Send, Thumb } from "~/components/parts";
import { Photo } from "~/components/photo";
import { Share } from "~/components/share";
import { bad, seller } from "~/lib/seller.server";
import { notFound } from "~/lib/shop.server";
import { ghs } from "~/money";
import { liveStatus } from "./lives";
import type { Route } from "./+types/live";

export async function loader({ params, context }: Route.LoaderArgs) {
  const { shop } = context.get(seller);
  const live = await getLive(shop.id, params.id);
  if (!live) throw notFound("page");
  return { live, open: shop.status === "active", url: `${appUrl()}/s/${shop.slug}` };
}
const WORDS: Partial<Record<Problem, string>> = { EMPTY: "Put at least one item on sale first.", OTHER_LIVE: "Another live is still on. End that one first.", NOT_LIVE: "This live has ended.", GONE: "That item is no longer in this live." };
export async function action({ params, request, context }: Route.ActionArgs) {
  const shopId = context.get(seller).shop.id, f = await request.formData(), what = f.get("do");
  if (!isId(params.id)) throw notFound("page");
  const item = f.get("item");
  const problem = what === "show" ? (isId(item) ? await showItem(shopId, params.id, item) : "GONE")
    : what === "start" ? await setLive(shopId, params.id, "live") : what === "end" ? await setLive(shopId, params.id, "ended") : what === "archive" ? await setLive(shopId, params.id, "archived") : "GONE";
  return problem ? bad({ problem: WORDS[problem] ?? "That didn’t work. Try again." }) : null;
}
export const meta: Route.MetaFunction = ({ loaderData: d }) => [{ title: `${d?.live.title ?? "Live"}, DwaLive` }];

export default function LivePage({ loaderData: { live, open, url }, actionData: a }: Route.ComponentProps) {
  if (live.status === "live") return <Helper live={live} />;
  const ready = live.status === "published";
  return (
    <>
      <Bar title={live.title} back="/sell/live">{liveStatus(live.status)}</Bar>
      <main className="main">
        {a?.problem && <p className="e" role="alert">{a.problem}</p>}
        {ready ? (
          <>
            <div><h1>Your codes are ready.</h1><p className="lead">{open ? "Buyers can use them now. Put your shop link in your TikTok bio, and say it on the live." : "Buyers can use them once DwaLive opens your shop."}</p><p className="biglink">{url.replace(/^https?:\/\//, "")}</p></div>
            <div className="pairbtn"><Form method="post"><Send name="do" value="start">I’m going live now</Send></Form><Link className="btn pale" to={`/sell/live/${live.id}/sheet`}>Code sheet</Link></div>
            <div className="note">“Going live” puts the item you’re showing at the top of your shop. It’s optional: the codes work without it.</div>
          </>
        ) : (
          <>
            {live.orders > 0 ? <div className="field full"><span className="sign">{live.orders}</span><h1>paid order{live.orders === 1 ? "" : "s"}<br />{ghs(live.soldMinor)} in item sales</h1></div> : <div><h1>No paid orders from this live yet.</h1></div>}
            {live.orders > 0 && <Link className="btn" to={`/sell/packing?live=${live.id}`}>Start packing</Link>}
            {live.pending > 0 && <p>{live.pending} buyer{live.pending === 1 ? " is" : "s are"} still paying.</p>}
            {live.status === "ended" && <p className="note ok"><b>Still selling</b><br />Buyers watching the replay can use the same codes.</p>}
          </>
        )}
        <section>
          <div className="row"><h2 className="g">{ready ? "What you’ll show" : "What’s left"}</h2><Link className="link" to={`/sell/live/${live.id}/edit`}>Change items</Link></div>
          <div className="list">{live.items.map((i) => <div className="row" key={i.id}><Thumb photo={i.photo} small /><span className="g"><span className="sign chip">{i.code}</span><span className="name">{i.title}</span></span><b className="many">{i.left > 0 ? i.left : "None"}</b></div>)}</div>
        </section>
        {open && live.status !== "archived" && <Share url={`${url}/live/${live.id}`} title={live.title} label="Share these items" />}
        {!ready && <Form method="post" className="acts">{live.status === "ended" ? <><Send className="link" name="do" value="start">Go live again with these codes</Send><Send className="link" name="do" value="archive">Stop these codes working</Send></> : <Send className="link" name="do" value="end">Make these codes work again</Send>}</Form>}
      </main>
    </>
  );
}

function Helper({ live }: { live: Live }) {
  const show = useFetcher<{ problem: string } | null>();
  const { revalidate } = useRevalidator();
  const end = useRef<HTMLDialogElement>(null);
  // Stock and paid counts, while this screen is open and in view.
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === "visible") void revalidate(); }, 5000); return () => clearInterval(t); }, [revalidate]);
  // Keep a spare phone from going dark on its stand.
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    const hold = () => { if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").then((l) => { lock = l; }, () => {}); };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => { document.removeEventListener("visibilitychange", hold); void lock?.release(); };
  }, []);
  const at = show.formData?.get("item") ?? live.spotlight;
  const n = Math.max(0, live.items.findIndex((i) => i.id === at)), now = live.items[n]!;
  const next = live.items[(n + 1) % live.items.length]!, prev = live.items[(n - 1 + live.items.length) % live.items.length]!;
  return (
    <>
      <Bar title="Buyers see this now" back="/sell/live"><button type="button" className="link" onClick={() => end.current!.showModal()}>End live</button></Bar>
      <main className="main helper">
        <section className="hero full" key={now.id}>
          <Photo photo={now.photo ? { key: now.photo, alt: "" } : null} shade eager decorative />
          <div className="cap"><span className="sign">{now.code}</span><span className="row"><span className="g">{now.title}</span><span className="price">{ghs(now.priceMinor)}</span></span></div>
        </section>
        {show.data?.problem && <p className="e" role="alert">{show.data.problem}</p>}
        <div className="cells"><div><b>{Math.max(0, now.left)}</b>left</div><div><b>{now.held}</b>paying now</div><div><b>{now.paid}</b>paid</div></div>
        {now.options.length > 0 && <p className="soft">{now.options.map((o) => `${o.name}: ${o.left > 0 ? o.left : "none"}`).join(", ")}</p>}
        <details><summary>Jump to another item</summary><div className="list">{live.items.map((i) => <button type="button" className="row jump" key={i.id} aria-current={i.id === now.id || undefined} onClick={() => show.submit({ do: "show", item: i.id }, { method: "post" })}><Thumb photo={i.photo} small /><span className="g"><span className="sign chip">{i.code}</span><span className="name">{i.title}</span></span><span className="soft">{i.left > 0 ? `${i.left} left` : "Sold out"}</span></button>)}</div></details>
      </main>
      <show.Form method="post" className="foot">
        <input type="hidden" name="do" value="show" />
        <button className="btn pale sq" name="item" value={prev.id} aria-label={`Back to ${prev.code}`}><Icon name="arrow-left" /></button>
        <button className="btn shownext" name="item" value={next.id}><Thumb photo={next.photo} small /><span className="g">Show next product<small>{next.code}, {next.title}</small></span></button>
      </show.Form>
      <dialog ref={end} className="up" onClick={(e) => { if (e.target === end.current) end.current.close(); }}>
        <Form method="post" onSubmit={() => end.current!.close()}>
          <h2>End this live?</h2><p>The item at the top of your shop goes away. The codes keep working for people watching the replay.</p>
          <div className="two"><button type="button" className="btn pale" onClick={() => end.current!.close()}>Keep going</button><button className="btn" name="do" value="end">End live</button></div>
        </Form>
      </dialog>
    </>
  );
}
