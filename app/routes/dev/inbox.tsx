import { data } from "react-router";
import { localInbox } from "../../../server/messages/send.ts";
import { isLocal } from "../../../server/config.ts";
import type { Route } from "./+types/inbox";

/** Texts and emails this machine would have sent. Does not exist on a hosted site. */
export async function loader() {
  if (!isLocal()) throw data("page", { status: 404 });
  return { messages: await localInbox() };
}
export default function Inbox({ loaderData: { messages } }: Route.ComponentProps) {
  return (
    <main className="main">
      <h1>Messages not sent</h1>
      <p>No SMS or email company is connected. These are what people would have received.</p>
      <div className="list">{messages.map((m, i) => <div key={i} data-to={m.to}><b>{m.channel === "sms" ? "Text" : "Email"} to {m.to}</b><br />{m.text}</div>)}</div>
    </main>
  );
}
