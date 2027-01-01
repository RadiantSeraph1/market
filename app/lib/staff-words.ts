export const CASE: Record<string, [string, string]> = {
  paid_no_stock: ["Paid late, sold out", "The seller has 24 hours to send one. After that a refund is put forward by itself."],
  paid_after_cancel: ["Paid after cancelling", "The seller has 24 hours to send it. After that a refund is put forward by itself."],
  duplicate_charge: ["Paid twice", "A refund of the second payment is put forward by itself."],
  amount_mismatch: ["Payment didn’t match", "Paystack’s amount or account is different from the order. The order was not marked paid. Look it up in Paystack."],
  settlement_mismatch: ["Payout didn’t match", "Compare the payout with Paystack."],
  unknown_reference: ["Unknown payment", "Paystack told us about a payment we never started."],
};
export const REFUND: Record<string, string> = { requested: "Waiting for approval", approved: "Approved, about to be sent", pending: "With Paystack", needs_attention: "Needs a person", processed: "Sent back", rejected: "Turned down", failed: "Didn’t go through" };
export const EVENT: Record<string, string> = { placed: "Order placed", cancelled: "Buyer cancelled", expired: "Not paid in time", refund_asked: "Refund asked for", refund_rejected: "Refund turned down", refund_done: "Refunded", late_accepted: "Seller chose to send it", problem: "Buyer reported a problem", fulfilment: "Moved to", payment: "Payment" };
export const plain = (s: string) => s.replace(/[_.]/g, " ");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const DID: Record<string, string> = { "order.saw_contact": "Looked at a buyer’s name and phone" };
export const did = (a: string) => DID[a] ?? cap(plain(a));
export const state = (o: { payment: string; status: string; stock: string; fulfilment: string }) => o.stock === "conflict" && o.payment === "paid" ? "Paid late" : o.payment === "pending" ? (o.status === "pending_payment" ? "Not paid yet" : cap(plain(o.status))) : o.payment === "paid" ? `Paid, ${plain(o.fulfilment)}` : cap(plain(o.payment));
