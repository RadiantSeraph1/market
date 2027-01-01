import { expireOrders, followRefunds, lookForLatePayments, paymentEvents, sendMessages, sendRefunds, tidy } from "./jobs.ts";

/** For a host with no always-on worker: the same jobs, done in the moments after each visit. Copies of the site can run them side by side, because each job claims its rows. */
async function round() {
  const jobs = [paymentEvents, expireOrders, lookForLatePayments, sendRefunds, followRefunds, sendMessages];
  if (Date.now() - tidied > 600_000) { tidied = Date.now(); jobs.push(async () => { await tidy(); return 0; }); }
  for (const job of jobs) {
    try { for (let n = 0; n < 10 && (await job()) >= 50; n++); }
    catch (e) { console.error(`${job.name || "tidy"}:`, e instanceof Error ? e.message : e); }
  }
}
let tidied = 0, last = 0, asked = false, busy: Promise<void> | null = null;

/** `soon` is for visits that may have left work behind, like a payment or a tap on a button. Other visits only check now and then. */
export function chores(soon: boolean): Promise<void> {
  if (!soon && Date.now() - last < 15_000) return Promise.resolve();
  last = Date.now();
  if (busy) { asked ||= soon; return busy; }
  return (busy = (async () => {
    do { asked = false; await round(); } while (asked);
  })().finally(() => { busy = null; }));
}
