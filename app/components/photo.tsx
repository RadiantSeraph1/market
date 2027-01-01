import type { ReactNode } from "react";

export type PhotoData = { key: string; alt: string };

/** `moving` marks the one photo that grows from the shop page into the item page. */
export function Photo({ photo, shade, eager, moving, decorative, children }: { photo?: PhotoData | null; shade?: boolean; eager?: boolean; moving?: boolean; decorative?: boolean; children?: ReactNode }) {
  return (
    <span className={shade ? "photo shade" : "photo"} style={moving ? { viewTransitionName: "item" } : undefined}>
      {photo && <img srcSet={eager ? `/media/mid/${photo.key} 800w, /media/${photo.key} 1080w` : undefined} sizes={eager ? "(min-width: 900px) 50vw, 100vw" : undefined} src={`/media/${eager ? "" : "small/"}${photo.key}`} alt={decorative ? "" : photo.alt} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" />}
      {children}
    </span>
  );
}
