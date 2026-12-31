import { expect, test, type Page } from "@playwright/test";

const SHOP = "/s/adwoas-closet";
const type = async (page: Page, code: string) => {
  await page.getByLabel("Heard a code on the live?").fill(code);
  await page.getByRole("button", { name: "Find it" }).click();
};

test.beforeEach(({ page }) => { page.on("pageerror", (e) => { throw e; }); });

test("a buyer hears a code and finds the item", async ({ page }) => {
  await page.goto(SHOP);
  await expect(page.getByText("On the live now")).toBeVisible();
  await type(page, "d 4");
  await expect(page.getByRole("heading", { name: "Printed blouse" })).toBeVisible();
  await expect(page.getByText("GHS 95.00")).toBeVisible();
  await page.getByRole("radio", { name: "XL" }).check();
  await expect(page.getByRole("radio", { name: "XL" })).toBeChecked();
  await page.getByRole("link", { name: /Next D05/ }).click();
  await expect(page.getByRole("heading", { name: "Woven half-moon bag" })).toBeVisible();
  await page.getByRole("link", { name: /Back to/ }).click();
  await expect(page.getByText("On the live now")).toBeVisible();
});

test("a code from two lives asks which one", async ({ page }) => {
  await page.goto(SHOP);
  await type(page, "D07");
  await expect(page.getByRole("heading", { name: /used in 2 lives/ })).toBeVisible();
  await page.getByRole("link", { name: /Friday/ }).click();
  await expect(page.getByRole("heading", { name: "Lined denim jacket" })).toBeVisible();
});

test("wrong codes, items and shops get a helpful page and the right status", async ({ page }) => {
  for (const [path, words] of [[`${SHOP}/Z99`, "No item has this code"], [`${SHOP}/%3Cscript%3E`, "No item has this code"], [`${SHOP}/p/nope`, "This item isn’t on sale"], ["/s/no-such-shop", "We can’t find that shop"], ["/nothing/here", "This page doesn’t exist"]] as const) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(404);
    await expect(page.getByRole("heading", { name: words })).toBeVisible();
  }
});

test("sold out sizes can't be picked, and a sold out item says so", async ({ page }) => {
  await page.goto(`${SHOP}/D06`);
  await expect(page.getByRole("radio", { name: "40" })).toBeDisabled();
  await page.goto(`${SHOP}/D03`);
  await expect(page.getByText("Sold out.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "See what’s still on sale" })).toBeVisible();
});

test("finding an item works before any script loads", async ({ browser, baseURL }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false, baseURL })).newPage();
  await page.goto(SHOP);
  await type(page, "d1");
  await expect(page.getByRole("heading", { name: "One-shoulder print dress" })).toBeVisible();
});

test("pages fit the screen, controls are big enough and photos load", async ({ page }) => {
  for (const path of [SHOP, `${SHOP}/D07`, `${SHOP}/D01`, `${SHOP}/D06`, `${SHOP}/D03`, `${SHOP}/Z99`]) {
    await page.goto(path);
    await page.evaluate(async () => { for (const i of document.images) { i.loading = "eager"; await i.decode(); } });
    const bad = await page.evaluate(() => {
      const out: string[] = [];
      if (document.documentElement.scrollWidth > innerWidth) out.push(`sideways scroll ${document.documentElement.scrollWidth}`);
      for (const e of document.querySelectorAll("a,button,input:not([type=radio]),.options label")) {
        const r = e.getBoundingClientRect();
        if (r.height < 43.5 || r.width < 43.5) out.push(`small: ${e.textContent} ${r.width}x${r.height}`);
      }
      for (const e of document.querySelectorAll(".sign,.price,h1")) if (e.scrollWidth > e.clientWidth + 8 && getComputedStyle(e).display !== "inline") out.push(`cut off: ${e.textContent}`);
      return out;
    });
    expect(bad, path).toEqual([]);
  }
});

test("pages carry the safety headers and are never stored; photos are", async ({ request }) => {
  const h = (await request.get(SHOP)).headers();
  expect(h["cache-control"]).toBe("no-store");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect((await request.get("/media/sample/d01.webp")).headers()["cache-control"]).toContain("immutable");
  const size = async (at: string) => (await (await request.get(at)).body()).length;
  expect(await size("/media/small/sample/d07.webp")).toBeLessThan(60_000);
  expect(await size("/media/mid/sample/d07.webp")).toBeLessThan(await size("/media/sample/d07.webp"));
  for (const p of ["/media/../.env", "/media/..%2f..%2f.env", "/media/sample/none.webp", "/media/small/sample/none.webp", "/media/small/../.env"]) expect((await request.get(p)).status(), p).toBe(404);
});
