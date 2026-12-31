import { data, redirect } from "react-router";
import { resolveShop } from "../../server/shops/storefront.ts";

export const notFound = (message: string) => data(message, { status: 404 });

/** The shop in the address, or "not found". Old and capitalised links are sent to the current name. */
export async function requireShop(slug: string, request: Request) {
  const shop = await resolveShop(slug.toLowerCase());
  if (!shop) throw notFound("shop");
  if (shop.slug !== slug) {
    const url = new URL(request.url);
    const rest = url.pathname.split("/").slice(3).join("/");
    throw redirect(`/s/${shop.slug}${rest && `/${rest}`}${url.search}`, 301);
  }
  return shop;
}
