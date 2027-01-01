import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { authSecret } from "../config.ts";

/** Six-digit codes from an authenticator app (RFC 6238: SHA-1, 30 seconds). */
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(b: Buffer) {
  let bits = "", out = "";
  for (const x of b) bits += x.toString(2).padStart(8, "0");
  for (let i = 0; i < bits.length; i += 5) out += ABC[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)];
  return out;
}
export function codeAt(secret: Buffer, step: number) {
  const n = Buffer.alloc(8); n.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", secret).update(n).digest(), at = h[19]! & 15;
  return String((h.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
/** Which 30 seconds this code belongs to, allowing one step either side for a slow clock. Null if it is wrong. */
export function stepOf(secret: Buffer, typed: string, now = Date.now()) {
  if (!/^\d{6}$/.test(typed)) return null;
  const s = Math.floor(now / 30_000);
  return [s, s - 1, s + 1].find((x) => timingSafeEqual(Buffer.from(codeAt(secret, x)), Buffer.from(typed))) ?? null;
}

const key = () => Buffer.from(hkdfSync("sha256", authSecret(), "", "staff second factor", 32));
export function seal(secret: Buffer) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key(), iv);
  return Buffer.concat([iv, c.update(secret), c.final(), c.getAuthTag()]).toString("base64");
}
export function unseal(text: string) {
  const b = Buffer.from(text, "base64"), d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12), { authTagLength: 16 });
  d.setAuthTag(b.subarray(-16));
  return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]);
}
/** Ten codes for a lost phone. Fifty random bits each, so guessing is hopeless even without limits. */
export const recoveryCodes = () => Array.from({ length: 10 }, () => base32(randomBytes(10)).slice(0, 10).toLowerCase().replace(/(.{5})/, "$1-"));
export const recoveryHash = (typed: string) => createHash("sha256").update(typed.toLowerCase().replace(/[^a-z2-7]/g, "")).digest();
