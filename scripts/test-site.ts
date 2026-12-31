import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import pg from "pg";
import { migrate } from "../server/db/migrate.ts";
import { testSite } from "../server/practice.ts";
import { makeOwner } from "../server/staff/owner.ts";

/** Starts the hosted test version: sets up its own database, fills it with invented data, then runs the website and worker together. */
const env = process.env, url = env.OWNER_DATABASE_URL, secret = env.AUTH_SECRET;
if (!testSite() || !url || !secret || secret.length < 32) throw new Error("Set TEST_SITE_CODE (10 letters or more), OWNER_DATABASE_URL and AUTH_SECRET");
if (env.PAYSTACK_SECRET_KEY) throw new Error("The test version never talks to Paystack");
env.APP_URL ??= env.RENDER_EXTERNAL_URL;
Object.assign(env, { NODE_ENV: "production", MESSAGES: "local", PAYMENTS: "local", MEDIA_DIR: "media", BEHIND_PROXY: env.BEHIND_PROXY ?? "1" });

console.log((await migrate(url)).join("\n") || "Database is up to date");
const db = new pg.Client({ connectionString: url });
await db.connect();
for (const [name, role] of [["web", "app_tenant"], ["auth", "app_auth"], ["platform", "app_platform"], ["staff", "app_staff"]] as const) {
  const login = `dwalive_${name}`, password = createHmac("sha256", secret).update(login).digest("hex"), to = new URL(url);
  if (!(await db.query("select 1 from pg_roles where rolname = $1", [login])).rowCount) await db.query(`create role ${login} login in role ${role}`);
  await db.query(`alter role ${login} password '${password}'`);
  [to.username, to.password] = [login, password];
  env[name === "web" ? "DATABASE_URL" : `${name.toUpperCase()}_DATABASE_URL`] = to.href;
}
await db.query("create table if not exists test_files (name text primary key, body bytea not null, at timestamptz not null default now())");
await db.query("grant select, insert, update on test_files to app_tenant");
const run = (file: string) => execFileSync(process.execPath, [file], { stdio: "inherit" });
run("scripts/seed.ts");
if (!(await db.query("select 1 from orders limit 1")).rowCount) run("scripts/sample-orders.ts");
if (!(await db.query("select 1 from platform_staff limit 1")).rowCount) await makeOwner(url, "owner@example.com", "Owner");
await db.end();
delete env.OWNER_DATABASE_URL; // the running site has only its limited logins

await import("../server/web.ts");
await import("../server/worker/main.ts");
