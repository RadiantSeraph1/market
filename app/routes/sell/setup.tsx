import { data, Form, redirect } from "react-router";
import { confirmPhone, sendPhoneCode } from "../../../server/auth/auth.ts";
import { ghanaPhone, showPhone } from "../../../server/auth/phone.ts";
import { createShop, shopOf, shopSettings } from "../../../server/shops/manage.ts";
import { Bar, Field, Send } from "~/components/parts";
import { ShopNameFields } from "~/components/shop-name";
import { text, type Errors } from "~/lib/form";
import { bad, requireUser } from "~/lib/seller.server";
import { host, readShopName, slugErrors } from "~/lib/shop-form.server";
import { waiting } from "~/lib/waiting.server";
import type { Route } from "./+types/setup";

/** Setting up a shop. Each step is saved, so opening this page again continues where the seller stopped. */
export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const shop = await shopOf(user.id);
  if (!shop) return { step: 1 as const, host: host(), phone: null, sent: undefined };
  const { shop: s } = await shopSettings(shop.id);
  if (!s.publicPhoneE164) {
    const [who, sent] = (await waiting("phone").read(request)).split(" ");
    return { step: 2 as const, host: host(), phone: user.phone && showPhone(user.phone), sent: who === user.id && sent ? showPhone(sent) : undefined };
  }
  throw redirect(s.returnsPolicy ? "/sell" : "/sell/delivery?setup=1");
}

type Result = { errors?: Errors; sent?: string };
export async function action({ request }: Route.ActionArgs) {
  const user = await requireUser(request);
  const f = await request.formData(), what = f.get("do"), wait = waiting("phone");
  if (what === "change") return data(null, { headers: { "Set-Cookie": await wait.clear() } });
  if (what === "shop") {
    const { values, errors } = readShopName(f);
    if (errors) return bad<Result>({ errors });
    const problem = await createShop(user.id, values);
    if (problem === "PAUSED") return bad<Result>({ errors: { slug: "New shops are paused for now. Try again soon." } });
    if (problem && problem !== "HAS_SHOP") return bad<Result>({ errors: slugErrors(problem) });
    throw redirect("/sell/setup");
  }
  const phone = ghanaPhone(text(f, "phone", 30));
  if (!phone) return bad<Result>({ errors: { phone: "Type a Ghana number, like 024 123 4567" } });
  const problem = what === "code" ? await confirmPhone(user, phone, text(f, "code", 12).replace(/\D/g, ""), request.headers) : await sendPhoneCode(user, phone, request.headers);
  if (!problem && what === "code") throw redirect("/sell/delivery?setup=1");
  const sent = what === "code" || !problem ? showPhone(phone) : undefined;
  if (!problem) return data({ sent } as Result, await wait.set(`${user.id} ${phone}`));
  const words = { "not-sent": "We couldn’t text that number just now. Try again in a minute.", "too-many": "Too many tries. Wait a while, then try again.", wrong: "That code is wrong or has run out.", "in-use": "Another account uses this number. Sign in with that account, or use a different number." }[problem];
  return problem === "in-use" ? bad<Result>({ errors: { phone: words } }) : bad<Result>({ sent, errors: { [sent ? "code" : "phone"]: words } });
}

export const meta = () => [{ title: "Set up your shop, DwaLive" }];

export default function Setup({ loaderData: d, actionData }: Route.ComponentProps) {
  const a: Result | null = actionData ?? (d.sent ? { sent: d.sent } : null);
  return (
    <div className="solo">
      <Bar title={`Step ${d.step} of 4`} />
      <main className="main">
        {d.step === 1 ? (
          <>
            <h1>What’s your shop called?</h1>
            <Form method="post" className="stack"><ShopNameFields host={d.host} errors={a?.errors} /><Send name="do" value="shop">Next</Send></Form>
          </>
        ) : a?.sent ? (
          <>
            <div><h1>Type the code we texted</h1><p className="lead">We sent it to <b>{a.sent}</b>.</p></div>
            <Form method="post" className="stack" key="code">
              <input type="hidden" name="phone" value={a.sent} />
              <Field label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required autoFocus error={a.errors?.code} />
              <Send name="do" value="code">Next</Send>
            </Form>
            <Form method="post"><Send className="link" name="do" value="change">Use a different number, or send it again</Send></Form>
          </>
        ) : (
          <>
            <div><h1>Which number can buyers reach you on?</h1><p className="lead">Buyers see it after they order, and we text you about payments. We’ll send a code to check it works.</p></div>
            <Form method="post" className="stack" key="phone">
              <Field label="Phone number" name="phone" type="tel" autoComplete="tel" required placeholder="024 123 4567" defaultValue={d.phone ?? ""} error={a?.errors?.phone} />
              <Send name="do" value="phone">Text me a code</Send>
            </Form>
          </>
        )}
      </main>
    </div>
  );
}
