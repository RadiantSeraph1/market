import { useState } from "react";
import { Icon } from "./icon";

export function Share({ url, title, label = "Share shop" }: { url: string; title: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    try {
      if (navigator.share) return await navigator.share({ url, title });
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* they closed the share sheet */ }
  };
  return <button type="button" className="link" onClick={share}><Icon name="share-network" /><span role="status">{copied ? "Link copied" : label}</span></button>;
}
