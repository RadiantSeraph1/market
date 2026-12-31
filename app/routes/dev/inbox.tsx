import { data } from "react-router";
import { localInbox } from "../../../server/messages/send.ts";
import { practice } from "../../../server/practice.ts";
import { Icon } from "~/components/icon";
import type { Route } from "./+types/inbox";

/** Texts and emails this machine would have sent. Does not exist on a real site. */
export async function loader() {
  if (!practice()) throw data("page", { status: 404 });
  return { messages: await localInbox() };
}
const Linked = ({ text }: { text: string }) => text.split(/(https?:\/\/\S+)/).map((t, i) => (i % 2 ? <a key={i} className="inline" href={t}>{t}</a> : t));
export default function Inbox({ loaderData: { messages } }: Route.ComponentProps) {
  return (
    <>
    <header className="bar inner"><button type="button" className="ib" aria-label="Back" onClick={() => history.back()}><Icon name="arrow-left" /></button><div className="t">Test messages</div></header>
    <main className="main">
      <div><h1>Codes and texts</h1><p className="lead">Nothing was really sent. These are what people would have received, newest first.</p></div>
      <div className="list">{messages.map((m, i) => <div key={i} data-to={m.to}><b>{m.channel === "sms" ? "Text" : "Email"} to {m.to}</b><br /><Linked text={m.text} /></div>)}</div>
    </main>
    </>
  );
}
