import { Form, Link, redirect } from "react-router";
import { enrol, passCode } from "../../../server/staff/session.ts";
import { Bar, Field, Send } from "~/components/parts";
import { text } from "~/lib/form";
import { bad } from "~/lib/seller.server";
import { requireStaff } from "~/lib/staff.server";
import type { Route } from "./+types/second-step";

export async function loader({ request }: Route.LoaderArgs) {
  const me = await requireStaff(request, false);
  if (me.passed) throw redirect("/staff");
  return { app: await enrol(me) };
}
export async function action({ request }: Route.ActionArgs) {
  const me = await requireStaff(request, false), r = await passCode(me, text(await request.formData(), "code", 20));
  if ("problem" in r) return bad({ error: r.problem === "too-many" ? "Too many tries. Wait 15 minutes." : "That code is wrong or already used. Wait for the next one.", recovery: null });
  if (!r.recovery) throw redirect("/staff");
  return { error: undefined, recovery: r.recovery };
}
// The recovery codes are shown once, so the page must not reload itself away from them.
export const shouldRevalidate = () => false;
export const meta = () => [{ title: "Second step, DwaLive staff" }];

export default function Second({ loaderData: { app }, actionData: a }: Route.ComponentProps) {
  return (
    <div className="solo">
      <Bar title="DwaLive staff" />
      <main className="main">
        {a?.recovery ? (
          <>
            <div><h1>Save these codes now</h1><p className="lead">Each one gets you in once if you lose your phone. We can’t show them again.</p></div>
            <ul className="codes">{a.recovery.map((c) => <li key={c}>{c}</li>)}</ul>
            <Link className="btn" to="/staff">I’ve saved them</Link>
          </>
        ) : (
          <>
            {app ? (
              <>
                <div><h1>Protect your account</h1><p className="lead">Add DwaLive to an authenticator app, like Google Authenticator. Then type the 6 numbers it shows.</p></div>
                <div className="qr" dangerouslySetInnerHTML={{ __html: app.picture }} role="img" aria-label="Picture to scan with your authenticator app" />
                <p>On this phone? <a className="inline" href={app.link}>Open your authenticator app</a>, or type this in: <b className="secret">{app.typed}</b></p>
              </>
            ) : <div><h1>Code from your app</h1><p className="lead">Open your authenticator app and type the 6 numbers. Lost your phone? Use a recovery code.</p></div>}
            <Form method="post" className="stack"><Field label="Code" name="code" autoComplete="one-time-code" maxLength={20} required autoFocus={!app} error={a?.error} /><Send>Continue</Send></Form>
          </>
        )}
      </main>
    </div>
  );
}
