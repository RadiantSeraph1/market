import { useState } from "react";
import type { Errors } from "~/lib/form";
import { Field } from "./parts";

const slugify = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

export function ShopNameFields({ values: v, errors: e = {}, host }: { values?: { name: string; slug: string; city: string; area: string }; errors?: Errors; host: string }) {
  const [name, setName] = useState(v?.name ?? "");
  const [own, setOwn] = useState<string | null>(v?.slug ?? null);
  const slug = own ?? slugify(name);
  return (
    <>
      <Field label="Shop name" name="name" required maxLength={60} autoComplete="organization" value={name} onChange={(x) => setName(x.currentTarget.value)} error={e.name} />
      <Field label="Your shop link" name="slug" required maxLength={40} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={slug} onChange={(x) => setOwn(x.currentTarget.value.toLowerCase())} error={e.slug}
        hint={<>Buyers will go to <b>{host}/s/{slug || "your-shop"}</b>. Keep it short enough to say out loud.</>} />
      <Field label="City or town" name="city" required maxLength={60} defaultValue={v?.city ?? ""} placeholder="Accra" error={e.city} />
      <Field label="Area" name="area" required maxLength={60} defaultValue={v?.area ?? ""} placeholder="Osu" error={e.area} />
    </>
  );
}
