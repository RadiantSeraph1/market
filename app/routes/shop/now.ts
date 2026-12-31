import { watchShop } from "../../../server/live/watch.ts";
import { requireShop } from "~/lib/shop.server";
import type { Route } from "./+types/now";

export async function loader({ params, request }: Route.LoaderArgs) {
  const shop = await requireShop(params.shop, request);
  const body = shop.preview ? null : watchShop(shop.id, request.signal);
  if (!body) return new Response(null, { status: 204 }); // tells the browser not to try again
  return new Response(body, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
}
