import { AsyncLocalStorage } from "node:async_hooks";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { emailOTP, phoneNumber } from "better-auth/plugins";
import { sql } from "drizzle-orm";
import { appUrl, authSecret } from "../config.ts";
import { connect } from "../db/client.ts";
import { send } from "../messages/send.ts";
import { testSite } from "../practice.ts";
import { ghanaPhone } from "./phone.ts";

/** The sign-in library hides a failed send, so each request notes its own. Otherwise we'd tell people to wait for a code that never left. */
const sending = new AsyncLocalStorage<{ failed: boolean }>();
const deliver = (m: Parameters<typeof send>[0]) => send(m).catch((e) => {
  console.error(`${m.channel} code not sent:`, e.message);
  const now = sending.getStore();
  if (now) now.failed = true;
});
async function sent(work: () => Promise<unknown>): Promise<Problem | null> {
  const state = { failed: false };
  await sending.run(state, work);
  return state.failed ? "not-sent" : null;
}

const times = { createdAt: "created_at", updatedAt: "updated_at" };

function build() {
  const url = process.env.AUTH_DATABASE_URL;
  if (!url) throw new Error("Set AUTH_DATABASE_URL");
  const db = connect(url);
  const auth = betterAuth({
    database: db.pool,
    secret: authSecret(),
    baseURL: appUrl(),
    telemetry: { enabled: false },
    logger: { level: "error" },
    advanced: { database: { generateId: "uuid" } },
    session: { modelName: "auth_sessions", expiresIn: 60 * 60 * 24 * 30, fields: { userId: "user_id", expiresAt: "expires_at", ipAddress: "ip_address", userAgent: "user_agent", ...times } },
    user: { modelName: "users", fields: { emailVerified: "email_verified", ...times } },
    account: {
      modelName: "auth_accounts",
      fields: { userId: "user_id", accountId: "account_id", providerId: "provider_id", accessToken: "access_token", refreshToken: "refresh_token", idToken: "id_token", accessTokenExpiresAt: "access_token_expires_at", refreshTokenExpiresAt: "refresh_token_expires_at", ...times },
    },
    verification: { modelName: "auth_verifications", fields: { expiresAt: "expires_at", ...times } },
    plugins: [
      emailOTP({
        otpLength: 6, expiresIn: 600, allowedAttempts: 5, storeOTP: "hashed",
        sendVerificationOTP: ({ email, otp }) => deliver({ channel: "email", to: email, subject: `${otp} is your DwaLive code`, text: `Your DwaLive code is ${otp}. It works for 10 minutes. DwaLive will never call to ask for it.` }),
      }),
      phoneNumber({
        otpLength: 6, expiresIn: 600, allowedAttempts: 5,
        phoneNumberValidator: (p) => ghanaPhone(p) === p,
        sendOTP: ({ phoneNumber: to, code }) => deliver({ channel: "sms", code: true, to, text: `${code} is your DwaLive code. Don't share it. DwaLive will never call to ask for it.` }),
        schema: { user: { fields: { phoneNumber: "phone_e164", phoneNumberVerified: "phone_verified" } } },
      }),
    ],
  });
  return { auth, db };
}
let made: ReturnType<typeof build> | undefined;
// Called only from our own pages. The library's own web addresses are deliberately not published.
const auth = () => (made ??= build());
export const authDb = () => auth().db;

/** Counts one try. False once there have been too many in the time allowed. */
export async function allowHit(key: string, max: number, minutes: number) {
  const { rows } = await authDb().execute<{ ok: boolean }>(sql`select allow_hit(${key}, ${max}, make_interval(mins => ${minutes})) as ok`);
  return rows[0]!.ok;
}

export type Problem = "too-many" | "wrong" | "in-use" | "not-sent";

export async function sendEmailCode(email: string, headers: Headers): Promise<Problem | null> {
  if (!(await allowHit(`email-code:${email}`, testSite() ? 40 : 5, 60))) return "too-many";
  return sent(() => auth().auth.api.sendVerificationOTP({ body: { email, type: "sign-in" }, headers }));
}

/** Signs in, or makes an account the first time. Returns the cookies to set. */
export async function signInWithCode(email: string, otp: string, headers: Headers): Promise<{ cookies: string[] } | { problem: Problem }> {
  if (!(await allowHit(`email-try:${email}`, 15, 60))) return { problem: "too-many" };
  try {
    const r = await auth().auth.api.signInEmailOTP({ body: { email, otp, name: email.split("@")[0] }, headers, returnHeaders: true });
    return { cookies: r.headers.getSetCookie() };
  } catch (e) {
    if (e instanceof APIError) return { problem: "wrong" };
    throw e;
  }
}

export async function signOut(headers: Headers) {
  const r = await auth().auth.api.signOut({ headers, returnHeaders: true }).catch((e) => { if (e instanceof APIError) return null; throw e; });
  return r?.headers.getSetCookie() ?? [];
}

export type User = { id: string; name: string; email: string; phone: string | null };

export async function currentUser(headers: Headers): Promise<User | null> {
  if (!headers.get("cookie")) return null;
  const s = await auth().auth.api.getSession({ headers, query: { disableCookieCache: true } });
  if (!s) return null;
  const { rows } = await authDb().execute<User>(sql`
    select id, name, email, case when phone_verified then phone_e164 end as phone from users where id = ${s.user.id} and disabled_at is null`);
  return rows[0] ?? null;
}

export async function sendPhoneCode(user: User, phone: string, headers: Headers): Promise<Problem | null> {
  // Texts cost money, so both the person and the number are limited.
  if (!(await allowHit(`sms:${user.id}`, 5, 60 * 24)) || !(await allowHit(`sms:${phone}`, 5, 60 * 24))) return "too-many";
  return sent(() => auth().auth.api.sendPhoneNumberOTP({ body: { phoneNumber: phone }, headers }));
}

export async function confirmPhone(user: User, phone: string, code: string, headers: Headers, forShop = true): Promise<Problem | null> {
  if (!(await allowHit(`sms-try:${user.id}`, 15, 60))) return "too-many";
  if (user.phone !== phone) {
    try {
      await auth().auth.api.verifyPhoneNumber({ body: { phoneNumber: phone, code, updatePhoneNumber: true }, headers });
    } catch (e) {
      if (e instanceof APIError) return e.body?.code === "PHONE_NUMBER_EXIST" ? "in-use" : "wrong";
      throw e;
    }
  }
  if (forShop) await authDb().execute(sql`select use_confirmed_phone(${user.id})`);
  return null;
}
