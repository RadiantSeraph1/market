import { createHash, createHmac } from "node:crypto";
import { appUrl, authSecret } from "../config.ts";

/** The private part of a buyer's order link. Made from the checkout's key and our secret, so it need not be stored anywhere. */
export const linkToken = (checkoutKey: string) => createHmac("sha256", authSecret()).update(`order:${checkoutKey}`).digest("base64url").slice(0, 32);
export const linkHash = (token: string) => createHash("sha256").update(token).digest();
export const orderUrl = (checkoutKey: string) => `${appUrl()}/o/${linkToken(checkoutKey)}`;
