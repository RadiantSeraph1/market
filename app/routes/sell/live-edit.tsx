import { useState } from "react";
import { Form, Link, redirect } from "react-router";
import { getLive, pickable, saveLive, type Problem, type Slot } from "../../../server/live/manage.ts";
import { isId } from "../../../server/products/manage.ts";
import { Icon } from "~/components/icon";
import { Bar, Field, Send, Thumb } from "~/components/parts";
import { text } from "~/lib/form";
import { bad, seller } from "~/lib/seller.server";
import { notFound } from "~/lib/shop.server";
import { ghs } from "~/money";
import type { Route } from "./+types/live-edit";

export async function loader({ params, context }: Route.LoaderArgs) {
  const { shop } = context.get(seller);
  const [live, products] = await Promise.all([params.id ? getLive(shop.id, params.id) : null, pickable(shop.id)]);
  if (params.id && !live) throw notFound("page");
  const day = new Date().toLocaleDateString("en-GB", { weekday: "long", timeZone: "Africa/Accra" });
  return { live, products, name: `${day} live` };
}

const WORDS: Record<Problem, string> = {
  GONE: "This live no longer exists.", EMPTY: "Add at least one item first.", CODES: "Two items have the same code, or a code isn’t a letter and a number, like D07.",
  PRODUCT: "One of these products is hidden. Put it on sale first, or take it out of the list.", FIXED: "Buyers may already have heard these codes, so they can’t move to a different item.",
  OTHER_LIVE: "", NOT_LIVE: "",
};
export async function action({ params, request, context }: Route.ActionArgs) {
  const f = await request.formData();
  const ids = f.getAll("product"), codes = f.getAll("code");
  if (ids.length !== codes.length || ids.length > 300 || !ids.every(isId)) return bad({ problem: WORDS.CODES });
  const slots: Slot[] = ids.map((productId, i) => ({ productId, code: String(codes[i]) }));
  const publish = f.get("do") === "publish";
  const r = await saveLive(context.get(seller).shop.id, params.id ?? null, text(f, "title", 60) || "Live", slots, publish);
  if ("problem" in r) return bad({ problem: WORDS[r.problem] });
  throw redirect(publish ? `/sell/live/${r.id}` : "/sell/live");
}
export const meta = () => [{ title: "Set up a live, DwaLive" }];

const nextCode = (used: string[]) => {
  const letters = used.at(-1)?.match(/^[A-Z]+/)?.[0] ?? "D";
  const top = Math.max(0, ...used.filter((c) => c.replace(/\d+$/, "") === letters).map((c) => Number(c.match(/\d+$/)?.[0] ?? 0)));
  return letters + String(top + 1).padStart(2, "0");
};

export default function LiveEdit({ loaderData: { live, products, name }, actionData: a }: Route.ComponentProps) {
  const draft = !live || live.status === "draft";
  const [slots, setSlots] = useState<Slot[]>(() => live?.items.map((i) => ({ productId: i.productId, code: i.code })) ?? []);
  const said = new Set(live?.items.map((i) => i.productId));
  const left = products.filter((p) => p.status === "published" && !slots.some((s) => s.productId === p.id));
  // While it is a draft, codes stay with the place in the list: move an item and it takes the code of its new place.
  const move = (i: number, by: number) => { const s = slots.slice(); [s[i], s[i + by]] = [{ ...s[i + by]!, code: s[i]!.code }, { ...s[i]!, code: s[i + by]!.code }]; setSlots(s); };
  const remove = (i: number) => setSlots(draft ? slots.filter((_, n) => n !== i).map((s, n) => ({ ...s, code: slots[n]!.code })) : slots.filter((_, n) => n !== i));
  return (
    <>
      <Bar title={live ? live.title : "New live"} back={live && !draft ? `/sell/live/${live.id}` : "/sell/live"} />
      <Form method="post" className="fill">
        <main className="main">
          {a?.problem && <p className="e" role="alert">{a.problem}</p>}
          <Field label="Name" name="title" required maxLength={60} defaultValue={live?.title ?? name} hint="Buyers see it if two lives use the same code" />
          <section><h2>What you’ll show, in order</h2>
            <p className="soft">{!slots.length ? "Tap products below to add them." : draft ? "Move an item and its code changes with it. You can also type your own codes." : "Codes you’ve already given out stay with their items."}</p>
            <div className="list">
              {slots.map((s, i) => {
                const p = products.find((x) => x.id === s.productId);
                return (
                  <div className="row slot" key={s.productId}>
                    <input type="hidden" name="product" value={s.productId} />
                    <Thumb photo={p?.photo} small />
                    <div className="g">
                      {draft ? <input className="codein" name="code" aria-label={`Code for ${p?.title}`} value={s.code} maxLength={5} autoCapitalize="characters" autoCorrect="off" spellCheck={false} onChange={(e) => { const c = e.currentTarget.value.toUpperCase(); setSlots(slots.map((x, n) => (n === i ? { ...x, code: c } : x))); }} />
                        : <><input type="hidden" name="code" value={s.code} /><span className="sign chip">{s.code}</span></>}
                      <div className="name">{p?.title ?? "Removed product"}</div>
                      {p && p.left <= 0 && <div className="sm low">Sold out. Restock it or take it out</div>}
                      {p && p.status !== "published" && <div className="sm low">Hidden. Put it on sale first</div>}
                    </div>
                    {draft && <><button type="button" className="step" disabled={!i} onClick={() => move(i, -1)} aria-label={`Move ${p?.title} up`}><Icon name="arrow-up" /></button><button type="button" className="step" disabled={i === slots.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${p?.title} down`}><Icon name="arrow-down" /></button></>}
                    <button type="button" className="ib thin" onClick={() => remove(i)} aria-label={`Take out ${p?.title}`}><Icon name="x" /></button>
                  </div>
                );
              })}
            </div>
          </section>
          {left.length > 0 ? (
            <section><h2>Add a product</h2>
              <ul className="grid full picker">
                {left.map((p) => (
                  <li key={p.id}><button type="button" onClick={() => setSlots([...slots, { productId: p.id, code: nextCode([...slots.map((s) => s.code), ...(live && !draft ? live.items.map((i) => i.code) : [])]) }])}>
                    <span className="photo">{p.photo && <img src={`/media/small/${p.photo}`} alt="" loading="lazy" />}<span className="plus"><Icon name="plus" /></span></span>
                    <span className="words"><b>{p.title}</b><span className="price">{ghs(p.priceMinor)}</span></span></button></li>
                ))}
              </ul>
            </section>
          ) : !products.length && <Link className="btn" to="/sell/products/new">Add a product first</Link>}
          {said.size > 0 && !draft && <p className="hint">Taking an item out stops its code working at once.</p>}
        </main>
        <div className="foot">
          {draft && <Send className="btn pale" name="do" value="draft">Save draft</Send>}
          <Send name="do" value={draft ? "publish" : "save"}>{draft ? "Publish codes" : "Save"}</Send>
        </div>
      </Form>
    </>
  );
}
