import { expect, test } from "@playwright/test";
import { fits, openShop, signIn, unique } from "./helpers";

test("a seller sets up a live, and the buyer's page follows without being touched", async ({ page, browser }) => {
  test.setTimeout(40_000);
  const shop = await openShop(`live-${unique()}`, [["Red dress", 10000, "Size", { S: 1, M: 2 }], ["Blue bag", 5000, "", { "": 3 }], ["Heels", 7000, "Size", { "38": 1 }]]);
  await signIn(page, shop.email);
  await page.getByRole("link", { name: "Live", exact: true }).click();
  await page.getByRole("link", { name: "Set up a new live" }).click();
  for (const t of ["Red dress", "Blue bag", "Heels"]) await page.locator(".picker").getByRole("button", { name: t }).click();
  await expect(page.getByLabel("Code for Heels")).toHaveValue("D03");
  await page.getByRole("button", { name: "Move Heels up" }).click();
  await expect(page.getByLabel("Code for Heels")).toHaveValue("D02");
  expect(await fits(page)).toBe(true);
  await page.getByRole("button", { name: "Publish codes" }).click();
  await expect(page.getByRole("heading", { name: "Your codes are ready." })).toBeVisible();
  await page.getByRole("link", { name: "Code sheet" }).click();
  await expect(page).toHaveURL(/sheet$/);
  await expect(page.getByText("D02")).toBeVisible();
  await page.getByRole("link", { name: "Back" }).click();

  const buyer = await (await browser.newContext()).newPage();
  await buyer.goto(`/s/${shop.slug}`);
  await expect(buyer.getByText("On the live now")).toHaveCount(0);
  await page.getByRole("button", { name: "I’m going live now" }).click();
  await expect(buyer.locator(".hero")).toContainText("D01");
  await page.getByRole("button", { name: /Show next product/ }).click();
  await expect(buyer.locator(".hero")).toContainText("D02");
  await expect(buyer.locator(".hero")).toContainText("Heels");
  expect(await fits(page)).toBe(true);
  await page.getByRole("button", { name: "End live" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "End live" }).click();
  await expect(page.getByText("Still selling")).toBeVisible();
  await expect(buyer.locator(".hero")).toHaveCount(0);
  await buyer.getByLabel("Heard a code on the live?").fill("d2");
  await buyer.getByRole("button", { name: "Find it" }).click();
  await expect(buyer.getByRole("heading", { name: "Heels" })).toBeVisible();
});
