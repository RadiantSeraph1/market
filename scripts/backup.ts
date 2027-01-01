import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import pg from "pg";

/** node --env-file=.env scripts/backup.ts save <file>    writes the whole database, plus its totals at that same instant
 *  node --env-file=.env scripts/backup.ts check <file>   restores it into a new, separate database, compares the totals, removes that database */
const [what, file] = process.argv.slice(2), url = process.env.OWNER_DATABASE_URL;
if (!url || !file || !["save", "check"].includes(what!)) throw new Error("Usage: scripts/backup.ts save|check <file>");
const TOTALS = `select jsonb_build_object(
  'orders', (select count(*) from orders), 'order money', (select coalesce(sum(total_minor), 0) from orders),
  'payments', (select jsonb_object_agg(status, n) from (select status, count(*) n from payments group by 1) x),
  'books', (select jsonb_object_agg(kind, s) from (select kind, sum(amount_minor) s from financial_entries group by 1) x),
  'refunds', (select count(*) from refunds), 'stock', (select coalesce(sum(on_hand), 0) from variants), 'held', (select coalesce(sum(reserved), 0) from variants),
  'shops', (select count(*) from shops), 'people', (select count(*) from users), 'staff record', (select count(*) from audit_log)) as t`;
const open = async (u: string) => { const c = new pg.Client({ connectionString: u }); await c.connect(); return c; };

if (what === "save") {
  const c = await open(url);
  await c.query("begin isolation level repeatable read read only");
  const { rows: [s] } = await c.query("select pg_export_snapshot() as id"), { rows: [{ t }] } = await c.query(TOTALS);
  execFileSync("pg_dump", ["-Fc", `--snapshot=${s.id}`, "-f", file, url], { stdio: "inherit" });
  await c.query("commit"); await c.end();
  writeFileSync(`${file}.totals.json`, JSON.stringify(t, null, 1));
  console.log(`Saved ${file}`);
} else {
  const name = `restore_check_${Date.now()}`, c = await open(url), there = new URL(url);
  there.pathname = `/${name}`;
  await c.query(`create database ${name}`);
  try {
    const r = spawnSync("pg_restore", ["--exit-on-error", "-d", there.href, file], { stdio: "inherit" });
    if (r.status !== 0) throw new Error("The backup did not restore");
    const d = await open(there.href), { rows: [{ t }] } = await d.query(TOTALS);
    await d.end();
    const want = JSON.parse(readFileSync(`${file}.totals.json`, "utf8"));
    const off = Object.keys(want).filter((k) => JSON.stringify(want[k]) !== JSON.stringify(t[k]));
    if (off.length) throw new Error(`Restored, but these differ: ${off.join(", ")}`);
    console.log("Restored to a separate database. Every total matches:", JSON.stringify(t));
  } finally { await c.query(`drop database ${name}`); await c.end(); }
}
