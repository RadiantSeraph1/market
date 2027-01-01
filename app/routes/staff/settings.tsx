import { sql } from "drizzle-orm";
import { switches } from "../../../server/staff/desk.ts";
import { Act } from "~/components/act";
import { Bar, Status } from "~/components/parts";
import { text } from "~/lib/form";
import { only, perform, staff } from "~/lib/staff.server";
import type { Route } from "./+types/settings";

export const loader = async ({ context }: Route.LoaderArgs) => switches(only(context.get(staff), "owner").token);
export async function action({ request, context }: Route.ActionArgs) {
  const f = await request.formData();
  return perform(only(context.get(staff), "owner"), f, (why) => sql`select staff_switch(${text(f, "key", 30)}, ${f.get("on") === "yes"}, ${why})`);
}
const ALL = [["checkout", "Buying", "Buyers can place new orders in every shop.", "Nobody can place a new order in any shop. Orders already placed can still be paid, packed and refunded."], ["new_shops", "New shops", "Anyone can start setting up a shop.", "Nobody new can set up a shop. Shops already here carry on."]] as const;
export default function Settings({ loaderData: on }: Route.ComponentProps) {
  return (
    <>
      <Bar title="Settings" />
      <main className="main">
        <h1>Switches for the whole platform</h1>
        <div className="list">{ALL.map(([key, name, yes, no]) => <div className="row top" key={key}><div className="g"><b>{name}</b> <Status kind={on[key] ? "ok" : "bad"} icon={on[key] ? "check-circle" : "warning"}>{on[key] ? "On" : "Off"}</Status><p className="soft">{on[key] ? yes : no}</p></div><Act link label={on[key] ? "Turn off" : "Turn on"} title={`Turn ${name.toLowerCase()} ${on[key] ? "off" : "on"}?`} what={on[key] ? no : yes} values={{ key, on: on[key] ? "no" : "yes" }} /></div>)}</div>
      </main>
    </>
  );
}
