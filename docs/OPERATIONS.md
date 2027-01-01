# Running DwaLive

For whoever runs the site. The real platform is ready to go on Vercel but is not online yet, and putting it there needs the owner's approval.

## The test version

`render.yaml` describes a private copy on Render's free plan, in Frankfurt. It holds invented data, uses the pretend payment page, and shows every code and text at `/dev/inbox`. The whole site sits behind a passcode (`TEST_SITE_CODE`, kept in Render, never here). Never put real people's details in it.

- It is meant to update itself when this branch passes its checks, but on 31 December 2026 it did not. Start a deploy in Render after each push, and check which version is live.
- It sleeps after 15 minutes without a visitor. The next visit takes about a minute.
- Its free database expires on 30 January 2027. Everything in it is invented, so a new one can simply be made.
- The console owner is `owner@example.com`; its code appears in the inbox.

## The real site, on Vercel

The owner chose to start on Vercel and pay when demand rises. `vercel.json` and `scripts/vercel.ts` do the packing; each update also brings the database up to date first.

**What the free plan allows.** Vercel's [terms](https://vercel.com/legal/terms) limit the free Hobby plan to personal, non-commercial use. It is fine for setting up and trying Paystack's test mode behind a passcode. **Move to Pro ($20 a month) before the first real sale**, or Vercel may switch the site off without notice.

**No worker.** Vercel only runs the site while it answers someone. So after each visit, and after each message from Paystack, the site does any waiting work: confirming payments, releasing unpaid items, sending texts, following refunds (`server/worker/chores.ts`). Vercel also calls `/chores` once a day. What this means in practice:
- A payment is confirmed by Paystack's message or by the buyer's own order page, in seconds.
- With nobody on any page, an unpaid item goes back on sale at the next visit, not on the minute. A text that failed is also tried again at the next visit.
- If that ever matters, any scheduler can call `/chores` every few minutes with the secret.

Settings, in Vercel for **Production only**:

| Setting | Value |
|---|---|
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | Added by connecting a Neon database (Frankfurt) to the project |
| `BLOB_READ_WRITE_TOKEN` | Added by connecting a **private** Blob store (photos) |
| `AUTH_SECRET` | 40 or more random characters. The four limited database logins also come from it |
| `CRON_SECRET` | 32 or more random characters, for the daily call |
| `PRIVATE_SITE_CODE` | 10 or more letters. Keeps the site closed until opening. Test payments refuse to run without it |
| `FIRST_OWNER_EMAIL` | Who signs in at `/staff` first. Remove it afterwards |
| `APP_URL` | `https://dwalivegh.com`, once bought |
| `MESSAGES` | `real` |
| `RESEND_API_KEY`, `EMAIL_FROM` | Email. `EMAIL_FROM` looks like `DwaLive <hello@dwalivegh.com>`; the address must be verified in Resend |
| `MNOTIFY_API_KEY`, `SMS_SENDER` | Texts. The sender name (11 letters at most) must be approved by mNotify |
| `PAYMENTS`, `PAYSTACK_SECRET_KEY` | `paystack` and a key starting `sk_test_` |

In Paystack's test settings, the webhook address is `https://<site>/hooks/paystack`.

## Before the first real sale

| Needed | Why | State |
|---|---|---|
| Web address | Links, sign-in and payments all use it | **dwalivegh.com** chosen, not bought |
| SMS and email | Codes, order links, updates | mNotify and Resend are built in, tried only against stand-ins. Each needs its key |
| Photo storage | Vercel keeps no files between visits | Vercel Blob is built in, not yet tried for real. Needs its store |
| Vercel Pro | The free plan is not for shops that sell | Not bought |
| Paystack test key | Payments have only run against our pretend payment page | The owner has a registered account; needs its test key |
| Paystack's written approval | Real money. The code refuses live keys until this is lifted on purpose | Not received |
| Terms, privacy notice, data protection registration | Buyers' names, phones and addresses are kept | Needs a lawyer |

## Settings

`.env.example` lists every one. The table above covers Vercel. On a server of our own instead:

- Four database logins, one for each job, each with its own password: `dwalive_web`, `dwalive_auth`, `dwalive_platform` (worker), `dwalive_staff` (console). `scripts/dev-db.sh roles` shows what each belongs to.
- `OWNER_DATABASE_URL` is for migrations and backups only. Never give it to the website or the worker.
- `AUTH_SECRET`: long and random. Changing it signs everyone out, breaks old order links **and unlocks nobody's authenticator app**, so staff would need their second step reset. Keep a sealed copy.
- `BEHIND_PROXY=1`: needed wherever the host handles https for us. Without it every form is refused.
- `STAFF_HOST`: the only address the console answers on.
- `TRUSTED_IP_HEADER`: the header in which the host reports the visitor's address. Without it, limits count by phone and email only.

Run two programs: the website (`npm start`) and the worker (`npm run worker`). Without the worker no payment is ever confirmed.

## The first owner

On Vercel, `FIRST_OWNER_EMAIL` does this. Elsewhere, or to reset a lost phone (run it from a trusted computer with the database owner's address):

```bash
npm run staff:owner -- owner@example.com "Their name"   # once, on the server
npm run staff:owner -- owner@example.com --lost-phone   # if they lose their phone and recovery codes
```

Then sign in at `/staff`. The owner should next invite a second person with finance: nobody can approve a refund they asked for, or change a shop's payout account alone.

## Backups

```bash
node --env-file=.env scripts/backup.ts save  backup.dump
node --env-file=.env scripts/backup.ts check backup.dump
```

`check` restores into a separate database, compares orders, payments, books, stock and staff record with the totals taken at the moment of the backup, then removes that database. Do it monthly and after every database change. Backups hold buyers' details: encrypt them, keep them out of this repository, and delete them on schedule.

## When something goes wrong

| What you see | Do this |
|---|---|
| Money or stock looks wrong | Console → Settings → turn **Buying** off. Orders already placed carry on. Then look at Refunds. |
| "Payment messages couldn't be checked" on the overview | Is the worker running? Is Paystack up? The worker tries again by itself. Never mark an order paid by hand. |
| Refund "Needs a person" | Look for it in Paystack first. Only send again if it isn't there. |
| "Payment didn't match" | Compare the reference in Paystack with the order. Don't send the goods until it is sorted out. |
| A seller is cheating buyers | Pause the shop with a reason, then deal with its paid orders one by one. |
| A staff account may be stolen | Owner: Team → Remove. It signs them out at once. Then read the Record for that person. |
| Database lost | Stop website and worker, restore the newest backup, compare payments since then with Paystack's list, then start again. |
