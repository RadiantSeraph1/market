import type { Pick } from "../../server/orders/buy.ts";
import { MAX_LINES, MAX_QTY } from "../../server/orders/quote.ts";
import { isLocal } from "../../server/config.ts";

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** The cart is a small cookie for one shop: item ids and counts only. Prices and names are always looked up. */
export function readCart(request: Request): Pick[] {
  const raw = (request.headers.get("cookie") ?? "").match(/(?:^|;\s*)cart=([^;]*)/)?.[1] ?? "";
  const seen = new Map<string, number>();
  for (const part of raw.split("~")) {
    const [id, n] = part.split("."), qty = Number(n);
    if (id && ID.test(id) && Number.isInteger(qty) && qty > 0) seen.set(id, Math.min(MAX_QTY, qty));
  }
  return [...seen].slice(0, MAX_LINES).map(([variantId, qty]) => ({ variantId, qty }));
}
export const cartCookie = (slug: string, picks: Pick[]) =>
  `cart=${picks.slice(-MAX_LINES).map((p) => `${p.variantId}.${p.qty}`).join("~")}; Path=/s/${slug}; HttpOnly; SameSite=Lax; Max-Age=${picks.length ? 604800 : 0}${isLocal() ? "" : "; Secure"}`;
export const cartCount = (request: Request) => readCart(request).reduce((n, p) => n + p.qty, 0);
