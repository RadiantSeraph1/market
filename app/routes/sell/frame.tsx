import { NavLink, Outlet, redirect } from "react-router";
import { Icon, type IconName } from "~/components/icon";
import { waitingCount } from "../../../server/orders/manage.ts";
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

export const loader = async ({ context }: Route.LoaderArgs) => { const { shop } = context.get(seller); return { shop, waiting: await waitingCount(shop.id) }; };

const TABS: [string, string, IconName, IconName][] = [
  ["/sell", "Home", "house", "house-fill"],
  ["/sell/orders", "Orders", "package", "package-fill"],
  ["/sell/live", "Live", "broadcast", "broadcast-fill"],
  ["/sell/products", "Products", "coat-hanger", "coat-hanger-fill"],
  ["/sell/money", "Money", "wallet", "wallet-fill"],
];

export default function Frame({ loaderData: { shop, waiting } }: Route.ComponentProps) {
  return (
    <div className="sell">
      <nav className="nav" aria-label="Your shop">
        <b className="shopname">{shop.name}</b>
        {TABS.map(([to, label, icon, on]) => (
          <NavLink key={to} to={to} end={to === "/sell"}>
            {({ isActive }) => <><Icon name={isActive ? on : icon} /><span>{label}</span>{to === "/sell/orders" && waiting > 0 && <em aria-label={`${waiting} waiting`}>{waiting}</em>}</>}
          </NavLink>
        ))}
      </nav>
      <div className="page"><Outlet /></div>
    </div>
  );
}
