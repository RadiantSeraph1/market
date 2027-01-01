import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { fits, openShop, signIn, unique } from "./helpers";

const texts = (to: string) => readFileSync(".data/messages.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((m) => m.to === to).map((m) => m.text as string);
const toPhone = () => { const n = unique(); return { typed: `024 ${n.slice(0, 3)} ${n.slice(3)}`, full: `+23324${n}` }; };
async function buy(page: Page, slug: string, item: string, option?: string) {
  await page.goto(`/s/${slug}`);
  await page.getByRole("link", { name: new RegExp(item) }).first().click();
  if (option) await page.locator(".options label", { hasText: option }).click();
  await page.getByRole("button", { name: "Buy now" }).click();
  await expect(page.getByText("How will you get it?")).toBeVisible();
}
async function who(page: Page, name: string, phone: string) {
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Phone number").fill(phone);
}

test("a guest pays for delivery on their phone, and the seller packs it", async ({ page, browser }) => {
  test.setTimeout(45_000);
  const shop = await openShop(`buy-${unique()}`, [["Red dress", 10000, "Size", { S: 1, M: 2 }], ["Blue bag", 5000, "", { "": 3 }]]);
  await page.goto(`/s/${shop.slug}`);
  await page.getByRole("link", { name: /Blue bag/ }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByRole("link", { name: "Your cart, 1 item" })).toBeVisible();
  await page.goto(`/s/${shop.slug}`);
  await page.getByRole("link", { name: /Red dress/ }).click();
  await page.getByRole("button", { name: "Buy now" }).click();
  await expect(page.getByText("Choose one first.")).toBeVisible();
  await page.locator(".options label", { hasText: "S" }).click();
  await page.getByRole("button", { name: "Buy now" }).click();

  await page.getByRole("button", { name: "Pay GHS 150.00" }).click();
  await expect(page.getByText("Choose how you’ll get it.")).toBeVisible();
  await page.getByRole("radio", { name: /Pay for delivery now/ }).check();
  await page.getByLabel("Your area", { exact: true }).selectOption({ label: "Tema, GHS 30.00" });
  await page.getByLabel("House, street or landmark").fill("House 4, by the school");
  const phone = toPhone();
  await who(page, "Ama Mensah", phone.typed);
  expect(await fits(page)).toBe(true);
  await page.getByRole("button", { name: "Pay GHS 180.00" }).click();
  await expect(page.getByRole("heading", { name: "Pay GHS 180.00" })).toBeVisible();
  await page.getByRole("button", { name: "Payment works" }).click();
  await expect(page.locator(".field.leaf")).toContainText("Paid", { timeout: 12_000 });
  await expect(page.getByText("Delivery is paid: GHS 30.00")).toBeVisible();
  expect(await fits(page)).toBe(true);
  const link = page.url().split("?")[0]!;
  await expect.poll(() => texts(phone.full).some((t) => t.includes(link))).toBe(true);

  const s = await (await browser.newContext({ viewport: page.viewportSize() })).newPage();
  await signIn(s, shop.email);
  await expect(s.getByRole("heading", { name: "1 paid order to pack." })).toBeVisible();
  await s.locator(".card").click();
  await expect(s.getByText("Delivery is PAID: GHS 30.00")).toBeVisible();
  expect(await fits(s)).toBe(true);
  await s.getByRole("button", { name: "It’s packed" }).click();
  await s.getByRole("button", { name: "The rider has it" }).click();
  await expect(s.getByRole("button", { name: "It was delivered" })).toBeVisible();
  await expect.poll(() => texts(phone.full).some((t) => t.includes("on the way"))).toBe(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "On the way to you" })).toBeVisible();
  await s.goto("/sell/money");
  await expect(s.getByText("GHS 176.49").first()).toBeVisible();
  const csv = await s.request.get("/sell/orders.csv");
  expect(await csv.text()).toContain('"Ama Mensah"');
  await s.goto("/sell/products");
  await expect(s.getByText("2 in stock").first()).toBeVisible();
});

test("pickup and arrange-later charge for items only; directions appear after paying", async ({ page }) => {
  const shop = await openShop(`way-${unique()}`, [["Red dress", 10000, "", { "": 5 }]]);
  await buy(page, shop.slug, "Red dress");
  await page.getByRole("radio", { name: /Pick it up/ }).check();
  await expect(page.getByText("Blue gate")).toHaveCount(0);
  await who(page, "Kofi", toPhone().typed);
  await page.getByRole("button", { name: "Pay GHS 100.00" }).click();
  await page.getByRole("button", { name: "Payment works" }).click();
  await expect(page.getByText("Blue gate")).toBeVisible({ timeout: 12_000 });

  await buy(page, shop.slug, "Red dress");
  await page.getByRole("radio", { name: /Arrange delivery later/ }).check();
  await who(page, "Kofi", toPhone().typed);
  await page.getByRole("button", { name: "Pay GHS 100.00" }).click();
  await expect(page.getByText("Tick this so the seller can contact you.")).toBeVisible();
  await page.getByRole("checkbox", { name: /Share my name/ }).check();
  await page.getByRole("button", { name: "Pay GHS 100.00" }).click();
  await page.getByRole("button", { name: "Payment works" }).click();
  await expect(page.getByText("Delivery is not paid yet")).toBeVisible({ timeout: 12_000 });
});

test("a failed payment can be tried again, and an unpaid order cancelled", async ({ page }) => {
  const shop = await openShop(`fail-${unique()}`, [["Red dress", 10000, "", { "": 1 }]]);
  await buy(page, shop.slug, "Red dress");
  await page.getByRole("radio", { name: /Pick it up/ }).check();
  await who(page, "Esi", toPhone().typed);
  await page.getByRole("button", { name: "Pay GHS 100.00" }).click();
  await page.getByRole("button", { name: "Payment fails" }).click();
  await expect(page.getByRole("heading", { name: "The payment didn’t go through" })).toBeVisible({ timeout: 12_000 });
  await page.getByRole("button", { name: "Try again, GHS 100.00" }).click();
  await page.getByRole("button", { name: "Go back without paying" }).click();
  await expect(page.getByRole("heading", { name: "Waiting for your payment" })).toBeVisible({ timeout: 12_000 });
  await page.getByRole("button", { name: "Cancel this order" }).click();
  await expect(page.getByRole("heading", { name: "Order cancelled" })).toBeVisible();
  await page.goto(`/s/${shop.slug}`);
  await expect(page.getByText("1 left")).toBeVisible();
});

test("two buyers, one dress: the second is told before paying", async ({ page, browser }) => {
  const shop = await openShop(`last-${unique()}`, [["Red dress", 10000, "", { "": 1 }]]);
  const other = await (await browser.newContext()).newPage();
  for (const p of [page, other]) { await buy(p, shop.slug, "Red dress"); await p.getByRole("radio", { name: /Pick it up/ }).check(); await who(p, "Yaw", toPhone().typed); }
  await page.getByRole("button", { name: "Pay GHS 100.00" }).click();
  await expect(page.getByRole("heading", { name: "Pay GHS 100.00" })).toBeVisible();
  await other.getByRole("button", { name: "Pay GHS 100.00" }).click();
  await expect(other.getByRole("heading", { name: /just sold out/ })).toBeVisible();
  await expect(other.getByText("Nothing has been charged.")).toBeVisible();
});

test("guessed links, unsigned payment messages and offline checkout are refused", async ({ page, context }) => {
  expect((await page.request.get(`/o/${"A".repeat(32)}`)).status()).toBe(404);
  expect((await page.request.post("/hooks/paystack", { data: { event: "charge.success" } })).status()).toBe(401);
  await page.goto("/o");
  await page.getByLabel("Order number").fill("ZZZZZZ");
  await page.getByLabel("Phone used for the order").fill(toPhone().typed);
  await page.getByRole("button", { name: "Text me the link" }).click();
  await expect(page.getByRole("heading", { name: "Check your texts" })).toBeVisible();
  const shop = await openShop(`off-${unique()}`, [["Red dress", 10000, "", { "": 1 }]]);
  await buy(page, shop.slug, "Red dress");
  await context.setOffline(true);
  await expect(page.getByRole("button", { name: "You’re offline" })).toBeDisabled();
});
