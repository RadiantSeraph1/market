import { redirect } from "react-router";
import { normalizeCode } from "../../../server/live/code.ts";
import type { Route } from "./+types/find";

/** The code box sends here, so it works before (or without) any script. */
export function loader({ params, request }: Route.LoaderArgs) {
  const typed = (new URL(request.url).searchParams.get("c") ?? "").trim().slice(0, 12);
  return redirect(typed ? `/s/${params.shop}/${encodeURIComponent(normalizeCode(typed) ?? typed)}` : `/s/${params.shop}`);
}
