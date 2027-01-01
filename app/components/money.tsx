import type { ReactNode } from "react";
import { ghs } from "~/money";
import { Thumb } from "./parts";

type L = { title: string; option: string; code: string | null; qty: number; priceMinor: number; photo: string | null };
export const Lines = ({ lines, extra }: { lines: L[]; extra?: (i: number) => ReactNode }) => (
  <div className="list lines">
    {lines.map((l, i) => (
      <div className="row" key={i}>
        <Thumb photo={l.photo} />
        <div className="g"><b>{l.title}</b><div className="soft">{[l.code, l.option, l.qty > 1 && `${l.qty} pieces`].filter(Boolean).join(", ")}</div>{extra?.(i)}</div>
        <span className="price">{ghs(l.priceMinor * l.qty)}</span>
      </div>
    ))}
  </div>
);

type T = { itemsMinor: number; deliveryMinor: number; feeMinor: number; totalMinor: number };
/** The same lines, in the same order, wherever an order's money is shown. */
export const Sums = ({ t, method, label }: { t: T; method: string | null; label: string }) => (
  <dl className="sum">
    <div><dt>Items</dt><dd>{ghs(t.itemsMinor)}</dd></div>
    <div><dt>Delivery</dt><dd>{method === "delivery_paid" ? ghs(t.deliveryMinor) : method === "pickup" ? "Pickup, free" : method === "arrange_later" ? "Not included" : "Choose above"}</dd></div>
    {t.feeMinor > 0 && <div><dt>Payment fee</dt><dd>{ghs(t.feeMinor)}</dd></div>}
    <div className="total"><dt>{label}</dt><dd>{ghs(t.totalMinor)}</dd></div>
  </dl>
);
