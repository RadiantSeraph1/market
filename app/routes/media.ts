import { readPhoto } from "../../server/media/store.ts";
import type { Route } from "./+types/media";

export async function loader({ params }: Route.LoaderArgs) {
  const bytes = await readPhoto(params["*"]);
  if (!bytes) return new Response("Not found", { status: 404 });
  // A changed photo gets a new key, so phones can keep this one for good.
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" } });
}
