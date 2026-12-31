import { appendFile, mkdir, readFile } from "node:fs/promises";
import { isLocal } from "../config.ts";

export type Message = { channel: "sms" | "email"; to: string; subject?: string; text: string };
const FILE = ".data/messages.jsonl";

/** No SMS or email company is connected yet. On this machine messages go to a file, shown at /dev/inbox. */
export async function send(m: Message) {
  if (process.env.MESSAGES !== "local" || !isLocal()) throw new Error("No message provider is connected");
  await mkdir(".data", { recursive: true });
  await appendFile(FILE, JSON.stringify({ ...m, at: new Date().toISOString() }) + "\n");
}

export async function localInbox(): Promise<(Message & { at: string })[]> {
  if (process.env.MESSAGES !== "local" || !isLocal()) return [];
  const text = await readFile(FILE, "utf8").catch(() => "");
  return text.trim().split("\n").filter(Boolean).slice(-40).reverse().map((l) => JSON.parse(l));
}
