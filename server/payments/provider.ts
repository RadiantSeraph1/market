import { isLocal } from "../config.ts";
import { entryCode, practice } from "../practice.ts";
import { local } from "./local.ts";
import { paystack } from "./paystack.ts";

export type Start = { reference: string; amountMinor: number; email: string; account: string; returnUrl: string; orderNumber: string };
export type Paid = { txn: string; account: string; environment: string; amountMinor: number; currency: string; feeMinor: number; channel: string | null };
/** `unpaid`: the page was opened and left, and can still be used. `failed`: that attempt is over. */
export type Check = ({ state: "success" } & Paid) | { state: "pending" | "unpaid" | "failed" | "missing" };
export type RefundState = "pending" | "processed" | "failed" | "needs_attention";
export type Refund = { id: string; state: RefundState };

export interface Provider {
  name: string;
  environment: "test" | "live";
  /** Returns the address of the provider's own payment page. */
  start(s: Start): Promise<string>;
  check(reference: string): Promise<Check>;
  refund(r: { txn: string; amountMinor: number; key: string }): Promise<Refund>;
  checkRefund(id: string): Promise<RefundState>;
  /** Null unless the message is truly signed by the provider. */
  readWebhook(body: Buffer, signature: string | null): { type: string; reference: string | null } | null;
}

export function provider(): Provider {
  const which = process.env.PAYMENTS;
  if (which === "local" && practice()) return local;
  if (which === "paystack") {
    const p = paystack();
    // Anyone can "pay" with Paystack's published test cards, so an open shop would be giving its goods away.
    if (p.environment === "test" && !isLocal() && !entryCode()) throw new Error("Test payments need PRIVATE_SITE_CODE");
    return p;
  }
  throw new Error("No payment provider is connected");
}
export const paymentsReady = () => { try { return !!provider(); } catch { return false; } };
