import { randomBytes } from "node:crypto";
import pg from "pg";

/** Run by hand on the server, once: node server/staff/owner.ts you@example.com ["Your name"]
 *  Add --lost-phone to clear the owner's second step. There is no web page that can do either. */
export async function makeOwner(url: string, email: string, name: string, lostPhone = false) {
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    await db.query("begin");
    const { rows: [now] } = await db.query("select u.id, u.email from platform_staff p join users u on u.id = p.user_id where p.role = 'owner' and p.revoked_at is null");
    if (lostPhone) {
      if (now?.email !== email) throw new Error("That is not the owner's email");
      await db.query("delete from staff_second_factor where user_id = $1", [now.id]);
      await db.query("delete from staff_sessions where user_id = $1", [now.id]);
    } else {
      if (now) throw new Error("There is already an owner");
      const { rows: [u] } = await db.query("insert into users (name, email) values ($1, $2) on conflict (email) do update set email = excluded.email returning id", [name, email]);
      await db.query("insert into platform_staff (user_id, role) values ($1, 'owner')", [u.id]);
    }
    await db.query("insert into audit_log (actor_role, action, target_type, target_id, request_id) values ('server', $1, 'staff', $2, $3)", [lostPhone ? "owner.second_step_cleared" : "owner.created", email, randomBytes(6).toString("hex")]);
    await db.query("commit");
  } catch (e) { await db.query("rollback"); throw e; } finally { await db.end(); }
}
if (import.meta.main) {
  const [email, name] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  if (!process.env.OWNER_DATABASE_URL || !email?.includes("@")) throw new Error("Usage: npm run staff:owner -- you@example.com \"Your name\"");
  await makeOwner(process.env.OWNER_DATABASE_URL, email.toLowerCase(), name ?? "Owner", process.argv.includes("--lost-phone"));
  console.log("Done. Sign in at /staff with that email.");
}
