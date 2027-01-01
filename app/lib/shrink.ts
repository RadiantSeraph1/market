/** Makes phone photos small before they are sent, to save the seller's data. Falls back to the original. */
export async function shrink(file: File): Promise<File> {
  try {
    const img = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, 1440 / Math.max(img.width, img.height));
    if (k === 1 && file.size < 500_000) return file;
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const at = (q: number) => new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", q));
    let blob = await at(0.85);
    if (blob && blob.size > 600_000) blob = await at(0.6); // six photos must fit in one upload
    return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}
