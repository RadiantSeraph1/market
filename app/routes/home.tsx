import { Link } from "react-router";
import small from "~/images/front-small.webp";
import front from "~/images/front.webp";
import type { Route } from "./+types/home";

const WIDE = "(min-width: 900px)"; // phones get the small photo, however sharp their screen is
export const meta: Route.MetaFunction = () => [{ title: "DwaLive, sell on your live" }, { name: "description", content: "Hold it up, say the code, get paid. A shop for people in Ghana who sell on TikTok LIVE, Instagram and WhatsApp." }];
export const links: Route.LinksFunction = () => [{ rel: "preload", as: "image", href: front, media: WIDE, fetchPriority: "high" }, { rel: "preload", as: "image", href: small, media: `not all and ${WIDE}`, fetchPriority: "high" }];

export default function Home() {
  return (
    <div className="front">
      <header><b>DwaLive</b><Link className="link" to="/account">Your orders</Link></header>
      <main>
        <div className="hero"><span className="photo shade"><picture><source media={WIDE} srcSet={front} /><img src={small} alt="" fetchPriority="high" /></picture></span><div className="cap"><span className="sign">D07</span><h1>Hold it up. Say the code. Get paid.</h1></div></div>
        <div className="words">
          <p className="lead">Go live on TikTok the way you do now. Buyers type the code you call out, choose a size and pay with MoMo or card. You see who paid.</p>
          <Link className="btn" to="/sell">Open your shop</Link>
          <dl>
            <div><dt>Before the live</dt><dd>Add photos, prices and how many you have. We give each item a code.</dd></div>
            <div><dt>While you’re live</dt><dd>Say “type D07”. When the last one is taken, it shows as sold out. You never leave TikTok.</dd></div>
            <div><dt>After the live</dt><dd>Pack from one list of paid orders. No screenshots to check. Anything left stays on sale at your link.</dd></div>
          </dl>
          <h2>Here to buy?</h2>
          <p>Open the link in your seller’s bio. You don’t need an account. <Link className="inline" to="/o">Lost an order link?</Link></p>
        </div>
      </main>
    </div>
  );
}
