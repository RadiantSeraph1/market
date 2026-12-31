import { createContext, redirect } from "react-router";
import type { SQL } from "drizzle-orm";
import { act, currentStaff, passCode, type Role, type Staff } from "../../server/staff/session.ts";
import { notFound } from "./shop.server";
import { bad } from "./seller.server";
import { text } from "./form";

export const staff = createContext<Staff>();

/** With STAFF_HOST set, the console exists only at that address and looks missing everywhere else. */
export function rightHost(request: Request) {
  const only = process.env.STAFF_HOST;
  if (only && new URL(request.url).host !== only) throw notFound("page");
}
export async function requireStaff(request: Request, passed = true) {
  rightHost(request);
  const me = await currentStaff(request.headers);
  if (!me) throw redirect("/staff/sign-in");
  if (passed && !me.passed) throw redirect("/staff/second-step");
  return me;
}
/** Hides a page from roles that cannot use it. The database refuses them as well. */
export function only(me: Staff, ...roles: Role[]) { if (!me.can(...roles)) throw notFound("page"); return me; }

const WORDS: Record<string, string> = {
  NOT_ALLOWED: "Your role can’t do this.", WHY: "Say why. It goes in the record.", GONE: "Someone already dealt with this. Load the page again.", OWN: "Someone else has to approve this one, because it’s yours.",
  TOO_MUCH: "That’s more than is left to refund.", NOT_READY: "This order can’t be refunded.", BAD_ACCOUNT: "Paste the code that starts with ACCT_, and the last 4 digits.", WAITING: "There’s already a change waiting for this shop.", ALREADY: "They’re already on the team.",
};
export type Done = { ok?: true; problem?: string; needCode?: boolean };
/** Checks the fresh code if one was typed, then does the one thing asked. */
export async function perform(me: Staff, f: FormData, call: (why: string) => SQL) {
  const code = text(f, "code", 20);
  if (code) {
    const r = await passCode(me, code);
    if ("problem" in r) return bad<Done>({ needCode: true, problem: r.problem === "too-many" ? "Too many tries. Wait 15 minutes." : "That code is wrong or already used. Wait for the next one." });
  }
  const problem = await act(me.token, call(text(f, "why", 400)));
  if (problem === "CODE_NEEDED") return bad<Done>({ needCode: true, problem: "Type the code from your authenticator app." });
  return problem ? bad<Done>({ problem: WORDS[problem] ?? "That didn’t work. Try again." }) : ({ ok: true } satisfies Done as Done);
}
