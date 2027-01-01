import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { brotliCompressSync } from "node:zlib";

// Runs after every build. Too slow to do for each visitor, so it is done once here.
const dir = "build/client/assets";
for (const f of readdirSync(dir)) if (/\.(js|css)$/.test(f)) writeFileSync(`${dir}/${f}.br`, brotliCompressSync(readFileSync(`${dir}/${f}`)));
