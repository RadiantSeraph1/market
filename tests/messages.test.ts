import { afterEach, beforeEach, expect, inject, test, vi } from "vitest";
import pg from "pg";
import { sendEmailCode } from "../server/auth/auth.ts";
import { send } from "../server/messages/send.ts";
import { provider } from "../server/payments/provider.ts";
import { sendMessages } from "../server/worker/jobs.ts";

const asked = vi.fn<typeof fetch>();
const answer = (body: unknown, status = 200) => asked.mockResolvedValueOnce(Response.json(body, { status }));
beforeEach(() => { vi.stubGlobal("fetch", asked); vi.spyOn(console, "error").mockImplementation(() => {}); for (const [k, v] of Object.entries({ MESSAGES: "real", MNOTIFY_API_KEY: "key&1", RESEND_API_KEY: "re_1", EMAIL_FROM: "DwaLive <hello@example.com>" })) vi.stubEnv(k, v); });
afterEach(() => { asked.mockReset(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
const last = () => { const [url, o] = asked.mock.lastCall!; return { url: String(url), headers: o!.headers as Record<string, string>, body: JSON.parse(String(o!.body)) }; };
const GOOD = { status: "success", code: "2000", summary: { total_sent: 1, total_rejected: 0 } };

test("texts go to mNotify the way it wants them", async () => {
  answer(GOOD);
  await send({ channel: "sms", to: "+233241234567", text: "Hi" });
  expect(last().url).toBe("https://api.mnotify.com/api/sms/quick?key=key%261");
  expect(last().body).toMatchObject({ recipient: ["0241234567"], sender: "DwaLive", message: "Hi", is_schedule: false });
  expect(last().body.sms_type).toBeUndefined();
  answer(GOOD);
  await send({ channel: "sms", to: "+233241234567", text: "1", code: true });
  expect(last().body.sms_type).toBe("otp");
});
test("a refused text is a failure, and its error never holds the key", async () => {
  answer({ ...GOOD, summary: { total_sent: 0, total_rejected: 1 } });
  await expect(send({ channel: "sms", to: "+233241234567", text: "Hi" })).rejects.toThrow("did not send");
  answer({ status: "error", code: "4000", message: "Sender not approved" });
  await expect(send({ channel: "sms", to: "+233241234567", text: "Hi" })).rejects.toThrow("Sender not approved");
  asked.mockRejectedValueOnce(new TypeError("fetch failed https://api.mnotify.com?key=key%261"));
  const e = await send({ channel: "sms", to: "+233241234567", text: "Hi" }).catch((x) => x);
  expect(JSON.stringify([e.message, e.stack, e.cause])).not.toContain("key%261");
});
test("email goes to Resend, and a repeat of the same message carries the same id", async () => {
  answer({ id: "1" });
  await send({ channel: "email", to: "a@example.com", subject: "S", text: "T", id: "outbox-7" });
  expect(last()).toMatchObject({ url: "https://api.resend.com/emails", headers: { Authorization: "Bearer re_1", "Idempotency-Key": "outbox-7" }, body: { from: "DwaLive <hello@example.com>", to: ["a@example.com"], subject: "S", text: "T" } });
});
test("nobody is told to wait for a code that never left", async () => {
  answer({ message: "down" }, 500);
  expect(await sendEmailCode("m1@example.com", new Headers())).toBe("not-sent");
  answer({ id: "1" });
  expect(await sendEmailCode("m1@example.com", new Headers())).toBeNull();
});
test("a text that fails is tried again later, not lost", async () => {
  const db = new pg.Pool({ connectionString: inject("owner") });
  try {
    const { rows: [s] } = await db.query("insert into shops (slug, name, city, area) values ('msg-1','Msg','Accra','Osu') returning id");
    const { rows: [m] } = await db.query("insert into messages_outbox (shop_id, channel, recipient, template, params, dedupe_key) values ($1,'sms','+233241234567','shop_open','{}','msg-1') returning id", [s.id]);
    const state = async () => (await db.query("select status, error from messages_outbox where id = $1", [m.id])).rows[0];
    asked.mockImplementation(async () => Response.json({ status: "error", code: "1", message: "No credit" }));
    await sendMessages();
    expect(await state()).toMatchObject({ status: "queued", error: expect.stringContaining("No credit") });
    await db.query("update messages_outbox set try_at = now() where id = $1", [m.id]);
    asked.mockImplementation(async () => Response.json(GOOD));
    await sendMessages();
    expect((await state()).status).toBe("sent");
  } finally { await db.end(); }
});
test("a public site never takes test money", () => {
  vi.stubEnv("PAYMENTS", "paystack"); vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_x"); vi.stubEnv("APP_URL", "https://shop.example.com");
  expect(() => provider()).toThrow("PRIVATE_SITE_CODE");
  vi.stubEnv("PRIVATE_SITE_CODE", "kente-7392-osu");
  expect(provider().name).toBe("paystack");
  vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_live_x");
  expect(() => provider()).toThrow("test key");
});
