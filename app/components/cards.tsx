import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { Row } from "../../server/orders/manage.ts";
import { hoursLeft, OrderStatus, what } from "~/lib/seller-words";
import { ghs } from "~/money";
import { Photo } from "./photo";

/** Photo cards to swipe, with names underneath that follow along. */
export function Cards({ orders, now }: { orders: Row[]; now: string }) {
  const track = useRef<HTMLDivElement>(null), names = useRef<HTMLDivElement>(null);
  const [at, set] = useState(0);
  useEffect(() => {
    const seen = new Set<number>();
    const see = new IntersectionObserver((es) => { for (const e of es) seen[e.isIntersecting ? "add" : "delete"](Number((e.target as HTMLElement).dataset.n)); if (seen.size) set(Math.min(...seen)); }, { root: track.current, threshold: 0.7 });
    for (const c of track.current!.children) see.observe(c);
    return () => see.disconnect();
  }, [orders.length]);
  useEffect(() => { const box = names.current, n = box?.children[at] as HTMLElement | undefined; if (box && n) box.scrollTo({ left: n.offsetLeft - box.offsetLeft - 18, behavior: "smooth" }); }, [at]);
  const go = (n: number) => { const c = track.current!.children[n] as HTMLElement; track.current!.scrollTo({ left: c.offsetLeft - track.current!.offsetLeft - 18, behavior: "smooth" }); };
  return (
    <div className="full">
      <div className="cards" ref={track}>
        {orders.map((o, n) => (
          <Link className="card" key={o.id} data-n={n} to={`/sell/orders/${o.id}`}>
            <span className="pics">{o.lines.slice(0, 2).map((l, i) => <Photo key={i} photo={l.photo ? { key: l.photo, alt: "" } : null} shade decorative>{l.code && <span className="sign">{l.code}</span>}</Photo>)}</span>
            <span className="slip"><span className="row"><b className="g who-name">{o.name}</b><span className="price">{ghs(o.totalMinor)}</span></span><OrderStatus o={o} /></span>
          </Link>
        ))}
      </div>
      {orders.length > 1 && (
        <div className="who" ref={names} role="group" aria-label="Jump to an order">
          {orders.map((o, n) => <button type="button" key={o.id} aria-pressed={n === at} onClick={() => go(n)}><b>{o.name}</b><span className={o.conflict ? "low" : undefined}>{o.conflict ? hoursLeft(o.decideBy, now) : what(o).split(" and ")[0] + (o.lines.length > 1 ? ` + ${o.lines.length - 1}` : "")}</span></button>)}
        </div>
      )}
    </div>
  );
}
