import { getLive } from "../../../server/live/manage.ts";
import { Bar } from "~/components/parts";
import { seller } from "~/lib/seller.server";
import { notFound } from "~/lib/shop.server";
import { ghs } from "~/money";
import type { Route } from "./+types/live-sheet";

export async function loader({ params, context }: Route.LoaderArgs) {
  const live = await getLive(context.get(seller).shop.id, params.id);
  if (!live) throw notFound("page");
  return { live };
}
export const meta = () => [{ title: "Code sheet, DwaLive" }];

type I = Route.ComponentProps["loaderData"]["live"]["items"][number];
const sizes = (i: I) => (i.left <= 0 ? "Sold out" : i.options.filter((o) => o.left > 0).map((o) => o.name).join(", "));

/** Draws the sheet as a picture, because a phone's photo gallery is easier to find mid-stream than a web page. */
async function save(title: string, items: I[]) {
  await document.fonts.load("60px Sign", "D0");
  const row = 150, c = document.createElement("canvas"), g = c.getContext("2d")!;
  c.width = 1080;
  c.height = 130 + items.length * row;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#000"; g.font = "700 44px Hanken"; g.fillText(title, 50, 80, 980);
  items.forEach((i, n) => {
    const y = 130 + n * row;
    g.fillStyle = "#e3dadd"; g.fillRect(50, y, 980, 2);
    g.fillStyle = "#000"; g.font = "92px Sign"; g.fillText(i.code, 50, y + 110);
    g.font = "700 38px Hanken"; g.fillText(i.title, 380, y + 52, 650);
    g.font = "700 34px Hanken"; g.fillText(ghs(i.priceMinor), 380, y + 94);
    g.fillStyle = "#5e5257"; g.font = "400 30px Hanken"; g.fillText(sizes(i), 380, y + 133, 650);
  });
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
  if (!blob) return;
  const file = new File([blob], "codes.png", { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "codes.png"; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export default function Sheet({ loaderData: { live } }: Route.ComponentProps) {
  return (
    <>
      <Bar title="Code sheet" back={`/sell/live/${live.id}`}><button type="button" className="link" onClick={() => save(live.title, live.items)}>Save picture</button></Bar>
      <main className="main">
        <p className="no-print">Keep it on another phone, or print it, so you can read the codes while you stream.</p>
        <div className="list sheet">
          {live.items.map((i) => <div className="row" key={i.id}><span className="sign">{i.code}</span><div className="g"><b>{i.title}</b><div className="price">{ghs(i.priceMinor)}</div><div className="sm soft">{sizes(i)}</div></div></div>)}
        </div>
        <button type="button" className="link no-print" onClick={() => print()}>Print</button>
      </main>
    </>
  );
}
