import { redirect } from "react-router";
import { signOut } from "../../../server/auth/auth.ts";
import { withCookies } from "~/lib/seller.server";
import type { Route } from "./+types/sign-out";

export const loader = () => redirect("/sell");
export const action = async ({ request }: Route.ActionArgs) => withCookies("/", await signOut(request.headers));
