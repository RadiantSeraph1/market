import { csv } from "../../../server/orders/manage.ts";
import { totals, wholeLog } from "../../../server/staff/desk.ts";
import { only, staff } from "~/lib/staff.server";
import { notFound } from "~/lib/shop.server";
import type { Route } from "./+types/csv";

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = context.get(staff), u = new URL(request.url), c = (m: number) => (m / 100).toFixed(2);
  let name = "record", body: string;
  if (u.pathname === "/staff/log.csv") body = csv([["When (UTC)", "Who", "Role", "Action", "On", "Id", "Shop", "Reason", "Detail"], ...(await wholeLog(me.token)).map((l) => [l.at.slice(0, 19).replace("T", " "), l.who ?? "server", l.role, l.action, l.type, l.target, l.shop ?? "", l.reason ?? "", l.after ? JSON.stringify(l.after) : ""])]);
  else {
    const month = u.searchParams.get("month") ?? "";
    if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) throw notFound("page");
    name = `sales-${month}`;
    body = csv([["Shop", "Orders", "Items, GHS", "Delivery, GHS", "Fees buyers paid, GHS", "Paystack fees, GHS", "DwaLive income, GHS", "Refunded, GHS"], ...(await totals(only(me, "owner", "operations", "moderation", "finance", "reporting").token, month)).map((r) => [r.shop, r.orders, c(r.goods), c(r.delivery), c(r.buyerFees), c(r.providerFees), c(r.platformFees), c(r.refunds)])]);
  }
  return new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="dwalive-${name}.csv"` } });
}
