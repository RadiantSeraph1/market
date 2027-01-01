import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import pg from "pg";

/** The site as it is packed for Vercel: run from its own folder, with no worker and no open streams, on a database of its own. */
test.describe.configure({ mode: "serial" });
const PORT = 3130, HOME = `http://127.0.0.1:${PORT}`, owner = process.env.OWNER_DATABASE_URL ?? "postgres://postgres@127.0.0.1:5433/dwalive";
const name = `dwalive_hosted_${process.pid}`, url = Object.assign(new URL(owner), { pathname: `/${name}` }).href;
let dir = "", site: ChildProcess, said = "";
test.use({ baseURL: HOME });

test.beforeAll(async () => {
  test.setTimeout(60_000);
  const secret = "h".repeat(40), admin = new pg.Client({ connectionString: owner });
  await admin.connect(); await admin.query(`create database ${name}`); await admin.end();
  dir = mkdtempSync(join(tmpdir(), "dwalive-"));
  const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, VERCEL: "1", VERCEL_ENV: "production", DATABASE_URL: url, AUTH_SECRET: secret, CRON_SECRET: "daily", FIRST_OWNER_EMAIL: "first@example.com", APP_URL: HOME, MESSAGES: "local", PAYMENTS: "local", MEDIA_DIR: join(dir, "media"), PORT: String(PORT) };
  // Twice, because every later update runs it again.
  for (let i = 0; i < 2; i++) execFileSync(process.execPath, ["scripts/vercel.ts"], { env });
  execFileSync(process.execPath, ["scripts/seed.ts"], { env: { ...env, VERCEL: undefined, OWNER_DATABASE_URL: url } });
  // Copied away from the project, so a file missing from the pack can't be found by luck.
  cpSync(resolve(".vercel/output"), dir, { recursive: true });
  writeFileSync(join(dir, "serve.mjs"), `import http from "node:http"; import fs from "node:fs"; import path from "node:path";
    const TYPE = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
    process.chdir("functions/index.func"); const { default: visit } = await import("./functions/index.func/build/server/hosted.js");
    console.log("left in memory:", Object.keys(process.env).filter((k) => process.env[k].includes("postgres@")).join() || "none");
    http.createServer((q, s) => { const f = path.join("../../static", path.normalize(q.url.split("?")[0])); if (fs.statSync(f, { throwIfNoEntry: false })?.isFile()) { s.setHeader("content-type", TYPE[path.extname(f)] ?? "application/octet-stream"); return fs.createReadStream(f).pipe(s); } void visit(q, s); }).listen(${PORT}, "127.0.0.1");`);
  site = spawn(process.execPath, ["serve.mjs"], { cwd: dir, env });
  for (const o of [site.stdout!, site.stderr!]) o.on("data", (d) => { said += d; });
  await expect.poll(() => fetch(`${HOME}/healthz`).then((r) => r.status, () => 0), { timeout: 15_000, message: said }).toBe(200);
});
test.afterAll(async () => {
  site?.kill();
  const admin = new pg.Client({ connectionString: owner });
  await admin.connect(); await admin.query(`drop database if exists ${name} with (force)`); await admin.end();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

test("a buyer pays and sees it confirmed, with no worker running", async ({ page }) => {
  await page.goto("/s/adwoas-closet/p/" + (await db("select id from products where title = 'Wireless headset'")));
  await expect.poll(() => page.locator(".buyer img, main img").first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0); // the packed photo tools work
  await page.getByRole("button", { name: "Buy now" }).click();
  await page.getByRole("radio", { name: /Pick/ }).check();
  await page.getByLabel("Name", { exact: true }).fill("Ama Hosted");
  await page.getByLabel("Phone number").fill("024 123 9999");
  await page.getByRole("button", { name: /^Pay GHS/ }).click();
  await page.getByRole("button", { name: "Payment works" }).click();
  await expect(page.getByText(/^Paid/).first()).toBeVisible({ timeout: 12_000 });
  await expect.poll(() => db("select status::text from messages_outbox where template = 'paid'")).toBe("sent");
});

test("the shop page follows the live by asking", async ({ page }) => {
  const stream = page.waitForResponse((r) => r.url().endsWith("/now"));
  await page.goto("/s/adwoas-closet");
  expect((await stream).status()).toBe(204);
  const hero = page.locator(".hero"), was = await hero.innerText();
  const [live, item] = (await rows("select s.id, (select i.id from live_sale_items i where i.live_sale_id = s.id and i.id is distinct from s.spotlight_item_id order by i.position desc limit 1) as item from live_sales s where s.status = 'live' limit 1")).map((r) => [r.id, r.item])[0]!;
  await rows("update live_sales set spotlight_item_id = $2 where id = $1", [live, item]);
  await expect.poll(() => hero.innerText(), { timeout: 9000 }).not.toBe(was);
});

test("only the limited logins stay in memory, and the daily check needs its secret", async () => {
  expect(said).toContain("left in memory: none");
  expect((await fetch(`${HOME}/chores`)).status).toBe(404);
  expect((await fetch(`${HOME}/chores`, { headers: { authorization: "Bearer undefined" } })).status).toBe(404);
  expect((await fetch(`${HOME}/chores`, { headers: { authorization: "Bearer daily" } })).status).toBe(200);
  expect(await db("select u.email from platform_staff p join users u on u.id = p.user_id where role = 'owner'")).toBe("first@example.com");
});

async function rows(q: string, v: unknown[] = []) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try { return (await c.query(q, v)).rows; } finally { await c.end(); }
}
const db = async (q: string) => Object.values((await rows(q))[0] ?? {})[0] as string;
