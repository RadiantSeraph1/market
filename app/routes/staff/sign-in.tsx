import { data, Form, redirect } from "react-router";
import { beginStaff, cookie, currentStaff, sendStaffCode } from "../../../server/staff/session.ts";
import { Bar, Field, Send } from "~/components/parts";
import { text } from "~/lib/form";
import { allowVisitor, bad, withCookies } from "~/lib/seller.server";
import { rightHost } from "~/lib/staff.server";
import { waiting } from "~/lib/waiting.server";
import type { Route } from "./+types/sign-in";

export async function loader({ request }: Route.LoaderArgs) {
  rightHost(request);
  if (await currentStaff(request.headers)) throw redirect("/staff");
  return { sentTo: await waiting("staff").read(request) };
}
export async function action({ request }: Route.ActionArgs) {
  rightHost(request);
  const f = await request.formData(), email = text(f, "email", 200).toLowerCase(), wait = waiting("staff");
  if (f.get("do") === "change") return data(null, { headers: { "Set-Cookie": await wait.clear() } });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return bad({ step: "email" as const, email, error: "Check this email address" });
  if (f.get("do") === "verify") {
    const token = await beginStaff(email, text(f, "code", 12).replace(/\D/g, ""), request.headers);
    if (token) return withCookies("/staff/second-step", [cookie(token), await wait.clear()]);
    return bad({ step: "code" as const, email, error: "That code is wrong or has run out." });
  }
  // A failed send is only logged: saying so here would tell a stranger who is on the team.
  const problem = (await allowVisitor(request, "staff-code-ip", 20, 60)) ? await sendStaffCode(email, request.headers) : "too-many";
  if (problem === "too-many") return bad({ step: "email" as const, email, error: "Too many codes for now. Try again in an hour." });
  return data({ step: "code" as const, email, error: undefined }, await wait.set(email));
}
export const meta = () => [{ title: "DwaLive staff" }, { name: "robots", content: "noindex" }];

export default function SignIn({ loaderData: { sentTo }, actionData }: Route.ComponentProps) {
  const a = actionData ?? (sentTo ? { step: "code" as const, email: sentTo, error: undefined } : null);
  return (
    <div className="solo">
      <Bar title="DwaLive staff" />
      <main className="main">
        {a?.step === "code" ? (
          <>
            <div><h1>Type the code we sent</h1><p className="lead">If <b>{a.email}</b> is on the team, a code is in that inbox now.</p></div>
            <Form method="post" className="stack" key="code"><input type="hidden" name="email" value={a.email} /><Field label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required autoFocus error={a.error} /><Send name="do" value="verify">Continue</Send></Form>
            <Form method="post"><Send className="link" name="do" value="change">Use a different email, or send it again</Send></Form>
          </>
        ) : (
          <>
            <div><h1>Staff sign-in</h1><p className="lead">Use the email you were invited with.</p></div>
            <Form method="post" className="stack" key="email"><Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={a?.email} error={a?.error} /><Send name="do" value="send">Send my code</Send></Form>
          </>
        )}
      </main>
    </div>
  );
}
