import { useEffect } from "react";
import { Form, NavLink, Outlet, useLocation } from "react-router";
import type { Role } from "../../../server/staff/session.ts";
import { todo, type Todo } from "../../../server/staff/desk.ts";
import { Icon, type IconName } from "~/components/icon";
import { requireStaff, staff } from "~/lib/staff.server";
import type { Route } from "./+types/frame";

export const middleware: Route.MiddlewareFunction[] = [async ({ request, context }, next) => { context.set(staff, await requireStaff(request)); return next(); }];
export async function loader({ context }: Route.LoaderArgs) {
  const me = context.get(staff);
  return { me: { name: me.name, email: me.email, roles: me.roles, fresh: me.fresh }, todo: await todo(me.token) };
}
export const meta = () => [{ title: "DwaLive staff" }, { name: "robots", content: "noindex" }];

const TABS: [string, string, IconName, Role[], (t: Todo) => number][] = [
  ["/staff", "Overview", "house", ["owner", "operations", "moderation", "support", "finance", "reporting"], () => 0],
  ["/staff/shops", "Shops", "storefront", ["owner", "operations", "moderation", "support", "finance"], (t) => t.openings],
  ["/staff/reports", "Reports", "flag", ["owner", "operations", "moderation", "support"], (t) => t.reports],
  ["/staff/orders", "Orders", "package", ["owner", "operations", "support", "finance"], () => 0],
  ["/staff/problems", "Problems", "chat-circle", ["owner", "operations", "support", "finance"], (t) => t.disputes],
  ["/staff/money", "Refunds", "arrow-u-up-left", ["owner", "operations", "support", "finance"], (t) => t.refunds + t.cases + t.accounts],
  ["/staff/numbers", "Numbers", "chart-bar", ["owner", "operations", "moderation", "finance", "reporting"], () => 0],
  ["/staff/people", "Team", "users-three", ["owner"], () => 0],
  ["/staff/log", "Record", "clock-counter-clockwise", ["owner", "operations", "moderation", "support", "finance"], () => 0],
  ["/staff/settings", "Settings", "gear-six", ["owner"], () => 0],
];
export default function Frame({ loaderData: { me, todo } }: Route.ComponentProps) {
  const { pathname } = useLocation();
  // On a phone the tabs scroll sideways: bring the open one into view without moving the page.
  useEffect(() => { const a = document.querySelector<HTMLElement>(".desk .nav [aria-current]"); if (a) a.parentElement!.scrollLeft = a.offsetLeft - 120; }, [pathname]);
  return (
    <div className="sell desk">
      <nav className="nav" aria-label="Staff console">
        <b className="shopname">DwaLive staff</b>
        {TABS.filter(([, , , roles]) => me.roles.some((r) => roles.includes(r))).map(([to, label, icon, , count]) => {
          const n = count(todo);
          return <NavLink key={to} to={to} end={to === "/staff"}><Icon name={icon} /><span>{label}</span>{n > 0 && <em aria-label={`${n} waiting`}>{n}</em>}</NavLink>;
        })}
        <Form method="post" action="/staff/sign-out" className="out"><small>{me.email}</small><button className="link">Sign out</button></Form>
      </nav>
      <div className="page"><Outlet /></div>
    </div>
  );
}
