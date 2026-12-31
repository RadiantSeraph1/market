import { getFile, putFile } from "../practice.ts";
import type { Check, Provider, Start } from "./provider.ts";

/** A stand-in for the payment company on this machine and the test site. Each payment is a small file both the website and the worker can read. */
type Saved = Start & { state: Check["state"] };
const DIR = ".data/payments";
const path = (ref: string) => { if (!/^[\w-]+$/.test(ref)) throw new Error("bad reference"); return `${DIR}/${ref}.json`; };
export const readLocal = async (ref: string): Promise<Saved | null> => JSON.parse((await getFile(path(ref)))?.toString() ?? "null");
export const saveLocal = (s: Saved) => putFile(path(s.reference), JSON.stringify(s));
export const local: Provider = {
  name: "local",
  environment: "test",
  async start(s) {
    if (await readLocal(s.reference)) throw new Error("duplicate reference");
    await saveLocal({ ...s, state: "unpaid" });
    return `${new URL(s.returnUrl).origin}/dev/pay/${s.reference}`;
  },
  async check(reference) {
    const s = await readLocal(reference);
    if (!s) return { state: "missing" };
    if (s.state !== "success") return { state: s.state };
    return { state: "success", txn: `local-${reference}`, account: s.account, environment: "test", amountMinor: s.amountMinor, currency: "GHS", feeMinor: Math.round(s.amountMinor * 0.0195), channel: "mobile_money" };
  },
  async refund(r) { return { id: `local-${r.key}`, state: "pending" }; },
  async checkRefund() { return "processed"; },
  readWebhook: () => null,
};
