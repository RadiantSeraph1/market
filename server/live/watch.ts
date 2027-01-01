import pg from "pg";
import { noServer } from "../config.ts";
import { shopPage } from "../shops/storefront.ts";

/** Sends the item being shown to every open page of a shop. One database listener serves all of them. */
type Send = (data: string) => void;
const watching = new Map<string, Set<Send>>();
/** The latest message per watched shop, so a page that joins mid-change is not left behind. */
const latest = new Map<string, string>();
let listener: Promise<void> | null = null;

/** What a page that follows the live needs to know. */
export async function nowShowing(shopId: string) {
  const { now, live } = await shopPage(shopId);
  return JSON.stringify({ now, on: live?.on ?? false });
}

async function tell(shopId: string) {
  const all = watching.get(shopId);
  if (!all?.size) return;
  // Worked out once however many people are watching.
  const data = await nowShowing(shopId);
  latest.set(shopId, data);
  for (const send of all) send(data);
}

async function listen() {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  const again = () => { listener = null; if (watching.size) setTimeout(start, 2000).unref(); };
  c.on("error", (e) => console.error("live listener lost:", e.message));
  c.on("end", again);
  c.on("notification", (m) => { if (m.payload) tell(m.payload).catch((e) => console.error("live update failed:", e.message)); });
  await c.connect();
  await c.query("listen live");
  // Anything that changed while we were not listening.
  for (const id of watching.keys()) void tell(id).catch(() => {});
}
function start() {
  listener ??= listen().catch((e) => { console.error("live listener:", e.message); listener = null; setTimeout(start, 3000).unref(); });
  return listener;
}

const MAX_PER_SERVER = 5000;
/** A stream of updates for one page. Null when the server is full, or when there is no server to hold it open; the page then asks every few seconds. */
export function watchShop(shopId: string, signal: AbortSignal): ReadableStream<Uint8Array> | null {
  if (noServer()) return null;
  let total = 0;
  for (const s of watching.values()) total += s.size;
  if (total >= MAX_PER_SERVER) return null;
  const enc = new TextEncoder();
  let stop = () => {};
  return new ReadableStream({
    start(ctl) {
      const send: Send = (d) => { try { ctl.enqueue(enc.encode(`data: ${d}\n\n`)); } catch { stop(); } };
      // Phone networks drop silent connections.
      const beat = setInterval(() => { try { ctl.enqueue(enc.encode(":\n\n")); } catch { stop(); } }, 25_000);
      const set = watching.get(shopId) ?? new Set();
      watching.set(shopId, set.add(send));
      stop = () => { clearInterval(beat); set.delete(send); if (!set.size && watching.get(shopId) === set) { watching.delete(shopId); latest.delete(shopId); } try { ctl.close(); } catch { /* already closed */ } };
      signal.addEventListener("abort", stop, { once: true });
      ctl.enqueue(enc.encode("retry: 4000\n\n"));
      if (latest.has(shopId)) send(latest.get(shopId)!);
      void start();
    },
    cancel() { stop(); },
  }, { highWaterMark: 16 });
}
