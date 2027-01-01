import { sql } from "drizzle-orm";
import { db } from "../../server/db/client.ts";

export async function loader() {
  try {
    await db().execute(sql`select 1`);
    return new Response("ok", { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("health check failed:", (e as Error).message);
    return new Response("database unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
