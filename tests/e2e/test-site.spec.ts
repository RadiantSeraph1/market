import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { request as ask } from "node:http";
import { expect, test } from "@playwright/test";

// The hosted test version shows everyone's sign-in codes, so nothing may slip past its passcode.
test.describe.configure({ mode: "default" }); // both use one port, so one at a time
const PORT = 3120;
const get = (path: string, headers: Record<string, string> = {}, body?: string) => new Promise<{ status: number; text: string; cookie: string; to: string }>((ok, no) => {
  const r = ask({ port: PORT, host: "127.0.0.1", path, method: body === undefined ? "GET" : "POST", headers: { host: "trial.example.com", "x-forwarded-proto": "https", ...(body === undefined ? {} : { "content-type": "application/x-www-form-urlencoded", origin: "https://trial.example.com" }), ...headers } }, (a) => {
    let text = ""; a.on("data", (d) => (text += d)); a.on("end", () => ok({ status: a.statusCode!, text, cookie: a.headers["set-cookie"]?.[0] ?? "", to: a.headers.location ?? "" }));
  });
  r.on("error", no); r.end(body);
});

test("the hosted test version opens only with its passcode", async ({}, info) => {
  test.skip(info.project.name !== "computer", "once is enough");
  const site = spawn(process.execPath, ["--env-file=.env", "server/web.ts"], { env: { ...process.env, NODE_ENV: "production", PORT: String(PORT), HOST: "127.0.0.1", APP_URL: "https://trial.example.com", AUTH_SECRET: "x".repeat(40), TEST_SITE_CODE: "kente-7392-osu", BEHIND_PROXY: "1" }, stdio: "ignore" });
  try {
    await expect.poll(() => get("/healthz").then((r) => r.status, () => 0)).toBe(200);
    for (const p of ["/", "/sell", "/staff", "/dev/inbox", "/dev/inbox.data", "/s/adwoas-closet", "/s/adwoas-closet.data", "/media/sample/d07.webp", "/hooks/paystack", "/__manifest?p=/sell", "/assets/../dev/inbox", "/%64ev/inbox", "//dev/inbox", "/dev/inbox/app.webmanifest", "/healthz/../dev/inbox", "/HEALTHZ", "/dev/inbox?code=wrong"])
      expect((await get(p)).status, p).toBe(401);
    expect((await get("/dev/inbox", { cookie: "test-site=guess" })).status).toBe(401);
    for (const p of ["/app.webmanifest", "/s/adwoas-closet/app.webmanifest", "/sw.js", "/offline.html", "/icon-180.png"]) expect((await get(p)).status, p).toBe(200);
    expect((await get("/sell/orders?x=%22%3E%3Cscript%3E")).text).not.toContain("<script");

    expect((await get("/test-site", {}, "code=nope&to=/sell")).status).toBe(401);
    expect((await get("/test-site", {}, "code=kente-7392-osu&to=//evil.example")).to).toBe("/");
    const inn = await get("/test-site", {}, "code=KENTE 7392 osu&to=/s/adwoas-closet");
    expect([inn.status, inn.to]).toEqual([303, "/s/adwoas-closet"]);
    expect(inn.cookie).toMatch(/HttpOnly; Secure; SameSite=Lax/);
    const cookie = inn.cookie.split(";")[0]!;
    expect((await get("/s/adwoas-closet", { cookie })).text).toContain("Nothing here is real");
    // Forms work behind the host's https, and are still refused when another website sends them.
    expect((await get("/sell/sign-in", { cookie }, "email=")).status).toBeLessThan(500);
    expect((await get("/sell/sign-in", { cookie, origin: "https://evil.example" }, "email=")).status).toBeGreaterThanOrEqual(400);
  } finally { site.kill(); }
});

test("before opening, the real site lets in only the passcode and Paystack's signed messages", async ({}, info) => {
  test.skip(info.project.name !== "computer", "once is enough");
  const key = "sk_test_notreal";
  const site = spawn(process.execPath, ["--env-file=.env", "server/web.ts"], { env: { ...process.env, NODE_ENV: "production", PORT: String(PORT), HOST: "127.0.0.1", APP_URL: "https://trial.example.com", AUTH_SECRET: "x".repeat(40), PRIVATE_SITE_CODE: "kente-7392-osu", BEHIND_PROXY: "1", PAYMENTS: "paystack", PAYSTACK_SECRET_KEY: key, MESSAGES: "real" }, stdio: "ignore" });
  try {
    await expect.poll(() => get("/healthz").then((r) => r.status, () => 0)).toBe(200);
    expect((await get("/s/adwoas-closet")).text).toContain("isn’t open yet");
    const cookie = (await get("/test-site", {}, "code=kente-7392-osu&to=/")).cookie.split(";")[0]!;
    expect((await get("/s/adwoas-closet", { cookie })).status).toBe(200);
    expect((await get("/dev/inbox", { cookie })).status).toBe(404); // real codes are never shown on a page
    const body = JSON.stringify({ event: "transfer.success", data: {}, at: Date.now() }), sign = (k: string) => createHmac("sha512", k).update(body).digest("hex");
    const json = { "content-type": "application/json" };
    expect((await get("/hooks/paystack", { ...json, "x-paystack-signature": sign(key) }, body)).status).toBe(200);
    const forged = await get("/hooks/paystack", { ...json, "x-paystack-signature": sign("other") }, body);
    expect([forged.status, forged.text]).toEqual([401, ""]);
  } finally { site.kill(); }
});
