import sharp from "sharp";
import { savePhoto } from "./store.ts";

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
