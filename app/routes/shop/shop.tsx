import { useEffect, useState } from "react";
import { Link, useRevalidator, useViewTransitionState } from "react-router";
import { type Item, shopPage } from "../../../server/shops/storefront.ts";
import { Install } from "~/components/install";
import { CodeBox } from "~/components/code-box";
import { ItemCard, priceWords } from "~/components/item-card";
import { Photo } from "~/components/photo";
import { cartPage } from "../../../server/orders/buy.ts";
import { readCart } from "~/lib/cart.server";
import { notFound, requireShop } from "~/lib/shop.server";
import type { Route } from "./+types/shop";

export async function loader({ params, request }: Route.LoaderArgs) {
  const shop = await requireShop(params.shop, request);
  const only = (params as { live?: string }).live;
  const page = await shopPage(shop.id, undefined, only);
  if (only && !page.live) throw notFound("page");
  const cart = readCart(request);
  const inCart = cart.length ? await cartPage(shop.id, cart) : null;
  return { slug: shop.slug, preview: shop.preview, only: !!only, cart: inCart?.lines.length ? { n: inCart.lines.reduce((n, l) => n + l.qty, 0), itemsMinor: inCart.itemsMinor } : null, ...page };
}

export const meta: Route.MetaFunction = ({ loaderData: d }) =>
  d ? [{ title: `${d.shop.name}, on DwaLive` }, { name: "description", content: d.shop.about ?? `Shop ${d.shop.name} by live code.` }] : [];

/** Follows the seller: when they move to the next item, this page does too. */
function useNow(slug: string | null, loaded: { now: Item | null; on: boolean }) {
  const [sent, setSent] = useState<{ now: Item | null; on: boolean; over: typeof loaded.now } | null>(null);
  const { revalidate } = useRevalidator();
  useEffect(() => {
    if (!slug) return;
    let later: ReturnType<typeof setTimeout>, asking: ReturnType<typeof setInterval> | undefined, had = JSON.stringify({ now: loaded.now, on: loaded.on });
    const from = new EventSource(`/s/${slug}/now`);
    const show = (data: string) => {
      if (data === had) return;
      had = data;
      const next = JSON.parse(data) as { now: Item | null; on: boolean };
      setSent({ ...next, over: loaded.now });
      // The rest of the page can wait a moment, at a different time on each phone, so the server isn't hit all at once.
      clearTimeout(later);
      later = setTimeout(revalidate, 2000 + Math.random() * 8000);
    };
    from.onmessage = (m) => show(m.data);
    // No stream to be had, so ask every few seconds while someone is looking.
    from.onerror = () => {
      if (from.readyState !== EventSource.CLOSED || asking) return;
      asking = setInterval(() => {
        if (document.visibilityState === "visible") fetch(`/s/${slug}/now?once`).then(async (r) => { if (r.status === 200 && asking) show(await r.text()); }).catch(() => {});
      }, 4000);
    };
    const back = () => { if (document.visibilityState === "visible") void revalidate(); };
    document.addEventListener("visibilitychange", back);
    return () => { from.close(); clearInterval(asking); asking = undefined; clearTimeout(later); document.removeEventListener("visibilitychange", back); };
  }, [slug, revalidate, loaded.now, loaded.on]);
  // A fresh page load always wins over an older message.
  return sent && sent.over === loaded.now ? sent : loaded;
}

function Hero({ slug, item }: { slug: string; item: Item }) {
  const to = `/s/${slug}/p/${item.id}`;
  const moving = useViewTransitionState(to);
  return (
    <Link className="hero" to={to} viewTransition>
      <Photo photo={item.photos[0]} shade eager moving={moving} decorative />
      <span className="cap">
        <span className="now">On the live now</span>
        <span className="sign">{item.code}</span>
        <span className="row">
          <span>{item.title}</span>
          <span className="price">{item.available > 0 ? priceWords(item) : "Sold out"}</span>
        </span>
      </span>
    </Link>
  );
}

function Items({ title, slug, items }: { title: string; slug: string; items: Item[] }) {
  if (!items.length) return null;
  return (
    <section>
      <h2>{title}</h2>
      <ul className="grid">{items.map((i) => <ItemCard key={i.id} shop={slug} item={i} />)}</ul>
    </section>
  );
}

export default function Shop({ loaderData: { slug, preview, only, cart, shop, live, now: first, inLive: rest, others } }: Route.ComponentProps) {
  const { now, on } = useNow(only ? null : slug, { now: first, on: live?.on ?? false });
  const inLive = now === first ? rest : [...(first ? [first] : []), ...rest].filter((i) => i.id !== now?.id);
  const empty = !now && !inLive.length && !others.length;
  return (
    <div className="shop">
      {preview && <p className="only-you">Only you can see this until DwaLive opens your shop. <Link className="inline" to="/sell">Back to your dashboard</Link></p>}
      <header><h1 style={{ font: "inherit", letterSpacing: "inherit" }}>{shop.name}</h1></header>
      <main>
        {only && live && <div className="plain"><h1>{live.title}</h1></div>}
        {now && <Hero key={now.id} slug={slug} item={now} />}
        {!empty && <CodeBox shop={slug} cart={cart} />}
        <Items title={only ? "Everything in this live" : on ? "Also in this live" : "From the last live, still on sale"} slug={slug} items={inLive} />
        {!only && <Items title={live ? "More from this shop" : "On sale now"} slug={slug} items={others} />}
        {empty && <div className="plain"><div><h2 style={{ fontSize: 27, padding: 0 }}>Nothing on sale yet</h2><p>Come back when {shop.name} next goes live.</p></div></div>}
        <section className="about">
          <h2>{shop.name}</h2>
          {shop.about && <p>{shop.about}</p>}
          <p>{shop.area}, {shop.city}, as stated by the seller.</p>
          {shop.returnsPolicy && <p>{shop.returnsPolicy}</p>}
          <Link className="link" to="/o">Find an order I paid for</Link>
          <Install what={shop.name} />
        </section>
      </main>
    </div>
  );
}
