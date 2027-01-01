import { appUrl } from "../config.ts";
import { orderUrl } from "../orders/link.ts";
import { ghs } from "../../app/money.ts";

type About = { number: string; key: string; shop: string; total: number; buyer: string; method: string };
const first = (s: string, n = 24) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}.` : s);
/** Plain letters only and short, because one accented letter or a second page doubles the price of a text. */
export const plain = (s: string) => s.normalize("NFKD").replace(/[‘’]/g, "'").replace(/[^\x20-\x7e]/g, "");

export function words(template: string, a: About, params: Record<string, string> = {}): string {
  const shop = first(a.shop), url = orderUrl(a.key);
  const t: Record<string, string> = {
    paid: `Paid: ${ghs(a.total)} to ${shop}. Order ${a.number}: ${url}`,
    link: `Your order ${a.number} from ${shop}: ${url}`,
    ready_for_pickup: `Order ${a.number} from ${shop} is ready to pick up. Directions: ${url}`,
    dispatched: `Order ${a.number} from ${shop} is on the way. ${url}`,
    paid_late: `We got your ${ghs(a.total)} for order ${a.number}, but after time ran out. ${shop} has 24 hours to send it, or you are refunded. ${url}`,
    late_accepted: `Good news: ${shop} will send order ${a.number}. ${url}`,
    refunded: `${params.amount ?? ""} for order ${a.number} from ${shop} is on its way back to you. MoMo can take up to 10 working days. ${url}`,
    decide: `${first(a.buyer, 18)} paid late for a sold-out item, order ${a.number}. Choose within 24 hours: ${appUrl()}/sell/orders`,
  };
  const sell = `${appUrl()}/sell`, item = first(params.title ?? "An item", 30);
  Object.assign(t, {
    shop_open: `${shop} is open on DwaLive. Share your link and start selling: ${sell}`,
    shop_fix: `DwaLive looked at ${shop} and needs a small change before it opens. See what: ${sell}`,
    shop_paused: `DwaLive has paused ${shop}. Orders already paid still need sending. See why: ${sell}`,
    item_removed: `DwaLive took down "${item}" from ${shop}. See the rules on what can be sold: ${sell}/products`,
    account_changed: `${shop} is now paid into the account ending ${params.last4 ?? ""}. Not you? Contact DwaLive now.`,
    problem: `A buyer has a problem with order ${params.number ?? ""}. Please answer within 48 hours: ${sell}/orders/${params.order ?? ""}`,
  });
  const text = t[template];
  if (!text) throw new Error(`No wording for ${template}`);
  return plain(text);
}
