import { NavLink, Outlet, redirect } from "react-router";
import { Icon, type IconName } from "~/components/icon";
import { requireSeller, seller } from "~/lib/seller.server";
import type { Route } from "./+types/frame";

/** Every page inside runs after this check, for viewing and for changes. */
export const middleware: Route.MiddlewareFunction[] = [
  async ({ request, context }, next) => {
    const me = await requireSeller(request);
    if (me.shop.status === "closed" && request.method !== "GET") throw redirect("/sell");
    context.set(seller, me);
    return next();
  },
];

export const loader = ({ context }: Route.LoaderArgs) => ({ shop: context.get(seller).shop });

const TABS: [string, string, IconName, IconName][] = [
  ["/sell", "Home", "house", "house-fill"],
  ["/sell/live", "Live", "broadcast", "broadcast-fill"],
  ["/sell/products", "Products", "coat-hanger", "coat-hanger-fill"],
];

export default function Frame({ loaderData: { shop } }: Route.ComponentProps) {
  return (
    <div className="sell">
      <nav className="nav" aria-label="Your shop">
        <b className="shopname">{shop.name}</b>
        {TABS.map(([to, label, icon, on]) => (
          <NavLink key={to} to={to} end={to === "/sell"}>
            {({ isActive }) => <><Icon name={isActive ? on : icon} /><span>{label}</span></>}
          </NavLink>
        ))}
      </nav>
      <div className="page"><Outlet /></div>
    </div>
  );
}
