import { appendFile, mkdir, readFile } from "node:fs/promises";
import { ghanaLocal } from "../auth/phone.ts";
import { db } from "../db/client.ts";
import { practice, testSite } from "../practice.ts";

export type Message = { channel: "sms" | "email"; to: string; subject?: string; text: string; code?: boolean; id?: string };
const FILE = ".data/messages.jsonl";

async function post(who: string, url: string, headers: Record<string, string>, body: unknown) {
  // The error must never carry the address: mNotify's key is part of it.
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) }).catch(() => { throw new Error(`${who} could not be reached`); });
  const j = (await r.json().catch(() => ({}))) as { message?: unknown; status?: string; code?: string | number; summary?: { total_sent?: number; total_rejected?: number } };
  if (!r.ok) throw new Error(`${who} ${r.status}: ${JSON.stringify(j.message ?? "no reason given").slice(0, 200)}`);
  return j;
}
const need = (name: string) => { const v = process.env[name]; if (!v) throw new Error(`No message provider is connected (${name})`); return v; };

async function email(m: Message) {
  const key = need("RESEND_API_KEY"), from = need("EMAIL_FROM");
  await post("Resend", "https://api.resend.com/emails", { Authorization: `Bearer ${key}`, ...(m.id ? { "Idempotency-Key": m.id } : {}) }, { from, to: [m.to], subject: m.subject ?? "DwaLive", text: m.text });
}
async function sms(m: Message) {
  const key = need("MNOTIFY_API_KEY"), sender = process.env.SMS_SENDER ?? "DwaLive";
  const j = await post("mNotify", `https://api.mnotify.com/api/sms/quick?key=${encodeURIComponent(key)}`, {}, { recipient: [ghanaLocal(m.to)], sender, message: m.text, is_schedule: false, schedule_date: "", ...(m.code ? { sms_type: "otp" } : {}) });
  // mNotify can answer 200 and still have refused the number or the sender name.
  if (j.status !== "success" || String(j.code) !== "2000" || j.summary?.total_rejected || j.summary?.total_sent === 0) throw new Error(`mNotify did not send it: ${String(j.code ?? "")} ${String(j.message ?? "")}`.slice(0, 200));
}

/** MESSAGES=real sends email through Resend and texts through mNotify. MESSAGES=local sends nothing: on this machine and the test site, messages are shown at /dev/inbox. */
export async function send(m: Message) {
  if (process.env.MESSAGES === "real" && !testSite()) return m.channel === "email" ? email(m) : sms(m);
  if (process.env.MESSAGES !== "local" || !practice()) throw new Error("No message provider is connected");
  if (testSite()) return void (await db().pool.query("insert into test_files (name, body) values ('message/' || gen_random_uuid(), $1)", [Buffer.from(JSON.stringify({ ...m, at: new Date().toISOString() }))]));
  await mkdir(".data", { recursive: true });
  await appendFile(FILE, JSON.stringify({ ...m, at: new Date().toISOString() }) + "\n");
}

export async function localInbox(): Promise<(Message & { at: string })[]> {
  if (process.env.MESSAGES !== "local" || !practice()) return [];
  if (testSite()) return (await db().pool.query("select body from test_files where name like 'message/%' order by at desc limit 40")).rows.map((r) => JSON.parse(r.body.toString()));
  const text = await readFile(FILE, "utf8").catch(() => "");
  return text.trim().split("\n").filter(Boolean).slice(-40).reverse().map((l) => JSON.parse(l));
}
