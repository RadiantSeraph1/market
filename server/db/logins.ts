import { createHmac } from "node:crypto";
import pg from "pg";

/** The four limited logins, and the setting each one's address goes in. */
const LOGINS = [
  ["DATABASE_URL", "dwalive_web", "app_tenant"],
  ["AUTH_DATABASE_URL", "dwalive_auth", "app_auth"],
  ["PLATFORM_DATABASE_URL", "dwalive_platform", "app_platform"],
  ["STAFF_DATABASE_URL", "dwalive_staff", "app_staff"],
] as const;
// Worked out from AUTH_SECRET, so there are no more passwords to store or lose.
const password = (login: string, secret: string) => createHmac("sha256", secret).update(login).digest("hex");

export async function makeLogins(url: string, secret: string) {
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    for (const [, login, role] of LOGINS) {
      if (!(await db.query("select 1 from pg_roles where rolname = $1", [login])).rowCount) await db.query(`create role ${login} login in role ${role}`);
      await db.query(`alter role ${login} password '${password(login, secret)}'`);
      await db.query(`alter role ${login} set statement_timeout = '10s'`);
    }
  } finally { await db.end(); }
}

/** The same database address, once for each limited login. */
export function loginUrls(url: string, secret: string) {
  return Object.fromEntries(LOGINS.map(([name, login]) => {
    const to = new URL(url);
    [to.username, to.password] = [login, password(login, secret)];
    return [name, to.href];
  }));
}
