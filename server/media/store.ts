import { resolve, sep } from "node:path";
import { get, put } from "@vercel/blob";
import { getFile, putFile } from "../practice.ts";

/** Photo storage. On this machine it is a folder. With BLOB_READ_WRITE_TOKEN it is Vercel's file storage, kept private: photos are only ever served by our own /media page. */
const root = () => resolve(process.env.MEDIA_DIR ?? ".data/media");

const blob = () => process.env.BLOB_READ_WRITE_TOKEN;

function pathFor(key: string) {
  if (!/^[a-z0-9][a-z0-9/-]*\.webp$/.test(key)) return null;
  const p = resolve(root(), key);
  return p.startsWith(root() + sep) ? p : null;
}

export async function readPhoto(key: string) {
  const p = pathFor(key), token = blob();
  if (!p) return null;
  if (!token) return getFile(p);
  const found = await get(key, { access: "private", token });
  return found?.statusCode === 200 ? Buffer.from(await new Response(found.stream).arrayBuffer()) : null;
}

export async function savePhoto(key: string, bytes: Uint8Array) {
  const p = pathFor(key);
  if (!p) throw new Error("Bad photo key");
  const token = blob();
  if (token) await put(key, Buffer.from(bytes), { access: "private", token, contentType: "image/webp", allowOverwrite: true });
  else await putFile(p, bytes);
}
