import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { nodeFileTrace } from "@vercel/nft";
import { build } from "esbuild";
import { makeLogins } from "../server/db/logins.ts";
import { migrate } from "../server/db/migrate.ts";
import { makeOwner } from "../server/staff/owner.ts";

/** Runs after `npm run build` on Vercel: updates the database, then packs the site the way Vercel wants it (its "Build Output" folder). */
const env = process.env, pooled = env.OWNER_DATABASE_URL ?? env.DATABASE_URL, url = env.DATABASE_URL_UNPOOLED ?? pooled;
if (env.VERCEL_ENV === "production") {
  if (!url || !env.AUTH_SECRET || env.AUTH_SECRET.length < 32) throw new Error("Connect a database and set AUTH_SECRET (32 characters or more) first");
  console.log((await migrate(url)).join("\n") || "Database is up to date");
  await makeLogins(url, env.AUTH_SECRET);
  if (env.FIRST_OWNER_EMAIL) await makeOwner(url, env.FIRST_OWNER_EMAIL.trim().toLowerCase(), "Owner").then(() => console.log("Owner added"), (e) => { if (e.message !== "There is already an owner") throw e; });
}

const out = ".vercel/output", fn = `${out}/functions/index.func`;
rmSync(out, { recursive: true, force: true });
mkdirSync(fn, { recursive: true });
cpSync("build/client", `${out}/static`, { recursive: true, filter: (f) => !f.endsWith(".br") }); // Vercel squeezes files itself
await build({ entryPoints: ["server/hosted.ts"], outfile: "build/server/hosted.js", bundle: true, platform: "node", format: "esm", target: "node22", packages: "external", external: ["../build/server/index.js"], logLevel: "error" });
// The packed file sits beside the site it opens.
writeFileSync("build/server/hosted.js", readFileSync("build/server/hosted.js", "utf8").replace('"../build/server/index.js"', '"./index.js"'));
const { fileList, warnings } = await nodeFileTrace(["build/server/hosted.js"], { ignore: ["node_modules/@img/*{musl,wasm32}*/**", "node_modules/{vite,vitest,rolldown,esbuild,@vercel/nft,typescript}/**"] });
for (const w of warnings) if (!/Failed to (resolve|parse)/.test(w.message)) console.warn(w.message);
for (const f of fileList) {
  const to = join(fn, f);
  mkdirSync(dirname(to), { recursive: true });
  if (!lstatSync(f).isDirectory()) cpSync(realpathSync(f), to);
}
// sharp loads its own machine code by name, which the tracer can miss.
for (const p of readdirSync("node_modules/@img").filter((p) => /linux-x64$/.test(p))) if (!existsSync(join(fn, "node_modules/@img", p, "package.json"))) cpSync(`node_modules/@img/${p}`, join(fn, "node_modules/@img", p), { recursive: true });
writeFileSync(`${fn}/package.json`, '{"type":"module"}');
writeFileSync(`${fn}/.vc-config.json`, JSON.stringify({ runtime: "nodejs22.x", handler: "build/server/hosted.js", launcherType: "Nodejs", shouldAddHelpers: false, supportsResponseStreaming: true, maxDuration: 60, regions: ["fra1"] }));
writeFileSync(`${out}/config.json`, JSON.stringify({
  version: 3,
  routes: [
    { src: "^/assets/.*", headers: { "Cache-Control": "public, max-age=31536000, immutable" }, continue: true },
    { src: "^/sw\\.js$", headers: { "Cache-Control": "no-cache" }, continue: true },
    { handle: "filesystem" },
    { src: "/.*", dest: "/index" },
  ],
  crons: [{ path: "/chores", schedule: "20 4 * * *" }],
}));
console.log(`Packed ${fileList.size} files`);
