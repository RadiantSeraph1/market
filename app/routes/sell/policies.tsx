import { Form, redirect } from "react-router";
import { savePolicies, shopSettings } from "../../../server/shops/manage.ts";
import { Bar, Field, Send } from "~/components/parts";
import { bad, seller } from "~/lib/seller.server";
import { readPolicies } from "~/lib/shop-form.server";
import type { Route } from "./+types/policies";

export async function loader({ request, context }: Route.LoaderArgs) {
  return { setup: new URL(request.url).searchParams.has("setup"), ...(await shopSettings(context.get(seller).shop.id)) };
}
export async function action({ request, context }: Route.ActionArgs) {
  const { values, errors } = readPolicies(await request.formData());
  if (errors) return bad({ errors });
  await savePolicies(context.get(seller).shop.id, values);
  throw redirect(new URL(request.url).searchParams.has("setup") ? "/sell" : "/sell/shop?saved=1");
}
export const meta = () => [{ title: "Policies and fee, DwaLive" }];

export default function PoliciesPage({ loaderData: { setup, shop: s, links }, actionData: a }: Route.ComponentProps) {
  const e = a?.errors ?? {}, at = (n: string) => links.find((l) => l.network === n)?.url.replace(/^https:\/\/(www\.)?(tiktok|instagram)\.com\//, "") ?? "";
  return (
    <>
      <Bar title={setup ? "Step 4 of 4" : "Policies and fee"} back={setup ? undefined : "/sell/shop"} />
      <Form method="post" className="fill">
        <main className="main">
          <div><h1>What should buyers know?</h1><p className="lead">They can read this before they pay.</p></div>
          <Field as="textarea" label="Returns" name="returnsPolicy" rows={3} maxLength={1000} required placeholder="Exchange within 3 days if unworn." defaultValue={s.returnsPolicy ?? ""} error={e.returnsPolicy} />
          <Field as="textarea" label="Delivery times (optional)" name="deliveryPolicy" rows={2} maxLength={1000} placeholder="I send orders on weekdays, within 2 days." defaultValue={s.deliveryPolicy ?? ""} />
          <Field as="textarea" label="About your shop (optional)" name="about" rows={2} maxLength={300} defaultValue={s.about ?? ""} />
          <Field label="TikTok username (optional)" name="tiktok" autoCapitalize="none" placeholder="@adwoascloset" defaultValue={at("tiktok")} error={e.tiktok} />
          <Field label="Instagram username (optional)" name="instagram" autoCapitalize="none" placeholder="@adwoascloset" defaultValue={at("instagram")} error={e.instagram} />
          <fieldset><legend>Who pays Paystack’s fee?</legend>
            <div className="ways">
              <label className="pick"><span className="g"><b>I pay it</b><span className="soft">On a GHS 100 item, the buyer pays GHS 100.00 and you receive GHS 98.05.</span></span><input type="radio" name="fee" value="seller" defaultChecked={!s.buyerPaysFee} /></label>
              <label className="pick"><span className="g"><b>The buyer pays it</b><span className="soft">The buyer pays GHS 101.99 and you receive GHS 100.00. They see this before paying.</span></span><input type="radio" name="fee" value="buyer" defaultChecked={s.buyerPaysFee} /></label>
            </div>
            <p className="hint">Changes apply to new orders only.</p>
          </fieldset>
        </main>
        <div className="foot"><Send>{setup ? "Finish" : "Save"}</Send></div>
      </Form>
    </>
  );
}
