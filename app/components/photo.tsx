import type { ReactNode } from "react";

export type PhotoData = { key: string; alt: string };

/** `moving` marks the one photo that grows from the shop page into the item page. */
export function Photo({ photo, shade, eager, moving, decorative, children }: { photo?: PhotoData | null; shade?: boolean; eager?: boolean; moving?: boolean; decorative?: boolean; children?: ReactNode }) {
  return (
    <span className={shade ? "photo shade" : "photo"} style={moving ? { viewTransitionName: "item" } : undefined}>
      {photo && <img src={`/media/${photo.key}`} alt={decorative ? "" : photo.alt} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" />}
      {children}
    </span>
  );
}
