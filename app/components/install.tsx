import { useEffect, useState, useSyncExternalStore } from "react";
import { askInstall, canAsk, watchInstall } from "~/lib/install";

type Where = "app" | "inside" | "safari" | "iphone" | "other";
/** Quiet help for putting this on the home screen. Hidden once it is there. */
export function Install({ what }: { what: string }) {
  const [where, set] = useState<Where | null>(null), ready = useSyncExternalStore(watchInstall, canAsk, () => false);
  useEffect(() => {
    const ua = navigator.userAgent;
    set(matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone ? "app" : /musical_ly|Bytedance|TikTok|Instagram|FBAN|FBAV/i.test(ua) ? "inside" : /iPhone|iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1) ? (/CriOS|FxiOS|EdgiOS/.test(ua) ? "iphone" : "safari") : "other");
  }, []);
  if (!where || where === "app") return null;
  return (
    <details className="wrong"><summary>Put {what} on your home screen</summary>
      {ready ? <button type="button" className="btn pale" onClick={() => void askInstall()}>Add it now</button>
        : <p>{where === "inside" ? "First open this page in your normal browser: tap the three dots at the top, then “Open in browser”." : where === "safari" ? "Tap the share button (a square with an arrow), scroll down, then tap “Add to Home Screen”. If you can’t see the button, tap the three dots first." : where === "iphone" ? "Tap the share button beside the web address (a square with an arrow), then “Add to Home Screen”. If it isn’t in the list, open this page in Safari and try there." : "Open your browser’s menu, then tap “Add to Home screen” or “Install”."}</p>}
    </details>
  );
}
