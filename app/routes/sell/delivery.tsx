import { useState } from "react";
import { Form, redirect } from "react-router";
import { saveDelivery, shopSettings } from "../../../server/shops/manage.ts";
import { Icon, type IconName } from "~/components/icon";
import { Bar, Field, Send } from "~/components/parts";
import { cedis } from "~/lib/form";
import { bad, seller } from "~/lib/seller.server";
import { readDelivery } from "~/lib/shop-form.server";
import type { Route } from "./+types/delivery";

export async function loader({ request, context }: Route.LoaderArgs) {
  return { setup: new URL(request.url).searchParams.has("setup"), ...(await shopSettings(context.get(seller).shop.id)) };
}
export async function action({ request, context }: Route.ActionArgs) {
  const { values, errors } = readDelivery(await request.formData());
  if (errors) return bad({ errors });
  await saveDelivery(context.get(seller).shop.id, values);
  throw redirect(new URL(request.url).searchParams.has("setup") ? "/sell/policies?setup=1" : "/sell/shop?saved=1");
}
export const meta = () => [{ title: "Delivery and pickup, DwaLive" }];

function Way({ name, icon, title, text, on, set, children }: { name: string; icon: IconName; title: string; text: string; on: boolean; set: (v: boolean) => void; children?: React.ReactNode }) {
  return (
    <div className="way">
      <label className="pick"><Icon name={icon} /><span className="g"><b>{title}</b><span className="soft">{text}</span></span><input type="checkbox" name={name} checked={on} onChange={(e) => set(e.currentTarget.checked)} /></label>
      {on && children && <div className="more">{children}</div>}
    </div>
  );
}

export default function DeliveryPage({ loaderData: { setup, shop: s, pickup, zones }, actionData: a }: Route.ComponentProps) {
  const e = a?.errors ?? {};
  const [on, set] = useState({ pickup: s.allowPickup, paid: s.allowPaidDelivery, later: s.allowArrangeLater });
  const [rows, setRows] = useState(() => (zones.length ? zones.map((z, i) => ({ id: i, name: z.name, fee: cedis(z.feeMinor), time: z.estimate ?? "" })) : [{ id: 0, name: "", fee: "", time: "" }]));
  return (
    <>
      <Bar title={setup ? "Step 3 of 4" : "Delivery and pickup"} back={setup ? undefined : "/sell/shop"} />
      <Form method="post" className="fill">
        <main className="main">
          <div><h1>How will buyers get their items?</h1><p className="lead">Turn on what you offer. Buyers choose one when they pay.</p></div>
          {e.ways && <p className="e" role="alert">{e.ways}</p>}
          <div className="ways full-line">
            <Way name="allowPickup" icon="storefront" title="Pickup" text="They pay for the items only and come to you." on={on.pickup} set={(v) => set({ ...on, pickup: v })}>
              <Field label="Pickup area" name="pickupArea" maxLength={60} defaultValue={pickup?.area ?? s.area} error={e.pickupArea} />
              <Field as="textarea" label="How do they find you?" name="pickupInstructions" rows={2} maxLength={300} placeholder="Blue gate behind the pharmacy" defaultValue={pickup?.instructions} error={e.pickupInstructions} hint="Buyers see this only after they pay" />
              <Field label="When? (optional)" name="pickupHours" maxLength={80} placeholder="10am to 6pm, not Sundays" defaultValue={pickup?.hours ?? ""} />
            </Way>
            <Way name="allowPaidDelivery" icon="moped" title="Pay for delivery now" text="They pay your delivery price together with the items. You send the rider." on={on.paid} set={(v) => set({ ...on, paid: v })}>
              {rows.map((r, i) => (
                <div className="zone" key={r.id}>
                  <Field label="Area" name="zoneName" maxLength={60} placeholder="Osu and Labone" defaultValue={r.name} />
                  <Field label="Price, GHS" name="zoneFee" inputMode="decimal" placeholder="20" defaultValue={r.fee} />
                  <input type="hidden" name="zoneTime" value={r.time} />
                  <button type="button" className="ib" aria-label={`Remove area ${i + 1}`} onClick={() => setRows(rows.filter((x) => x !== r))}><Icon name="x" /></button>
                </div>
              ))}
              {e.zones && <p className="e" role="alert">{e.zones}</p>}
              <button type="button" className="link" onClick={() => setRows([...rows, { id: Math.max(-1, ...rows.map((r) => r.id)) + 1, name: "", fee: "", time: "" }])}><Icon name="plus" />Add another area</button>
            </Way>
            <Way name="allowArrangeLater" icon="handshake" title="Arrange delivery later" text="They pay for the items only. You agree the rider, price and time with them afterwards." on={on.later} set={(v) => set({ ...on, later: v })} />
          </div>
        </main>
        <div className="foot"><Send>{setup ? "Next" : "Save"}</Send></div>
      </Form>
    </>
  );
}
