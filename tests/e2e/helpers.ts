import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

/** The newest code "sent" to this person. Nothing really leaves the machine. */
export function codeFor(to: string) {
  const all = readFileSync(".data/messages.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return all.findLast((m) => m.to === to).text.match(/\d{6}/)[0] as string;
}
export const unique = () => String(process.hrtime.bigint() % 10_000_000n).padStart(7, "0");

export async function signIn(page: Page, email: string) {
  await page.goto("/sell/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send my code" }).click();
  await page.getByLabel("6-digit code").waitFor();
  await page.getByLabel("6-digit code").fill(codeFor(email));
  await page.getByRole("button", { name: "Continue" }).click();
}
export const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
