import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { attachDatabasePool } from "@vercel/functions";
import pg from "pg";
import { noServer } from "../config.ts";
import * as schema from "./schema.ts";

export type Tx = Parameters<Parameters<NodePgDatabase<typeof schema>["transaction"]>[0]>[0];

export function connect(url: string) {
  // Without a server of our own there are many small copies of the site, sharing a pooler that refuses the time limit here. The logins carry it instead (logins.ts).
  const pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 5000, ...(noServer() ? { max: 4, idleTimeoutMillis: 5000 } : { max: 10, statement_timeout: 10_000 }) });
  if (noServer()) attachDatabasePool(pool);
  // An idle connection dropping must not take the server down; the pool replaces it.
  pool.on("error", (e) => console.error("database connection lost:", e.message));
  return Object.assign(drizzle(pool, { schema }), { pool });
}

let shared: ReturnType<typeof connect> | undefined;

/** The website's restricted connection. It sees no shop's rows until `withShop` names one. */
export function db() {
  if (!shared) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("Set DATABASE_URL");
    shared = connect(url);
  }
  return shared;
}

/** Runs `work` able to see one shop only. PostgreSQL hides every other shop's rows for the whole transaction. */
export function withShop<T>(shopId: string, work: (tx: Tx) => Promise<T>, on = db()): Promise<T> {
  return on.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.shop_id', ${shopId}, true)`);
    return work(tx);
  });
}
