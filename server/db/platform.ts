import { connect } from "./client.ts";

let shared: ReturnType<typeof connect> | undefined;
/** Sees every shop. Only the worker and the staff console may import this. */
export function platformDb() {
  const url = process.env.PLATFORM_DATABASE_URL;
  if (!url) throw new Error("Set PLATFORM_DATABASE_URL");
  return (shared ??= connect(url));
}
export type PTx = Parameters<Parameters<ReturnType<typeof platformDb>["transaction"]>[0]>[0];
