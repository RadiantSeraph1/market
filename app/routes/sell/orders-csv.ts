import { showPhone } from "../../../server/auth/phone.ts";
import { csv, exportOrders } from "../../../server/orders/manage.ts";
import { seller } from "~/lib/seller.server";
import { METHOD, STEP } from "~/lib/seller-words";
import type { Route } from "./+types/orders-csv";

export async function loader({ context }: Route.LoaderArgs) {
  const { shop } = context.get(seller);
  const list = await exportOrders(shop.id, 90), cedi = (m: number) => (m / 100).toFixed(2);
  const body = csv([["Order", "Paid at", "Name", "Phone", "Items", "Delivery choice", "Delivery paid, GHS", "Address", "Total paid, GHS", "Payment", "Status"],
    ...list.map((o) => [o.number, o.at.slice(0, 16).replace("T", " "), o.name, showPhone(o.phone), o.lines.map((l) => `${l.qty} x ${[l.code, l.title, l.option].filter(Boolean).join(" ")}`).join("; "), METHOD[o.method][1], cedi(o.deliveryMinor), [o.place.area, o.place.address].filter(Boolean).join(", "), cedi(o.totalMinor), o.payment.replace("_", " "), o.conflict ? "To decide" : STEP[o.fulfilment] ?? "To pack"])]);
  return new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${shop.slug}-orders.csv"` } });
}
