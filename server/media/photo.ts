import sharp from "sharp";
import { readPhoto, savePhoto } from "./store.ts";

const MAX_BYTES = 12 * 1024 * 1024;

/** Checks that an upload really is a photo, then makes our own copy. That drops hidden data such as where it was taken. */
export async function storePhoto(shopId: string, file: File): Promise<{ key: string; width: number; height: number } | null> {
  if (!file.size || file.size > MAX_BYTES) return null;
  const input = Buffer.from(await file.arrayBuffer());
  try {
    const open = () => sharp(input, { limitInputPixels: 60_000_000, failOn: "error" });
    if (!["jpeg", "png", "webp"].includes((await open().metadata()).format ?? "")) return null;
    const { data, info } = await open().rotate().resize(1080, 1440, { fit: "inside", withoutEnlargement: true }).webp({ quality: 74 }).toBuffer({ resolveWithObject: true });
    const key = `p/${shopId}/${crypto.randomUUID()}.webp`;
    await savePhoto(key, data);
    return { key, width: info.width, height: info.height };
  } catch (e) {
    if (/unsupported|corrupt|exceeds pixel|Input|VipsJpeg|premature/i.test((e as Error).message)) return null;
    throw e;
  }
}

const making = new Map<string, Promise<Uint8Array | null>>();
const SIZES = { small: [480, 66], mid: [800, 70] } as const;
/** Lighter copies: "small" for grids and lists, "mid" for the main photo on most phones. Made the first time someone asks, then kept beside the original. */
export async function lighterPhoto(size: keyof typeof SIZES, key: string): Promise<Uint8Array | null> {
  const small = `${size}/${key}`, [width, quality] = SIZES[size], had = await readPhoto(small);
  if (had) return had;
  const busy = making.get(small) ?? (async () => {
    const full = await readPhoto(key);
    if (!full) return null;
    const bytes = await sharp(full).resize(width, Math.round((width * 4) / 3), { fit: "inside", withoutEnlargement: true }).webp({ quality }).toBuffer();
    await savePhoto(small, bytes);
    return bytes;
  })().finally(() => making.delete(small));
  making.set(small, busy);
  return busy;
}
