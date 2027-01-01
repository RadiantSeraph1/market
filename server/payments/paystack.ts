import { createHmac, timingSafeEqual } from "node:crypto";
import type { Check, Provider, RefundState } from "./provider.ts";

const API = "https://api.paystack.co";
export class PaystackError extends Error {
  code: string;
  constructor(status: number, code: string, message: string) { super(`Paystack ${status}: ${message}`); this.code = code; }
}

function secret() {
  const key = process.env.PAYSTACK_SECRET_KEY ?? "";
  // Real money needs the owner's go-ahead and Paystack's written approval, so a live key is refused, not just discouraged.
  if (!key.startsWith("sk_test_")) throw new Error("Only a Paystack test key (sk_test_…) is accepted");
  return key;
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${secret()}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  const j = (await r.json().catch(() => null)) as { status?: boolean; message?: string; code?: string; data?: T } | null;
  if (!r.ok || !j?.status) throw new PaystackError(r.status, j?.code ?? "", j?.message ?? "no answer");
  return j.data as T;
}

type Txn = { id: number; status: string; domain: string; amount: number; currency: string; fees: number | null; channel: string | null; subaccount?: { subaccount_code?: string } | null };
export function readTransaction(t: Txn): Check {
  if (t.status === "success")
    return { state: "success", txn: String(t.id), account: t.subaccount?.subaccount_code ?? "", environment: t.domain, amountMinor: Number(t.amount), currency: t.currency, feeMinor: Number(t.fees ?? 0), channel: t.channel };
  if (t.status === "abandoned") return { state: "unpaid" };
  if (["ongoing", "pending", "processing", "queued"].includes(t.status)) return { state: "pending" };
  if (["failed", "reversed"].includes(t.status)) return { state: "failed" };
  throw new Error(`Paystack sent an unknown status: ${t.status}`);
}
const REFUND: Record<string, RefundState> = { pending: "pending", processing: "pending", processed: "processed", failed: "failed", "needs-attention": "needs_attention" };
const refundState = (s: string) => { const r = REFUND[s]; if (!r) throw new Error(`Paystack sent an unknown refund status: ${s}`); return r; };

export function readSigned(body: Buffer, signature: string | null, key: string) {
  if (!signature || !/^[0-9a-f]{128}$/.test(signature)) return null;
  if (!timingSafeEqual(createHmac("sha512", key).update(body).digest(), Buffer.from(signature, "hex"))) return null;
  const e = JSON.parse(body.toString("utf8")) as { event?: string; data?: { reference?: string; transaction_reference?: string } };
  return { type: String(e.event ?? "unknown"), reference: e.data?.transaction_reference ?? e.data?.reference ?? null };
}

export function paystack(): Provider {
  secret();
  return {
    name: "paystack",
    environment: "test",
    async start(s) {
      const d = await call<{ authorization_url: string }>("/transaction/initialize", {
        email: s.email, amount: String(s.amountMinor), currency: "GHS", reference: s.reference, callback_url: s.returnUrl,
        channels: ["mobile_money", "card"], subaccount: s.account, bearer: "subaccount", metadata: JSON.stringify({ order: s.orderNumber }),
      });
      return d.authorization_url;
    },
    async check(reference) {
      try { return readTransaction(await call<Txn>(`/transaction/verify/${encodeURIComponent(reference)}`)); }
      catch (e) { if (e instanceof PaystackError && (e.code === "transaction_not_found" || /reference not found/i.test(e.message))) return { state: "missing" }; throw e; }
    },
    async refund(r) {
      const d = await call<{ id: number; status: string }>("/refund", { transaction: r.txn, amount: String(r.amountMinor), merchant_note: r.key });
      return { id: String(d.id), state: refundState(d.status) };
    },
    async checkRefund(id) { return refundState((await call<{ status: string }>(`/refund/${encodeURIComponent(id)}`)).status); },
    readWebhook: (body, signature) => readSigned(body, signature, secret()),
  };
}
