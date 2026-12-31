import { appendFile, mkdir, readFile } from "node:fs/promises";
import { db } from "../db/client.ts";
import { practice, testSite } from "../practice.ts";

export type Message = { channel: "sms" | "email"; to: string; subject?: string; text: string };
const FILE = ".data/messages.jsonl";

/** No SMS or email company is connected yet. On this machine, and on the test site, they are kept and shown at /dev/inbox instead. */
export async function send(m: Message) {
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
