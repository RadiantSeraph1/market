import { createHash, randomBytes } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import { renderSVG } from "uqr";
import { authDb, sendEmailCode, signInWithCode, signOut } from "../auth/auth.ts";
import { isLocal } from "../config.ts";
import { connect, type Tx } from "../db/client.ts";
import { ruleBroken } from "../shops/manage.ts";
import { base32, recoveryCodes, recoveryHash, seal, stepOf, unseal } from "./code.ts";

let shared: ReturnType<typeof connect> | undefined;
/** The console's own login. It can read what a role may read and call staff functions, and nothing else. */
const staffDb = () => {
  const url = process.env.STAFF_DATABASE_URL;
  if (!url) throw new Error("Set STAFF_DATABASE_URL");
  return (shared ??= connect(url));
};
const hash = (token: string) => createHash("sha256").update(token).digest();
/** The database works out who this is, and what they may do, from the session alone. */
export const asStaff = <T,>(token: string, work: (tx: Tx) => Promise<T>): Promise<T> => staffDb().transaction(async (tx) => {
  await tx.execute(sql`select set_config('app.staff', ${hash(token).toString("hex")}, true)`);
  return work(tx);
});
export const rows = <T extends Record<string, unknown>>(token: string, q: SQL) => asStaff(token, async (tx) => (await tx.execute<T>(q)).rows);
/** Runs one staff action. Returns the rule it broke, or null. */
export const act = async (token: string, q: SQL): Promise<string | null> => { try { await rows(token, q); return null; } catch (e) { return ruleBroken(e); } };

export const ROLES = ["operations", "moderation", "support", "finance", "reporting"] as const;
export type Role = "owner" | (typeof ROLES)[number];
export type Staff = { token: string; id: string; name: string; email: string; passed: boolean; fresh: boolean; confirmed: boolean; roles: Role[]; can: (...r: Role[]) => boolean };

const NAME = () => (isLocal() ? "staff" : "__Host-staff");
export const cookie = (token: string) => `${NAME()}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? 43_200 : 0}${isLocal() ? "" : "; Secure"}`;
export async function currentStaff(headers: Headers): Promise<Staff | null> {
  const token = headers.get("cookie")?.match(new RegExp(`(?:^|; )${NAME()}=([\\w-]{43})(?:;|$)`))?.[1];
  if (!token) return null;
  const [s] = await rows<{ user_id: string; name: string; email: string; passed: boolean; fresh: boolean; confirmed: boolean; roles: Role[] }>(token, sql`select user_id, name, email, passed, fresh, confirmed, roles from staff_state()`);
  if (!s) return null;
  await rows(token, sql`select staff_seen()`);
  return { token, id: s.user_id, name: s.name, email: s.email, passed: s.passed, fresh: s.fresh, confirmed: s.confirmed, roles: s.roles, can: (...r) => s.roles.some((x) => r.includes(x)) };
}

/** Says nothing about whether the address belongs to staff. */
export async function sendStaffCode(email: string, headers: Headers) {
  const [k] = (await staffDb().execute<{ ok: boolean }>(sql`select staff_known(${email}) as ok`)).rows;
  return k!.ok ? sendEmailCode(email, headers) : null;
}
export async function beginStaff(email: string, code: string, headers: Headers): Promise<string | null> {
  const [k] = (await staffDb().execute<{ ok: boolean }>(sql`select staff_known(${email}) as ok`)).rows;
  if (!k!.ok) return null;
  const r = await signInWithCode(email, code, headers);
  if (!("cookies" in r)) return null;
  // The shared sign-in only proved the inbox. The console keeps its own session, so end that one.
  await signOut(new Headers({ cookie: r.cookies.map((c) => c.split(";")[0]).join("; ") }));
  const { rows: [u] } = await authDb().execute<{ id: string }>(sql`select id from users where email = ${email}`);
  const token = randomBytes(32).toString("base64url");
  await staffDb().execute(sql`select staff_begin(${u!.id}, ${hash(token)})`);
  return token;
}
export const leaveStaff = (token: string) => rows(token, sql`select staff_leave()`);

const limited = async (token: string) => (await rows<{ ok: boolean }>(token, sql`select allow_hit('staff-code:' || (select user_id from staff_state()), 8, interval '15 minutes') as ok`))[0]!.ok;
const secretOf = async (token: string) => { const [s] = await rows<{ secret: string | null; confirmed: boolean }>(token, sql`select secret, confirmed from staff_state()`); return s?.secret ? { secret: unseal(s.secret), confirmed: s.confirmed } : null; };

/** First time only: what the person scans or taps to add DwaLive to their authenticator app. */
export async function enrol(me: Staff) {
  if (me.confirmed) return null;
  await rows(me.token, sql`select staff_new_secret(${seal(randomBytes(20))})`);
  const s = base32((await secretOf(me.token))!.secret);
  const link = `otpauth://totp/DwaLive%20staff:${encodeURIComponent(me.email)}?secret=${s}&issuer=DwaLive%20staff`;
  return { typed: s.match(/.{4}/g)!.join(" "), link, picture: renderSVG(link, { border: 1 }) };
}
/** Checks a code. Confirms the app the first time, and then returns the recovery codes: the only time they are shown. */
export async function passCode(me: Staff, typed: string): Promise<{ problem: "too-many" | "wrong" } | { recovery: string[] | null }> {
  if (!(await limited(me.token))) return { problem: "too-many" };
  const have = await secretOf(me.token);
  if (!have) return { problem: "wrong" };
  const digits = typed.replace(/\s/g, "");
  if (/^\d{6}$/.test(digits)) {
    const step = stepOf(have.secret, digits), codes = have.confirmed ? null : recoveryCodes();
    if (step === null) return { problem: "wrong" };
    const list = codes?.map((c) => recoveryHash(c).toString("hex")) ?? [];
    const [r] = await rows<{ ok: boolean }>(me.token, sql`select staff_pass(${step}, (select coalesce(array_agg(decode(x, 'hex')), '{}') from jsonb_array_elements_text(${JSON.stringify(list)}::jsonb) x)) as ok`);
    return r!.ok ? { recovery: codes } : { problem: "wrong" };
  }
  const [r] = await rows<{ ok: boolean }>(me.token, sql`select staff_recover(${recoveryHash(typed)}) as ok`);
  return r!.ok ? { recovery: null } : { problem: "wrong" };
}
