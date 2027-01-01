/** node scripts/load.ts http://127.0.0.1:3111/s/adwoas-closet   A busy live: 300 phones watching, 60 loading pages non-stop, for 20 seconds. */
export {};
const url = process.argv[2]!, WATCH = 300, BUSY = 60, stop = Date.now() + 20_000, took: number[] = [];
let bad = 0;
if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) throw new Error("Only for a server on this machine");
const end = new AbortController();
const watching = await Promise.all(Array.from({ length: WATCH }, () => fetch(`${url}/now`, { signal: end.signal }).then((r) => r.ok, () => false)));
await Promise.all(Array.from({ length: BUSY }, async () => {
  while (Date.now() < stop) { const t = performance.now(); try { const r = await fetch(url); await r.text(); if (!r.ok) bad++; } catch { bad++; } took.push(performance.now() - t); }
}));
end.abort();
took.sort((a, b) => a - b);
const at = (p: number) => `${Math.round(took[Math.floor(took.length * p)]!)} ms`;
console.log({ watching: watching.filter(Boolean).length, pages: took.length, perSecond: Math.round(took.length / 20), failed: bad, half: at(0.5), slowest5percent: at(0.95), slowest1percent: at(0.99) });
process.exit(0);
