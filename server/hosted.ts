import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { waitUntil } from "@vercel/functions";
import type { ServerBuild } from "react-router";
import { loginUrls } from "./db/logins.ts";
// @ts-ignore: made by the build, which runs before this file is packed
import * as build from "../build/server/index.js";

/** The site on Vercel (scripts/vercel.ts packs it). There is no worker here: each visit's answer is sent first, then any waiting work is done. */
const env = process.env, url = env.OWNER_DATABASE_URL ?? env.DATABASE_URL;
if (!url || !env.AUTH_SECRET || env.AUTH_SECRET.length < 32) throw new Error("Set AUTH_SECRET and connect a database");
// Pages only ever use the four limited logins. The owner's address leaves memory before the first visit.
for (const k of Object.keys(env)) if (/^(OWNER_DATABASE_URL|DATABASE_|POSTGRES_|PG|NEON_)/.test(k)) delete env[k];
Object.assign(env, loginUrls(url, env.AUTH_SECRET), { NODE_ENV: "production", BEHIND_PROXY: "1", TRUSTED_IP_HEADER: "x-vercel-forwarded-for" });
env.APP_URL ??= `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;

const { website } = await import("./app.ts");
const { chores } = await import("./worker/chores.ts");
const site = website(build as unknown as ServerBuild, false);

const fromVercel = (given = "") => {
  const a = Buffer.from(given), b = Buffer.from(`Bearer ${env.CRON_SECRET}`);
  return !!env.CRON_SECRET && a.length === b.length && timingSafeEqual(a, b);
};
export default async function visit(req: IncomingMessage, res: ServerResponse) {
  const path = (req.url ?? "/").split("?")[0]!;
  // Vercel calls this once a day, so nothing waits for ever in a week with no visitors.
  if (path === "/chores") {
    if (!fromVercel(req.headers.authorization)) return void res.writeHead(404).end();
    await chores(true);
    return void res.writeHead(200).end("done");
  }
  if (!path.startsWith("/media/")) {
    const answered = new Promise<void>((ok) => res.once("close", ok));
    waitUntil(answered.then(() => chores(req.method === "POST" || path.startsWith("/o/"))));
  }
  site(req, res);
}
