type Ask = Event & { prompt(): Promise<unknown> };
let ask: Ask | null = null;
const heard = new Set<() => void>();
const tell = () => heard.forEach((f) => f());
// Android offers this once, soon after the page opens. It is kept quietly: we never interrupt anyone with it.
if (typeof window !== "undefined") {
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ask = e as Ask; tell(); });
  addEventListener("appinstalled", () => { ask = null; tell(); });
}
export const watchInstall = (f: () => void) => { heard.add(f); return () => heard.delete(f); };
export const canAsk = () => !!ask;
export const askInstall = async () => { const a = ask; ask = null; await a?.prompt(); tell(); };
