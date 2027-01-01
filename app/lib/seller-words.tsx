import type { Row } from "../../server/orders/manage.ts";
import { Status } from "~/components/parts";

export const METHOD = { pickup: ["storefront", "Pickup"], arrange_later: ["handshake", "Arrange delivery"], delivery_paid: ["moped", "Delivery paid"] } as const;
export const STEP: Record<string, string> = { ready_for_pickup: "Ready for pickup", collected: "Collected", awaiting_arrangement: "To arrange", arranged: "Delivery agreed", packed: "Packed", dispatched: "Sent out", delivered: "Delivered" };
/** What tapping the main button does next. */
export const DO: Record<string, string> = { ready_for_pickup: "It’s packed, tell the buyer", collected: "The buyer collected it", arranged: "We’ve agreed delivery", packed: "It’s packed", dispatched: "The rider has it", delivered: "It was delivered" };

export function hoursLeft(by: string | null, now: string) {
  if (!by) return "Decide now";
  const h = Math.floor((Date.parse(by) - Date.parse(now)) / 3_600_000);
  return h < 0 ? "Time is up" : h < 1 ? "Under an hour left" : `${h} hour${h === 1 ? "" : "s"} left`;
}
export const what = (o: Row) => o.lines.map((l) => [l.code ?? l.title, l.option, l.qty > 1 && `×${l.qty}`].filter(Boolean).join(" ")).join(" and ");
export function OrderStatus({ o }: { o: Row }) {
  if (o.conflict) return <Status kind="bad" icon="warning">Paid after time ran out</Status>;
  if (o.payment === "refunded") return <Status icon="arrow-left">Refunded</Status>;
  if (o.payment === "pending") return o.status === "pending_payment" ? <Status kind="warn" icon="clock">Not paid yet</Status> : <Status icon="x">{o.status === "cancelled" ? "Cancelled" : "Not paid in time"}</Status>;
  if (STEP[o.fulfilment] && o.fulfilment !== "awaiting_arrangement") return <Status kind="ok" icon="check">{STEP[o.fulfilment]}</Status>;
  const [icon, name] = METHOD[o.method];
  return <Status kind={o.method === "delivery_paid" ? "ok" : o.method === "arrange_later" ? "warn" : undefined} icon={icon}>{name}</Status>;
}
