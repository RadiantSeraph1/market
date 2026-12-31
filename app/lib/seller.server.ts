import { createContext, data, redirect } from "react-router";
import { allowHit, currentUser, type User } from "../../server/auth/auth.ts";
import { shopOf, type MyShop } from "../../server/shops/manage.ts";

export const seller = createContext<{ user: User; shop: MyShop }>();

/** Only our own inner pages; anything else would let a link send people elsewhere after signing in. */
export const safeNext = (v: unknown) => (typeof v === "string" && /^\/(sell|account|s)(\/[\w/-]*)?$/.test(v) ? v : "/sell");

export async function requireUser(request: Request): Promise<User> {
  const user = await currentUser(request.headers);
  if (user) return user;
  const at = safeNext(new URL(request.url).pathname.replace(/\.data$/, ""));
  throw redirect(at.startsWith("/account") ? "/account/sign-in" : `/sell/sign-in?next=${encodeURIComponent(at)}`);
}

export async function requireSeller(request: Request) {
  const user = await requireUser(request);
  const shop = await shopOf(user.id);
  if (!shop) throw redirect("/sell/setup");
  return { user, shop };
}

/** The visitor's address, if the host in front of us reports one we trust. */
export async function allowVisitor(request: Request, what: string, max: number, minutes: number) {
  const ip = process.env.TRUSTED_IP_HEADER && request.headers.get(process.env.TRUSTED_IP_HEADER);
  return !ip || allowHit(`${what}:${ip}`, max, minutes);
}

export function withCookies(to: string, cookies: string[]) {
  const headers = new Headers();
  for (const c of cookies) headers.append("Set-Cookie", c);
  return redirect(to, { headers });
}
export const bad = <T,>(body: T) => data(body, { status: 400 });
