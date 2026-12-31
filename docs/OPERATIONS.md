# Running DwaLive

For whoever runs the servers. The real platform is not hosted yet, and hosting it needs the owner's approval.

## The test version

`render.yaml` describes a private copy on Render's free plan, in Frankfurt. It holds invented data, uses the pretend payment page, and shows every code and text at `/dev/inbox`. The whole site sits behind a passcode (`TEST_SITE_CODE`, kept in Render, never here). Never put real people's details in it.

- It is meant to update itself when this branch passes its checks, but on 31 December 2026 it did not. Start a deploy in Render after each push, and check which version is live.
- It sleeps after 15 minutes without a visitor. The next visit takes about a minute.
- Its free database expires on 30 January 2027. Everything in it is invented, so a new one can simply be made.
- The console owner is `owner@example.com`; its code appears in the inbox.

## Before the first real server

| Needed | Why | State |
|---|---|---|
| Web address | Links, sign-in and payments all use it | Not chosen |
| SMS and email company | Codes, order links, updates. `server/messages/send.ts` refuses to send until one is connected | Not chosen |
| Photo storage | `server/media/store.ts` writes to a folder. A host that wipes its disk needs object storage or a kept disk | Not connected |
| Paystack test key | Payments have only run against our pretend payment page | Needs the owner's account |
| Paystack's written approval | Real money. The code refuses live keys until this is lifted on purpose | Not received |
| Terms, privacy notice, data protection registration | Buyers' names, phones and addresses are kept | Needs a lawyer |

## Settings

`.env.example` lists every one. On a real server:

- Four database logins, one for each job, each with its own password: `dwalive_web`, `dwalive_auth`, `dwalive_platform` (worker), `dwalive_staff` (console). `scripts/dev-db.sh roles` shows what each belongs to.
- `OWNER_DATABASE_URL` is for migrations and backups only. Never give it to the website or the worker.
- `AUTH_SECRET`: long and random. Changing it signs everyone out, breaks old order links **and unlocks nobody's authenticator app**, so staff would need their second step reset. Keep a sealed copy.
- `BEHIND_PROXY=1`: needed wherever the host handles https for us. Without it every form is refused.
- `STAFF_HOST`: the only address the console answers on.
- `TRUSTED_IP_HEADER`: the header in which the host reports the visitor's address. Without it, limits count by phone and email only.

Run two programs: the website (`npm start`) and the worker (`npm run worker`). Without the worker no payment is ever confirmed.

## The first owner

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
