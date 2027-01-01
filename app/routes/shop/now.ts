import { noServer } from "../../../server/config.ts";
import { nowShowing, watchShop } from "../../../server/live/watch.ts";
import { entryCode } from "../../../server/practice.ts";
import { requireShop } from "~/lib/shop.server";
import type { Route } from "./+types/now";

/** The item on the live now: as a stream, or with ?once as a single answer for pages that have to ask. */
export async function loader({ params, request }: Route.LoaderArgs) {
  const shop = await requireShop(params.shop, request), once = new URL(request.url).searchParams.has("once");
  if (shop.preview) return new Response(null, { status: 204 });
  if (once) {
    const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store" });
    // Everyone watching a shop shares one answer for two seconds, so a big live doesn't mean a big bill. Never on a site that still has a passcode.
    if (noServer() && !entryCode()) headers.set("Vercel-CDN-Cache-Control", "max-age=2");
    return new Response(await nowShowing(shop.id), { headers });
  }
  const body = watchShop(shop.id, request.signal);
  if (!body) return new Response(null, { status: 204 }); // tells the browser not to try again
  return new Response(body, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
}
