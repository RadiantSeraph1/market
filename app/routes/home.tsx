import { Link } from "react-router";

export const meta = () => [{ title: "DwaLive" }, { name: "description", content: "Sell from your live. Buyers type the code you call out." }];

export default function Home() {
  return (
    <main className="plain" style={{ paddingTop: 60 }}>
      <span className="sign">DwaLive</span>
      <div>
        <h1>Say the code. They buy it.</h1>
        <p>A shop for people who sell on live video. Open the link your seller gave you to start shopping.</p>
      </div>
      <Link className="btn" to="/sell">Open your shop, or sign in</Link>
    </main>
  );
}
