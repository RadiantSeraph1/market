import { data, Form, Link, redirect } from "react-router";
import { currentUser, sendEmailCode, signInWithCode } from "../../../server/auth/auth.ts";
import { Bar, Field, Send } from "~/components/parts";
import { text } from "~/lib/form";
import { allowVisitor, bad, safeNext, withCookies } from "~/lib/seller.server";
import { waiting } from "~/lib/waiting.server";
import type { Route } from "./+types/sign-in";

export async function loader({ request }: Route.LoaderArgs) {
  const u = new URL(request.url), buying = u.pathname.startsWith("/account"), next = safeNext(u.searchParams.get("next") ?? (buying ? "/account" : null));
  if (await currentUser(request.headers)) throw redirect(next);
  return { next, buying, sentTo: await waiting("email").read(request) };
}

export async function action({ request }: Route.ActionArgs) {
  const f = await request.formData(), wait = waiting("email");
  if (f.get("do") === "change") return data(null, { headers: { "Set-Cookie": await wait.clear() } });
  const email = text(f, "email", 200).toLowerCase(), code = text(f, "code", 12).replace(/\D/g, "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return bad({ step: "email" as const, email, error: "Check this email address" });
  if (f.get("do") === "verify") {
    const r = await signInWithCode(email, code, request.headers);
    if ("cookies" in r) return withCookies(safeNext(f.get("next")), [...r.cookies, await wait.clear()]);
    return bad({ step: "code" as const, email, error: r.problem === "too-many" ? "Too many tries. Wait an hour, then ask for a new code." : "That code is wrong or has run out. Check it, or send a new one." });
  }
  const problem = (await allowVisitor(request, "email-code-ip", 20, 60)) ? await sendEmailCode(email, request.headers) : "too-many";
  if (problem) return bad({ step: "email" as const, email, error: problem === "not-sent" ? "We couldn’t send the code just now. Try again in a minute." : "Too many codes for now. Try again in an hour." });
  return data({ step: "code" as const, email, error: undefined }, await wait.set(email));
}

export const meta = () => [{ title: "Sign in, DwaLive" }];

export default function SignIn({ loaderData: { next, buying, sentTo }, actionData }: Route.ComponentProps) {
  const a = actionData ?? (sentTo ? { step: "code" as const, email: sentTo, error: undefined } : null);
  return (
    <div className="solo">
      <Bar title="DwaLive"><Link className="link" to="/">Home</Link></Bar>
      <main className="main">
        {a?.step === "code" ? (
          <>
            <div><h1>Type the code we sent</h1><p className="lead">It’s in your email at <b>{a.email}</b>. It works for 10 minutes.</p></div>
            <Form method="post" className="stack" key="code">
              <input type="hidden" name="email" value={a.email} /><input type="hidden" name="next" value={next} />
              <Field label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required autoFocus error={a.error} />
              <Send name="do" value="verify">Continue</Send>
            </Form>
            <Form method="post"><input type="hidden" name="email" value={a.email} /><Send className="link" name="do" value="send">Send a new code</Send></Form>
            <Form method="post"><Send className="link" name="do" value="change">Use a different email</Send></Form>
          </>
        ) : (
          <>
            <div><h1>{buying ? "See your orders" : "Sell on your next live"}</h1><p className="lead">{buying ? "Type your email and we’ll send a code. You never need an account to buy; it just keeps your orders and addresses together." : "Type your email and we’ll send a code. It works for new shops and for signing back in. No password to remember."}</p></div>
            <Form method="post" className="stack" key="email">
              <Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={a?.email} error={a?.error} />
              <Send name="do" value="send">Send my code</Send>
            </Form>
          </>
        )}
      </main>
    </div>
  );
}
