/** The only server file the browser may also load: no database, no secrets. */
export const MAX_LINES = 20, MAX_QTY = 10;
export type Method = "pickup" | "arrange_later" | "delivery_paid";
/** What a buyer adds so that, after a 1.95% fee on the full amount, the seller still receives `minor`. Rounded up. */
export const buyerFee = (minor: number) => Math.ceil((minor * 10_000) / (10_000 - 195)) - minor;
export function totals(itemsMinor: number, zoneFeeMinor: number, method: Method | null, buyerPaysFee: boolean) {
  const deliveryMinor = method === "delivery_paid" ? zoneFeeMinor : 0;
  const feeMinor = buyerPaysFee ? buyerFee(itemsMinor + deliveryMinor) : 0;
  return { itemsMinor, deliveryMinor, feeMinor, totalMinor: itemsMinor + deliveryMinor + feeMinor };
}
