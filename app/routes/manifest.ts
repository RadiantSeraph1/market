import { eq } from "drizzle-orm";
import { withShop } from "../../server/db/client.ts";
import { shops } from "../../server/db/schema.ts";
import { requireShop } from "~/lib/shop.server";
import type { Route } from "./+types/manifest";

/** What the phone shows on its home screen. A shop installs under its own name and opens on itself. */
export async function loader({ request, params }: Route.LoaderArgs) {
  const slug = (params as { shop?: string }).shop, shop = slug ? await requireShop(slug, request) : null, sell = new URL(request.url).pathname.startsWith("/sell");
  const start = shop ? `/s/${shop.slug}` : sell ? "/sell" : "/";
  const called = shop && (await withShop(shop.id, (tx) => tx.select({ name: shops.name }).from(shops).where(eq(shops.id, shop.id))))[0]?.name;
  const name = called ?? (sell ? "DwaLive Seller" : "DwaLive");
  return Response.json({
    id: start, start_url: start, scope: "/", name, short_name: name, display: "standalone", lang: "en-GH", background_color: "#ffffff", theme_color: "#8c0d3c",
    icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }, { src: "/icon-mask.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
  }, { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } });
}
