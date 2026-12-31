// The SQL migrations are the source of truth. `npm run db:types` reads the migrated database and rewrites server/db/schema.ts.
export default {
  dialect: "postgresql",
  out: "./.data/drizzle",
  dbCredentials: { url: process.env.OWNER_DATABASE_URL ?? "postgres://postgres@127.0.0.1:5433/dwalive" },
  tablesFilter: ["!schema_migrations"],
};
