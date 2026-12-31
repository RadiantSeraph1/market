import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "../../server/db/client.ts";
import { provider } from "../../server/payments/provider.ts";
import type { Route } from "./+types/webhook";

/** Paystack's messages: check the signature, save, answer. The worker does the rest, and asks Paystack itself before believing anything. */
export async function action({ request }: Route.ActionArgs) {
  if (Number(request.headers.get("content-length") ?? 0) > 200_000) return new Response(null, { status: 413 });
  const body = Buffer.from(await request.arrayBuffer());
  const p = provider();
  const m = body.length <= 200_000 ? p.readWebhook(body, request.headers.get("x-paystack-signature")) : null;
  if (!m) return new Response(null, { status: 401 });
  await db().execute(sql`select note_payment(${p.name}, ${createHash("sha256").update(body).digest()}, ${m.type.slice(0, 80)}, ${m.reference?.slice(0, 100) ?? null}, ${body.toString("utf8")}::jsonb)`);
  return new Response(null, { status: 200 });
}
export const loader = () => new Response(null, { status: 405 });
