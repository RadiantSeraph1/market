import { data, redirect } from "react-router";
import { currentUser } from "../../server/auth/auth.ts";
import { shopOf } from "../../server/shops/manage.ts";
import { resolveShop } from "../../server/shops/storefront.ts";

export const notFound = (message: string) => data(message, { status: 404 });

/** A seller may look at their own shop before it opens. Nobody can buy from it. */
async function ownShop(slug: string, request: Request) {
  const user = await currentUser(request.headers);
  const shop = user && (await shopOf(user.id));
  return shop?.slug === slug && shop.status === "draft" ? { id: shop.id, slug, preview: true } : null;
}

/** The shop in the address, or "not found". Old and capitalised links are sent to the current name. */
export async function requireShop(slug: string, request: Request) {
  const open = await resolveShop(slug.toLowerCase());
  const shop = open ? { ...open, preview: false } : await ownShop(slug, request);
  if (!shop) throw notFound("shop");
  if (shop.slug !== slug) {
    const url = new URL(request.url);
    const rest = url.pathname.split("/").slice(3).join("/");
    throw redirect(`/s/${shop.slug}${rest && `/${rest}`}${url.search}`, 301);
  }
  return shop;
}
