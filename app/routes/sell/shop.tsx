import { Form, Link, redirect } from "react-router";
import { appUrl } from "../../../server/config.ts";
import { saveShopName, shopSettings } from "../../../server/shops/manage.ts";
import { showPhone } from "../../../server/auth/phone.ts";
import { Icon } from "~/components/icon";
import { Bar, Send } from "~/components/parts";
import { ShopNameFields } from "~/components/shop-name";
import { Share } from "~/components/share";
import { bad, seller } from "~/lib/seller.server";
import { host, readShopName, slugErrors } from "~/lib/shop-form.server";
import type { Route } from "./+types/shop";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { shop, user } = context.get(seller);
  const { shop: s } = await shopSettings(shop.id);
  return { s, host: host(), url: `${appUrl()}/s/${s.slug}`, email: user.email, phone: s.publicPhoneE164 && showPhone(s.publicPhoneE164), saved: new URL(request.url).searchParams.has("saved") };
}
export async function action({ request, context }: Route.ActionArgs) {
  const { values, errors } = readShopName(await request.formData());
  if (errors) return bad({ errors });
  const problem = await saveShopName(context.get(seller).shop.id, values);
  if (problem) return bad({ errors: slugErrors(problem) });
  throw redirect("/sell/shop?saved=1");
}
export const meta = () => [{ title: "Shop settings, DwaLive" }];

export default function ShopPage({ loaderData: d, actionData: a }: Route.ComponentProps) {
  return (
    <>
      <Bar title="Shop settings" back="/sell">{d.s.status === "active" && <Share url={d.url} title={d.s.name} />}</Bar>
      <main className="main">
        {d.saved && !a?.errors && <p className="note ok" role="status"><b>Saved</b></p>}
        <div className="list links">
          <Link to="/sell/delivery"><b className="g">Delivery and pickup</b><Icon name="caret-right" /></Link>
          <Link to="/sell/policies"><b className="g">Policies, social pages and fee</b><Icon name="caret-right" /></Link>
          <Link to={`/s/${d.s.slug}`}><b className="g">See your shop as a buyer</b><Icon name="caret-right" /></Link>
        </div>
        <Form method="post" className="stack" key={d.s.slug + d.s.name}>
          <h2>Name and place</h2>
          <ShopNameFields values={d.s} errors={a?.errors} host={d.host} />
          <p className="hint">If you change your link, the old one keeps working.</p>
          <Send>Save</Send>
        </Form>
        <section><h2>Your account</h2><p>{d.email}{d.phone && <><br />{d.phone}, shown to buyers after they order</>}</p><Form method="post" action="/sell/sign-out"><button className="link">Sign out</button></Form></section>
      </main>
    </>
  );
}
