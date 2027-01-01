import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { codeFor, fits, openShop, signIn, unique } from "./helpers";

test("a buyer’s account: saved address, order history, and adding a guest order after proving the phone", async ({ page, browser }) => {
  test.setTimeout(50_000);
  const shop = await openShop(`acc-${unique()}`, [["Gold cap", 4000, "", { "": 9 }]]), n = unique(), email = `buyer-${unique()}@example.com`;
  const order = async (p: typeof page, save: boolean) => {
    await p.goto(`/s/${shop.slug}`);
    await p.getByRole("link", { name: /Gold cap/ }).click();
    await p.getByRole("button", { name: "Buy now" }).click();
    await p.getByRole("radio", { name: /Pay for delivery now/ }).check();
    if (save) {
      await p.getByLabel("Your area", { exact: true }).selectOption({ label: "Tema, GHS 30.00" });
      await p.getByLabel("House, street or landmark").fill("House 9, blue gate");
      await p.getByLabel("Save this address").check();
    }
  };
  const guest = await (await browser.newContext({ viewport: page.viewportSize() })).newPage();
  await order(guest, false);
  await expect(guest.getByLabel("Save this address")).toHaveCount(0);
  await guest.getByLabel("Your area", { exact: true }).selectOption({ label: "Osu, GHS 20.00" });
  await guest.getByLabel("House, street or landmark").fill("Shop 2");
  await guest.getByLabel("Name", { exact: true }).fill("Kojo");
  await guest.getByLabel("Phone number").fill(`024${n}`);
  await guest.getByRole("button", { name: "Pay GHS 60.00" }).click();
  await expect(guest.getByRole("button", { name: "Payment works" })).toBeVisible();

  await page.goto("/account");
  await expect(page).toHaveURL(/account\/sign-in/);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send my code" }).click();
  await page.getByLabel("6-digit code").waitFor();
  await page.getByLabel("6-digit code").fill(codeFor(email));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "No orders here yet" })).toBeVisible();
  await page.getByLabel("Phone you used").fill(`024${n}`);
  await page.getByRole("button", { name: "Text me a code" }).click();
  await expect(page.getByLabel("Code we texted you")).toBeVisible();
  await page.reload();
  await page.getByLabel("Code we texted you").fill(codeFor(`+23324${n}`));
  await page.getByRole("button", { name: "Add my orders" }).click();
  await expect(page.getByText("Added 1 order.")).toBeVisible();
  await expect(page.locator(".list .row")).toHaveCount(1);

  await order(page, true);
  await page.getByLabel("Name", { exact: true }).fill("Kojo");
  await page.getByRole("button", { name: "Pay GHS 70.00" }).click();
  await expect(page.getByRole("button", { name: "Payment works" })).toBeVisible();
  await order(page, false);
  await expect(page.getByLabel("House, street or landmark")).toHaveValue("House 9, blue gate");
  await expect(page.getByRole("button", { name: "Pay GHS 70.00" })).toBeVisible();
  await page.goto("/account");
  await expect(page.getByText("House 9, blue gate")).toBeVisible();
  await expect(page.locator("a.row")).toHaveCount(2);
  expect(await fits(page)).toBe(true);
});

test("installs under the shop’s own name, and offline shows no old prices", async ({ page, context }) => {
  const shop = await openShop(`off-${unique()}`, [["Straw hat", 3500, "", { "": 5 }]]);
  await page.goto(`/s/${shop.slug}`);
  const m = await (await page.request.get((await page.locator("link[rel=manifest]").getAttribute("href"))!)).json();
  expect(m).toMatchObject({ name: `Shop ${shop.slug}`, start_url: `/s/${shop.slug}`, display: "standalone" });
  for (const i of m.icons) expect((await page.request.get(i.src)).status()).toBe(200);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByText("GHS 35.00")).toBeVisible();
  const kept = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat());
  expect(kept.length).toBeGreaterThan(1);
  expect(kept.filter((p) => p !== "/offline.html" && !p.startsWith("/assets/"))).toEqual([]);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
  await expect(page.getByText("GHS 35.00")).toHaveCount(0);
  await context.setOffline(false);
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(page.getByText("GHS 35.00")).toBeVisible();
});

test("a script that isn’t ours can’t run", async ({ page }) => {
  await page.goto("/");
  expect(await page.evaluate(() => { const s = document.createElement("script"); s.textContent = "window.bad = 1"; document.body.append(s); const i = document.createElement("img"); i.setAttribute("onerror", "window.bad = 2"); i.src = "/nothing"; document.body.append(i); return new Promise((r) => setTimeout(() => r((window as { bad?: number }).bad), 400)); })).toBe(undefined);
});

test("no accessibility faults on the pages people use most", async ({ page }) => {
  test.setTimeout(45_000);
  const shop = await openShop(`axe-${unique()}`, [["Red dress", 10000, "Size", { S: 1, M: 0 }]]);
  const check = async (at: string) => {
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(r.violations.map((v) => `${at}: ${v.id}, ${v.nodes[0]!.html.slice(0, 120)}`)).toEqual([]);
  };
  for (const at of ["/", `/s/${shop.slug}`, "/o", "/account/sign-in", "/staff/sign-in"]) { await page.goto(at); await check(at); }
  await page.goto(`/s/${shop.slug}`);
  await page.getByRole("link", { name: /Red dress/ }).click();
  await expect(page.getByRole("button", { name: "Buy now" })).toBeVisible();
  await check("product");
  await page.locator(".options label", { hasText: /^S/ }).first().click();
  await page.getByRole("button", { name: "Buy now" }).click();
  await expect(page.getByText("How will you get it?")).toBeVisible();
  await check("checkout");
  await signIn(page, shop.email);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  for (const at of ["/sell", "/sell/products", "/sell/products/new", "/sell/orders", "/sell/live", "/sell/live/new", "/sell/shop", "/sell/delivery", "/sell/money"]) { await page.goto(at); await check(at); }
});

test.describe("weight", () => {
  test.use({ serviceWorkers: "block" }); // it would answer for files and report their unpacked size
  test("the first load stays small enough for a slow phone", async ({ page, request }, info) => {
    for (const at of ["/", "/s/adwoas-closet"]) {
      await page.goto(at);
      await page.waitForLoadState("networkidle");
      const files = await page.evaluate(() => [...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource")].map((e) => [e.name, (e as PerformanceResourceTiming).encodedBodySize] as const));
      const sum = (photos: boolean) => files.filter(([u]) => u.includes(".webp") === photos).reduce((n, [, s]) => n + s, 0);
      expect(sum(false)).toBeGreaterThan(50_000);
      expect(sum(false)).toBeLessThan(155_000);
      if (at === "/" && info.project.name !== "computer") expect(sum(true)).toBeLessThan(60_000);
      const script = files.filter(([u]) => u.endsWith(".js")).sort((a, b) => b[1] - a[1])[0]![0];
      const plain = (await request.get(script, { headers: { "accept-encoding": "gzip" } })).headers();
      expect([plain["content-encoding"], plain["content-type"]]).toEqual(["gzip", expect.stringContaining("javascript")]);
    }
  });
});
