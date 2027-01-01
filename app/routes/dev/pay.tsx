import { data, Form, redirect } from "react-router";
import { practice } from "../../../server/practice.ts";
import { readLocal, saveLocal } from "../../../server/payments/local.ts";
import { Bar, Send } from "~/components/parts";
import { ghs } from "~/money";
import type { Route } from "./+types/pay";

/** Stands in for Paystack's own page, on this machine and the test site. No money exists here. */
async function need(ref: string) {
  const p = practice() && process.env.PAYMENTS === "local" ? await readLocal(ref).catch(() => null) : null;
  if (!p) throw data("page", { status: 404 });
  return p;
}
export async function loader({ params }: Route.LoaderArgs) { const p = await need(params.ref); return { amount: p.amountMinor, number: p.orderNumber }; }
export async function action({ params, request }: Route.ActionArgs) {
  const p = await need(params.ref), to = (await request.formData()).get("do");
  if (to === "success" || to === "failed" || to === "pending") await saveLocal({ ...p, state: to });
  throw redirect(p.returnUrl);
}
export default function Pay({ loaderData: { amount, number } }: Route.ComponentProps) {
  return (
    <div className="buyer">
      <Bar title="Pretend payment page" />
      <main className="main">
        <p className="note warn"><b>This stands in for Paystack’s page.</b><br />The real one is designed and run by Paystack. No payment happens here.</p>
        <div><h1>Pay {ghs(amount)}</h1><p className="lead">Order {number}</p></div>
        <Form method="post" className="stack"><Send name="do" value="success">Payment works</Send><Send className="btn pale" name="do" value="pending">Leave the MoMo prompt waiting</Send><Send className="btn pale" name="do" value="failed">Payment fails</Send><Send className="link" name="do" value="leave">Go back without paying</Send></Form>
      </main>
    </div>
  );
}
