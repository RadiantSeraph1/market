import { createCookie } from "react-router";
import { isLocal } from "../../server/config.ts";

/**
 * Remembers where we sent a code, for as long as the code works. People leave to read the code, and phones
 * often reload the page when they come back; without this they would be asked for their email or number again.
 */
export function waiting(name: "email" | "staff" | "phone") {
  const c = createCookie(`code-${name}`, { path: "/", httpOnly: true, sameSite: "lax", secure: !isLocal(), maxAge: 600 });
  return {
    async read(request: Request) { const v: unknown = await c.parse(request.headers.get("cookie")); return typeof v === "string" ? v.slice(0, 260) : ""; },
    set: async (to: string) => ({ headers: { "Set-Cookie": await c.serialize(to) } }),
    clear: () => c.serialize("", { maxAge: 0 }),
  };
}
