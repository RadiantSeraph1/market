// Keeps only what never changes: our styles, scripts and fonts, plus one page that says "you're offline".
// Prices, stock, orders and payments are never kept, so an old one can never be shown as if it were true.
const KEEP = "dwalive-1", OFFLINE = "/offline.html";
addEventListener("install", (e) => { e.waitUntil(caches.open(KEEP).then((c) => c.add(new Request(OFFLINE, { cache: "reload" }))).then(() => skipWaiting())); });
addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== KEEP).map((k) => caches.delete(k)))).then(() => clients.claim())); });
addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  if (r.mode === "navigate") return e.respondWith(fetch(r).catch(() => caches.match(OFFLINE)));
  if (u.pathname.startsWith("/assets/")) e.respondWith(asset(r));
});
async function asset(r) {
  const c = await caches.open(KEEP), had = await c.match(r);
  if (had) return had;
  const res = await fetch(r);
  if (res.ok) {
    await c.put(r, res.clone()).catch(() => {}); // a full phone must not break the page
    const keys = (await c.keys()).filter((k) => !k.url.endsWith(OFFLINE));
    await Promise.all(keys.slice(0, Math.max(0, keys.length - 150)).map((k) => c.delete(k)));
  }
  return res;
}
