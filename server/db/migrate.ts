import { readFile, readdir } from "node:fs/promises";
import pg from "pg";

const DIR = new URL("./migrations/", import.meta.url);

/** Applies each new .sql file once, in name order, each in its own transaction. */
export async function migrate(url: string) {
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    await db.query("select pg_advisory_lock(7421)"); // two deploys at once must not both migrate
    await db.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
    const done = new Set((await db.query("select name from schema_migrations")).rows.map((r) => r.name));
    const applied: string[] = [];
    for (const name of (await readdir(DIR)).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(name)) continue;
      const body = await readFile(new URL(name, DIR), "utf8");
      await db.query("begin");
      try {
        await db.query(body);
        await db.query("insert into schema_migrations (name) values ($1)", [name]);
        await db.query("commit");
      } catch (e) {
        await db.query("rollback");
        throw new Error(`Migration ${name} failed: ${(e as Error).message}`, { cause: e });
      }
      applied.push(name);
    }
    return applied;
  } finally {
    await db.end();
  }
}

if (import.meta.main) {
  const url = process.env.OWNER_DATABASE_URL;
  if (!url) throw new Error("Set OWNER_DATABASE_URL");
  console.log((await migrate(url)).join("\n") || "Nothing to apply");
}
