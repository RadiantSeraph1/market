import { redirect } from "react-router";
import { cookie, currentStaff, leaveStaff } from "../../../server/staff/session.ts";
import type { Route } from "./+types/sign-out";

export async function action({ request }: Route.ActionArgs) {
  const me = await currentStaff(request.headers);
  if (me) await leaveStaff(me.token);
  return redirect("/staff/sign-in", { headers: { "Set-Cookie": cookie("") } });
}
export const loader = () => redirect("/staff");
