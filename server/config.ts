/** Where the site is served from. Only a site on this machine may use the local shortcuts below. */
export const appUrl = () => process.env.APP_URL ?? "http://localhost:5173";
/** On Vercel the site runs only while it answers someone. Nothing may wait in the background between visits. */
export const noServer = () => process.env.VERCEL === "1";
export const isLocal = () => ["localhost", "127.0.0.1"].includes(new URL(appUrl()).hostname);

export function authSecret() {
  const s = process.env.AUTH_SECRET ?? "";
  if (!isLocal() && (s.length < 32 || s.startsWith("local-"))) throw new Error("Set AUTH_SECRET to a long random value");
  if (!s) throw new Error("Set AUTH_SECRET");
  return s;
}
