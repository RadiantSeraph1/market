import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import pg from "pg";
import { codeAt } from "../../server/staff/code";
import { fits, openShop, signIn, unique } from "./helpers";

const url = process.env.OWNER_DATABASE_URL ?? "postgres://postgres@127.0.0.1:5433/dwalive";
async function q(text: string, v: unknown[] = []) { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(text, v)).rows; } finally { await c.end(); } }
/** A staff member who has already passed both steps. */
async function staffed(context: BrowserContext, role: string) {
  const email = `${role}-${unique()}@example.com`, token = randomBytes(32).toString("base64url");
  let [u] = role === "owner" ? await q("select user_id as id from platform_staff where role = 'owner' and revoked_at is null") : [];
  if (!u) {
    [u] = await q("insert into users (name, email, email_verified) values ($1, $2, true) returning id", [`Test ${role}`, email]);
    // Another test may have made the one owner in the same moment.
    await q("insert into platform_staff (user_id, role) values ($1, $2) on conflict do nothing", [u.id, role]);
    if (role === "owner") [u] = await q("select user_id as id from platform_staff where role = 'owner' and revoked_at is null");
  }
  await q("insert into staff_sessions (token_hash, user_id, passed_at, fresh_until) values ($1, $2, now(), now() + interval '5 minutes')", [createHash("sha256").update(token).digest(), u.id]);
  await context.addCookies([{ name: "staff", value: token, domain: "127.0.0.1", path: "/staff" }]);
}
const inbox = (to: string) => readFileSync(".data/messages.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((m) => m.to === to).map((m) => m.text as string);
async function confirm(page: Page, open: string, why: string, go: string) {
  await page.getByRole("button", { name: open, exact: true }).first().click();
  const box = page.locator("dialog[open]");
  if (why) await box.locator("[name=why]").fill(why);
  await box.getByRole("button", { name: go }).click();
  await expect(box).toBeHidden();
}

test("the owner invites someone, who sets up their second step and sees only their part", async ({ page, browser }) => {
  test.setTimeout(45_000);
  await staffed(page.context(), "owner");
  const email = `new-${unique()}@example.com`;
  await page.goto("/staff/people");
  await page.getByRole("button", { name: "Invite someone" }).click();
  const box = page.locator("dialog[open]");
  await box.getByLabel("Email").fill(email);
  await box.getByRole("checkbox", { name: /support/ }).check();
  await box.getByRole("button", { name: "Send the invitation" }).click();
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  expect(await fits(page)).toBe(true);

  const p = await (await browser.newContext({ viewport: page.viewportSize() })).newPage();
  await p.goto("/staff/orders");
  await expect(p).toHaveURL(/staff\/sign-in/);
  await p.getByLabel("Email").fill(email);
  await p.getByRole("button", { name: "Send my code" }).click();
  await expect(p.getByRole("heading", { name: "Type the code we sent" })).toBeVisible();
  await p.getByLabel("6-digit code").fill(inbox(email).at(-1)!.match(/\d{6}/)![0]);
  await p.getByRole("button", { name: "Continue" }).click();
  await expect(p.getByRole("heading", { name: "Protect your account" })).toBeVisible();
  await p.goto("/staff/orders"); // the second step cannot be walked around
  await expect(p).toHaveURL(/second-step/);
  const typed = (await p.locator(".secret").innerText()).replace(/\s/g, "");
  const bits = [...typed].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const secret = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  expect(await fits(p)).toBe(true);
  await p.getByLabel("Code").fill(codeAt(secret, Math.floor(Date.now() / 30_000)));
  await p.getByRole("button", { name: "Continue" }).click();
  await expect(p.locator(".codes li")).toHaveCount(10);
  await p.getByRole("link", { name: "I’ve saved them" }).click();
  await expect(p.getByRole("navigation").getByRole("link", { name: "Problems" })).toBeVisible();
  await expect(p.getByRole("link", { name: "Team" })).toHaveCount(0);
  for (const hidden of ["people", "settings", "numbers", "numbers.csv?month=2026-01"]) expect((await p.goto(`/staff/${hidden}`))!.status()).toBe(404);

  await page.reload();
  await page.locator(".row.top", { hasText: email }).getByRole("button", { name: /^More for/ }).click();
  await page.locator("dialog[open]").getByRole("button", { name: "Remove", exact: true }).click();
  const sure = page.locator("dialog[open]").last();
  await sure.locator("[name=why]").fill("Left the team");
  await sure.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText(email, { exact: true })).toHaveCount(0);
  await p.goto("/staff");
  await expect(p).toHaveURL(/sign-in/);
});

test("a buyer’s problem goes from order page to seller to a refund approved by someone else", async ({ page, browser }) => {
  test.setTimeout(60_000);
  const at = { viewport: page.viewportSize() }, shop = await openShop(`help-${unique()}`, [["Green shirt", 8000, "", { "": 4 }]]), n = unique();
  await page.goto(`/s/${shop.slug}`);
  await page.getByRole("link", { name: /Green shirt/ }).click();
  await page.getByRole("button", { name: "Buy now" }).click();
  await page.getByRole("radio", { name: /Pick/ }).check();
  await page.getByLabel("Name", { exact: true }).fill("Esi");
  await page.getByLabel("Phone number").fill(`024${n}`);
  await page.getByRole("button", { name: "Pay GHS 80.00" }).click();
  await page.getByRole("button", { name: "Payment works" }).click();
  await expect(page.locator(".field.leaf")).toContainText("Paid", { timeout: 12_000 });
  await page.getByText("Something is wrong").click();
  await page.getByLabel("What’s wrong?").selectOption("Wrong item or size");
  await page.getByLabel("Tell us more").fill("They gave me a blue one");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator(".talk")).toContainText("They gave me a blue one");
  expect(await fits(page)).toBe(true);

  const [o] = await q("select o.id, o.number from orders o join shops s on s.id = o.shop_id where s.slug = $1", [shop.slug]);
  const s = await (await browser.newContext(at)).newPage();
  await signIn(s, shop.email);
  await expect(s.getByRole("heading", { name: /to pack/ })).toBeVisible();
  await s.goto(`/sell/orders/${o.id}`);
  await s.getByLabel("Your answer").fill("Sorry, I will refund you");
  await s.getByRole("button", { name: "Send", exact: true }).click();
  await expect(s.locator(".talk")).toContainText("I will refund you");

  const help = await (await browser.newContext(at)).newPage(), money = await (await browser.newContext(at)).newPage();
  await staffed(help.context(), "support"); await staffed(money.context(), "finance");
  await help.goto(`/staff/orders?find=${o.number}`);
  await help.locator(".list .row").click();
  await help.getByRole("button", { name: "Show name and phone" }).click();
  await expect(help.getByText("Esi")).toBeVisible();
  await confirm(help, "Ask for a refund", "Seller agreed", "Ask for a refund");
  await expect(help.getByText("Waiting for approval")).toBeVisible();
  expect(await fits(help)).toBe(true);
  await help.goto("/staff/money");
  await expect(help.locator(".row.top", { hasText: o.number }).getByRole("button", { name: "Approve" })).toHaveCount(0);

  await money.goto("/staff/money");
  const row = money.locator(".row.top", { hasText: o.number });
  await row.getByRole("button", { name: "Approve" }).click();
  await money.locator("dialog[open] [name=why]").fill("Checked the messages");
  await money.locator("dialog[open]").getByRole("button", { name: "Send GHS 80.00" }).click();
  await expect(row.getByRole("button", { name: "Approve" })).toHaveCount(0);
  expect(await fits(money)).toBe(true);
  await expect.poll(async () => (await q("select payment_status from orders where id = $1", [o.id]))[0].payment_status, { timeout: 25_000 }).toBe("refunded");
});

test("a reported item is taken down, and a paused shop stops selling", async ({ page, browser }) => {
  test.setTimeout(45_000);
  const shop = await openShop(`rep-${unique()}`, [["Copy bag", 9000, "", { "": 4 }], ["Plain hat", 3000, "", { "": 4 }]]);
  await page.goto(`/s/${shop.slug}`);
  await page.getByRole("link", { name: /Copy bag/ }).click();
  await page.getByText("Report this item").click();
  await page.getByLabel("What’s wrong with it?").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Send to DwaLive" }).click();
  await expect(page.getByText("A person at DwaLive will look at it")).toBeVisible();
  const item = page.url();

  const s = await (await browser.newContext({ viewport: page.viewportSize() })).newPage();
  await staffed(s.context(), "moderation");
  const [{ id }] = await q("select id from shops where slug = $1", [shop.slug]);
  await s.goto(`/staff/shops/${id}`);
  await s.locator(".row", { hasText: "Copy bag" }).getByRole("button", { name: "Take down" }).click();
  await s.locator("dialog[open] [name=why]").fill("Copied brand");
  await s.locator("dialog[open]").getByRole("button", { name: "Take down" }).click();
  await expect(s.getByText("Taken down")).toBeVisible();
  expect((await page.goto(item))!.status()).toBe(404);
  await confirm(s, "Pause this shop", "Selling copies", "Pause this shop");
  await expect(s.getByText("Selling copies")).toBeVisible();
  expect(await fits(s)).toBe(true);
  await page.goto(`/s/${shop.slug}`);
  await expect(page.getByText("Plain hat")).toHaveCount(0);
});
