import { Form, Link } from "react-router";
import { allowHit } from "../../../server/auth/auth.ts";
import { ghanaPhone } from "../../../server/auth/phone.ts";
import { resendLink } from "../../../server/orders/buy.ts";
import { Bar, Field, Send } from "~/components/parts";
import { text } from "~/lib/form";
import { allowVisitor, bad } from "~/lib/seller.server";
import type { Route } from "./+types/find";

export async function action({ request }: Route.ActionArgs) {
  const f = await request.formData(), number = text(f, "number", 12).toUpperCase().replace(/[^A-Z0-9]/g, ""), phone = ghanaPhone(text(f, "phone", 24));
  if (!phone) return bad({ error: "Enter a Ghana phone number, like 024 123 4567.", sent: false });
  // The answer is the same whether or not the order exists, so nobody can fish for order numbers or phones.
  if ((await allowVisitor(request, "find", 30, 60)) && (await allowHit(`find:${phone}`, 5, 60))) await resendLink(number, phone);
  return { error: "", sent: true };
}
export const meta = () => [{ title: "Find your order, DwaLive" }];

export default function Find({ actionData: a }: Route.ComponentProps) {
  return (
    <div className="buyer">
      <Bar title="Find your order" />
      <main className="main">
        {a?.sent ? <div role="status"><h1>Check your texts</h1><p className="lead">If that number and phone match an order, its link is on the way. If nothing comes in a few minutes, message the seller.</p></div> : (
          <>
            <div><h1>Lost your order link?</h1><p className="lead">We’ll text it to you again.</p></div>
            <Form method="post" className="stack">
              <Field label="Order number" name="number" autoCapitalize="characters" autoComplete="off" placeholder="K7M2QX" maxLength={12} required />
              <Field label="Phone used for the order" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="024 123 4567" error={a?.error} required />
              <Send>Text me the link</Send>
            </Form>
            <Link className="link" to="/account">Or sign in to see all your orders</Link>
          </>
        )}
      </main>
    </div>
  );
}
