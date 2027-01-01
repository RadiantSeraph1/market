import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";
import { isLocal } from "./config.ts";
import { db } from "./db/client.ts";

/** A hosted copy for trying things out: invented data, pretend payments, no real messages. Everything on it sits behind this passcode (web.ts). */
export const testSite = () => (process.env.TEST_SITE_CODE ?? "").length >= 10;
/** The real site before it opens: real accounts and messages, Paystack's test money. Closed to everyone without this passcode. */
const notOpen = () => (process.env.PRIVATE_SITE_CODE ?? "").length >= 10;
export const entryCode = () => (testSite() ? process.env.TEST_SITE_CODE! : notOpen() ? process.env.PRIVATE_SITE_CODE! : null);
/** Where the pretend payment page and message inbox may exist. Never on a real site. */
export const practice = () => isLocal() || testSite();

/** Small files. A folder on this machine; on the test site a table, because its disk is wiped at every restart. */
export async function getFile(path: string): Promise<Buffer | null> {
  if (testSite()) return (await db().pool.query("select body from test_files where name = $1", [path])).rows[0]?.body ?? null;
  return readFile(path).catch((e) => { if (e.code === "ENOENT") return null; throw e; });
}
export async function putFile(path: string, body: Uint8Array | string) {
  if (testSite()) return void (await db().pool.query("insert into test_files (name, body) values ($1, $2) on conflict (name) do update set body = excluded.body", [path, Buffer.from(body)]));
  await mkdir(dirname(path), { recursive: true });
  // Written beside its place, then moved in, so nobody is ever sent half a file.
  const part = `${path}.${randomUUID()}.part`;
  await writeFile(part, body);
  await rename(part, path);
}
