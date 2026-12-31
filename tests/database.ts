import pg from "pg";
import type { TestProject } from "vitest/node";
import { migrate } from "../server/db/migrate.ts";

declare module "vitest" {
  export interface ProvidedContext { owner: string; web: string }
}

/** A fresh, migrated database for each run, on the PostgreSQL that OWNER_DATABASE_URL points at. */
export default async function setup(project: TestProject) {
  const base = process.env.OWNER_DATABASE_URL ?? "postgres://postgres@127.0.0.1:5433/dwalive";
  const name = `dwalive_test_${process.pid}`;
  const at = (db: string, user?: string) => {
    const u = new URL(base);
    u.pathname = `/${db}`;
    if (user) [u.username, u.password] = [user, user];
    return u.href;
  };
  const admin = new pg.Client({ connectionString: at("postgres") });
  await admin.connect().catch((e) => { throw new Error(`No test database. Run "npm run db:start" first. (${e.message})`); });
  await admin.query(`create database ${name}`);
  await migrate(at(name));
  await admin.query(`do $$ begin if not exists (select from pg_roles where rolname = 'dwalive_test_web') then
    create role dwalive_test_web login password 'dwalive_test_web' in role app_tenant; end if; end $$`);
  project.provide("owner", at(name));
  project.provide("web", at(name, "dwalive_test_web"));
  return async () => {
    await admin.query(`drop database ${name} with (force)`);
    await admin.end();
  };
}
