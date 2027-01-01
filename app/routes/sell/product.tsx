import { useEffect, useRef, useState } from "react";
import { Form, Link, redirect, useNavigation } from "react-router";
import { z } from "zod";
import { storePhoto } from "../../../server/media/photo.ts";
import { productForEdit, saveProduct, setPublished } from "../../../server/products/manage.ts";
import { Icon } from "~/components/icon";
import { Bar, Field, Send } from "~/components/parts";
import { cedis, pesewas, text, type Errors } from "~/lib/form";
import { bad, seller } from "~/lib/seller.server";
import { notFound } from "~/lib/shop.server";
import { shrink } from "~/lib/shrink";
import type { Route } from "./+types/product";

const MAX_PHOTOS = 6;

export async function loader({ params, context }: Route.LoaderArgs) {
  if (!params.id) return { product: null };
  const product = await productForEdit(context.get(seller).shop.id, params.id);
  if (!product) throw notFound("page");
  return { product };
}

const name = z.string().trim().min(1).max(30).nullable();
const Choices = z.array(z.object({ option1: name, option2: name, stock: z.number().int().min(0).max(9999), seen: z.number().int().min(0).max(9999) })).min(1).max(60)
  .refine((l) => new Set(l.map((c) => JSON.stringify([c.option1, c.option2]))).size === l.length);

const WORDS: Record<string, string> = {
  NEEDS_PHOTO: "Add a photo before you put it on sale.",
  REMOVED: "DwaLive took this product down, so it can’t be changed. Contact support.",
  OUT_OF_STOCK: "A buyer is paying for one of these right now, so stock can’t go that low. Try again in a few minutes.",
};

export async function action({ params, request, context }: Route.ActionArgs) {
  const { shop, user } = context.get(seller);
  // Photos are made small on the phone; this only stops something far too big from being read at all.
  const size = Number(request.headers.get("content-length") ?? Infinity);
  if (size > 40_000_000) return bad({ errors: { photos: "Those photos are too big. Add them a few at a time." } as Errors });
  const f = await request.formData(), what = f.get("do");
  if (params.id && (what === "hide" || what === "show")) {
    const problem = await setPublished(shop.id, params.id, what === "show");
    return problem ? bad({ errors: { form: WORDS[problem] ?? "We couldn’t save this." } as Errors }) : { errors: {} as Errors };
  }
  const errors: Errors = {};
  const title = text(f, "title", 80), priceMinor = pesewas(text(f, "price", 20));
  if (title.length < 2) errors.title = "Give it a name";
  if (!priceMinor) errors.price = "Type a price, like 100 or 99.50";
  let json: unknown;
  try { json = JSON.parse(String(f.get("choices"))); } catch { json = null; }
  const choices = Choices.safeParse(json);
  if (!choices.success) errors.choices = "Check your sizes and how many you have of each";
  const files = f.getAll("photos").filter((x): x is File => typeof x !== "string" && x.size > 0);
  const removePhotos = f.getAll("removePhoto").filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/.test(x));
  const already = params.id ? ((await productForEdit(shop.id, params.id))?.photos.filter((p) => !removePhotos.includes(p.id)).length ?? 0) : 0;
  if (already + files.length > MAX_PHOTOS) errors.photos = `Up to ${MAX_PHOTOS} photos`;
  if (Object.keys(errors).length) return bad({ errors });
  const photos = [];
  for (const file of files) {
    const p = await storePhoto(shop.id, file);
    if (!p) return bad({ errors: { photos: "One of those isn’t a photo we can open. Use a JPG or PNG." } as Errors });
    photos.push(p);
  }
  const publish = what === "publish";
  const r = await saveProduct(shop.id, user.id, params.id ?? null, {
    title, description: text(f, "description", 1000) || null, priceMinor: priceMinor!, publish,
    option1Label: text(f, "label1", 20) || "Size", option2Label: text(f, "label2", 20) || "Colour",
    choices: choices.data!, photos, removePhotos,
  });
  if ("problem" in r) return bad({ errors: { [r.problem === "NEEDS_PHOTO" ? "photos" : "form"]: WORDS[r.problem] ?? "We couldn’t save this. Try again." } as Errors });
  throw redirect(publish ? "/sell/products" : "/sell/products?show=hidden");
}

export const meta: Route.MetaFunction = ({ loaderData: d }) => [{ title: `${d?.product?.title ?? "New product"}, DwaLive` }];

const KINDS = { size: "Size", colour: "Colour", both: "Size and colour", other: "Something else, like storage", none: "No, just one kind" };
type Kind = keyof typeof KINDS;
const split = (s: string) => [...new Map(s.split(/[,\n]/).map((x) => x.trim().slice(0, 30)).filter(Boolean).map((x) => [x.toLowerCase(), x])).values()].slice(0, 20);

export default function Product({ loaderData: { product: p }, actionData: a }: Route.ComponentProps) {
  const e = a?.errors ?? {};
  const vs = p?.variants ?? [];
  const [kind, setKind] = useState<Kind>(() => (!p ? "size" : vs.some((v) => v.option2) ? "both" : !vs.some((v) => v.option1) ? "none" : p.option1Label === "Size" ? "size" : p.option1Label === "Colour" ? "colour" : "other"));
  const [label, setLabel] = useState(p && !["Size", "Colour"].includes(p.option1Label) ? p.option1Label : "Storage");
  const [one, setOne] = useState(() => [...new Set(vs.map((v) => v.option1).filter(Boolean))].join(", "));
  const [two, setTwo] = useState(() => [...new Set(vs.map((v) => v.option2).filter(Boolean))].join(", "));
  const [stock, setStock] = useState<Record<string, string>>(() => Object.fromEntries(vs.map((v) => [JSON.stringify([v.option1, v.option2]), String(v.onHand)])));
  const [gone, setGone] = useState<string[]>([]);
  const ones = kind === "none" ? [null] : split(one), twos = kind === "both" ? split(two) : [null];
  const rows = ones.flatMap((o1) => twos.map((o2) => ({ option1: o1, option2: o2, key: JSON.stringify([o1, o2]) })));
  const seen = (k: string) => vs.find((v) => JSON.stringify([v.option1, v.option2]) === k)?.onHand ?? 0;
  const label1 = kind === "colour" ? "Colour" : kind === "other" ? label : "Size";
  const busy = useNavigation().state === "submitting";
  const live = p?.status === "published";
  return (
    <>
      <Bar title={p ? p.title : "New product"} back="/sell/products">{p && <Link className="link" to={`/sell/products/${p.id}/stock`}>Stock</Link>}</Bar>
      <Form method="post" encType="multipart/form-data" className="fill">
        <main className="main">
          {e.form && <p className="e" role="alert">{e.form}</p>}
          <Photos old={(p?.photos ?? []).filter((x) => !gone.includes(x.id))} onRemove={(id) => setGone([...gone, id])} error={e.photos} />
          {gone.map((id) => <input key={id} type="hidden" name="removePhoto" value={id} />)}
          <Field label="Name" name="title" required maxLength={80} placeholder="Green print sundress" defaultValue={p?.title} error={e.title} />
          <Field label="Price in cedis" name="price" required inputMode="decimal" placeholder="100" defaultValue={p ? cedis(p.priceMinor) : ""} error={e.price} />
          <Field as="select" label="Does it come in options?" name="kind" value={kind} onChange={(x) => setKind(x.currentTarget.value as Kind)}>{Object.entries(KINDS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Field>
          {kind === "other" && <Field label="What kind of option?" name="label" maxLength={20} value={label} onChange={(x) => setLabel(x.currentTarget.value)} />}
          {kind !== "none" && <Field label={kind === "colour" ? "Which colours?" : kind === "other" ? "Which ones?" : "Which sizes?"} name="one" placeholder={kind === "colour" ? "Black, Natural" : kind === "other" ? "64 GB, 128 GB" : "S, M, L"} value={one} onChange={(x) => setOne(x.currentTarget.value)} hint="Put a comma between each one" />}
          {kind === "both" && <Field label="Which colours?" name="two" placeholder="Black, Red" value={two} onChange={(x) => setTwo(x.currentTarget.value)} />}
          {rows.length > 0 && (
            <fieldset className="counts">
              <legend>{kind === "none" ? "How many do you have?" : "How many of each?"}</legend>
              {rows.map((r) => {
                const words = [r.option1, r.option2].filter(Boolean).join(", ") || "In stock";
                return <label key={r.key}><span>{words}</span><input inputMode="numeric" pattern="[0-9]*" maxLength={4} value={stock[r.key] ?? ""} placeholder="0" onChange={(x) => setStock({ ...stock, [r.key]: x.currentTarget.value.replace(/\D/g, "") })} /></label>;
              })}
            </fieldset>
          )}
          {e.choices && <p className="e">{e.choices}</p>}
          <input type="hidden" name="choices" value={JSON.stringify(rows.map((r) => ({ option1: r.option1, option2: r.option2, stock: Number(stock[r.key] ?? 0), seen: seen(r.key) })))} />
          <input type="hidden" name="label1" value={label1} /><input type="hidden" name="label2" value="Colour" />
          <Field as="textarea" label="Anything buyers should know? (optional)" name="description" rows={3} maxLength={1000} defaultValue={p?.description ?? ""} />
        </main>
        <div className="foot">
          <Send className="btn pale" name="do" value="draft" disabled={busy}>{live ? "Save and hide" : "Save draft"}</Send>
          <Send name="do" value="publish" disabled={busy}>{live ? "Save" : "Put on sale"}</Send>
        </div>
      </Form>
    </>
  );
}

function Photos({ old, onRemove, error }: { old: { id: string; key: string }[]; onRemove: (id: string) => void; error?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [fresh, setFresh] = useState<{ file: File; url: string }[]>([]);
  const latest = useRef(fresh);
  latest.current = fresh;
  useEffect(() => () => latest.current.forEach((x) => URL.revokeObjectURL(x.url)), []);
  const put = (list: typeof fresh) => {
    const d = new DataTransfer();
    for (const x of list) d.items.add(x.file);
    input.current!.files = d.files;
    setFresh(list);
  };
  const [tooBig, setTooBig] = useState(false);
  const add = async (files: File[]) => {
    const small = await Promise.all(files.slice(0, MAX_PHOTOS).map(shrink));
    // The host refuses a bigger upload without a word, so stop here, where we can say why.
    const over = [...fresh.map((x) => x.file), ...small].reduce((n, f) => n + f.size, 0) > 4_200_000;
    setTooBig(over);
    put(over ? fresh : [...fresh, ...small.map((file) => ({ file, url: URL.createObjectURL(file) }))]);
  };
  const any = old.length + fresh.length > 0;
  return (
    <div className="f">
      <div className="photos">
        {old.map((x) => <span className="ph" key={x.id}><img src={`/media/${x.key}`} alt="" /><button type="button" className="ib" aria-label="Remove photo" onClick={() => onRemove(x.id)}><Icon name="x" /></button></span>)}
        {fresh.map((x) => <span className="ph" key={x.url}><img src={x.url} alt="" /><button type="button" className="ib" aria-label="Remove photo" onClick={() => { URL.revokeObjectURL(x.url); put(fresh.filter((y) => y !== x)); }}><Icon name="x" /></button></span>)}
        <label className={any ? "add little" : "add"}>
          <Icon name="camera" />{any ? "Add" : "Take or choose photos"}
          <input ref={input} type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple onChange={(x) => { const l = [...(x.currentTarget.files ?? [])]; if (l.length) void add(l); }} />
        </label>
      </div>
      {tooBig || error ? <p className="e" role="alert">{tooBig ? "Those photos are too big together. Save this item with fewer, then add the rest." : error}</p> : <p className="hint">The first photo is the one buyers see in your shop.</p>}
    </div>
  );
}
