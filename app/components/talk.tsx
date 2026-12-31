import { when } from "~/lib/when";

type M = { who: "buyer" | "seller" | "staff"; body: string; at: string; internal?: boolean };
export const Talk = ({ messages, me, names }: { messages: M[]; me: M["who"]; names: Record<M["who"], string> }) => (
  <ul className="talk">{messages.map((m, i) => <li key={i} className={m.internal ? "private" : m.who === me ? "mine" : undefined}><b>{m.internal ? "Private note" : m.who === me ? "You" : names[m.who]}</b><p>{m.body}</p><time>{when(m.at)}</time></li>)}</ul>
);
