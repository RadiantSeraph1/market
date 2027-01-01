import { appUrl } from "../../server/config.ts";
import type { Delivery, Policies, ShopName } from "../../server/shops/manage.ts";
import { pesewas, text, type Errors } from "./form";

export const host = () => new URL(appUrl()).host;

export function readShopName(f: FormData): { values: ShopName; errors: Errors | null } {
  const values = { name: text(f, "name", 60), slug: text(f, "slug", 40).toLowerCase(), city: text(f, "city", 60), area: text(f, "area", 60) };
  const errors: Errors = {};
  if (values.name.length < 2) errors.name = "Give your shop a name";
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(values.slug) || values.slug.includes("--")) errors.slug = "Use 3 to 40 letters, numbers and single dashes";
  if (!values.city) errors.city = "Type your city or town";
  if (!values.area) errors.area = "Type your area";
  return { values, errors: Object.keys(errors).length ? errors : null };
}
export const slugErrors = (code: string): Errors =>
  ({ slug: ({ SLUG_TAKEN: "Another shop has this link. Try adding a word.", SLUG_RESERVED: "We need this one for ourselves. Try another.", SLUG_INVALID: "Use 3 to 40 letters, numbers and single dashes" } as Errors)[code] ?? "We couldn’t save this. Try again." });

export function readDelivery(f: FormData): { values: Delivery; errors: Errors | null } {
  const errors: Errors = {};
  const allowPickup = f.has("allowPickup"), allowPaidDelivery = f.has("allowPaidDelivery"), allowArrangeLater = f.has("allowArrangeLater");
  const pickup = allowPickup ? { area: text(f, "pickupArea", 60), instructions: text(f, "pickupInstructions", 300), hours: text(f, "pickupHours", 80) || null } : null;
  if (!allowPickup && !allowPaidDelivery && !allowArrangeLater) errors.ways = "Choose at least one way for buyers to get their items";
  if (pickup && !pickup.area) errors.pickupArea = "Type the area";
  if (pickup && pickup.instructions.length < 5) errors.pickupInstructions = "Say how to find you";
  const names = f.getAll("zoneName").slice(0, 40), fees = f.getAll("zoneFee"), times = f.getAll("zoneTime");
  const zones: Delivery["zones"] = [];
  if (allowPaidDelivery) names.forEach((n, i) => {
    const name = String(n).trim().slice(0, 60), typed = String(fees[i] ?? "").trim();
    if (!name && !typed) return;
    const feeMinor = pesewas(typed);
    if (!name || feeMinor === null || feeMinor > 100000) { errors.zones = "Each area needs a name and a price, up to GHS 1,000"; return; }
    if (zones.some((z) => z.name.toLowerCase() === name.toLowerCase())) { errors.zones = `${name} is there twice`; return; }
    zones.push({ name, feeMinor, estimate: String(times[i] ?? "").trim().slice(0, 40) || null });
  });
  if (allowPaidDelivery && !zones.length && !errors.zones) errors.zones = "Add at least one area and its price";
  return { values: { allowPickup, allowPaidDelivery, allowArrangeLater, pickup, zones }, errors: Object.keys(errors).length ? errors : null };
}

const HOSTS: Record<string, RegExp> = { tiktok: /(^|\.)tiktok\.com$/, instagram: /(^|\.)instagram\.com$/ };
export function readPolicies(f: FormData): { values: Policies; errors: Errors | null } {
  const errors: Errors = {};
  const returnsPolicy = text(f, "returnsPolicy", 1000);
  if (returnsPolicy.length < 5) errors.returnsPolicy = "Tell buyers what happens if it doesn’t fit or is damaged";
  const links = Object.entries(HOSTS).flatMap(([network, ok]) => {
    let v = text(f, network, 200);
    if (!v) return [];
    if (/^@?[\w.]{2,40}$/.test(v)) v = `https://www.${network}.com/${network === "tiktok" ? "@" : ""}${v.replace(/^@/, "")}`;
    const u = URL.parse(/^https?:/.test(v) ? v : `https://${v}`);
    if (!u || !ok.test(u.hostname)) { errors[network] = "Type your username, like @adwoascloset"; return []; }
    return [{ network, url: `https://${u.hostname}${u.pathname}` }];
  });
  return {
    values: { returnsPolicy, deliveryPolicy: text(f, "deliveryPolicy", 1000) || null, about: text(f, "about", 300) || null, buyerPaysFee: f.get("fee") === "buyer", links },
    errors: Object.keys(errors).length ? errors : null,
  };
}
