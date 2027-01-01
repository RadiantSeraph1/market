import { provider } from "../payments/provider.ts";
import { expireOrders, lookForLatePayments, paymentEvents, sendMessages, sendRefunds, followRefunds, tidy } from "./jobs.ts";

provider(); // stop at once if payments are not set up properly
let on = true;
for (const s of ["SIGTERM", "SIGINT"] as const) process.on(s, () => { on = false; });

/** Runs one job over and over. It goes again at once while there is a backlog, and never overlaps itself. */
async function repeat(job: () => Promise<number>, seconds: number) {
  while (on) {
    let done = 0;
    try { done = await job(); } catch (e) { console.error(`${job.name}:`, e instanceof Error ? e.message : e); }
    if (done < 50) for (let t = 0; on && t < seconds * 4; t++) await new Promise((ok) => setTimeout(ok, 250));
  }
}
console.log("worker started");
await Promise.all([repeat(paymentEvents, 0.5), repeat(sendMessages, 1), repeat(expireOrders, 5), repeat(lookForLatePayments, 60), repeat(sendRefunds, 2), repeat(followRefunds, 5), repeat(tidy, 600)]);
process.exit(0);
