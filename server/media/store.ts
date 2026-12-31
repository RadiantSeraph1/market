import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";

/** Photo storage. On this machine it is a folder; a hosted version can swap in object storage behind the same two calls. */
const root = () => resolve(process.env.MEDIA_DIR ?? ".data/media");

function pathFor(key: string) {
  if (!/^[a-z0-9][a-z0-9/-]*\.webp$/.test(key)) return null;
  const p = resolve(root(), key);
  return p.startsWith(root() + sep) ? p : null;
}

export async function readPhoto(key: string) {
  const p = pathFor(key);
  return p ? readFile(p).catch((e) => { if (e.code === "ENOENT") return null; throw e; }) : null;
}

export async function savePhoto(key: string, bytes: Uint8Array) {
  const p = pathFor(key);
  if (!p) throw new Error("Bad photo key");
  await mkdir(dirname(p), { recursive: true });
  await writeFile(p, bytes);
}
