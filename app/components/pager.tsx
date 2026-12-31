import { Form, Link, useSearchParams } from "react-router";

export function Pager({ page, more }: { page: number; more: boolean }) {
  const [now] = useSearchParams();
  const at = (p: number) => { const q = new URLSearchParams(now); q.set("page", String(p)); return `?${q}`; };
  return more || page > 0 ? <div className="row sb">{page > 0 ? <Link className="link" to={at(page - 1)}>Previous</Link> : <span />}{more && <Link className="link" to={at(page + 1)}>Next</Link>}</div> : null;
}
export const Find = ({ value, label }: { value: string; label: string }) => <Form className="search" role="search"><label className="hidden-label" htmlFor="find">{label}</label><input id="find" name="find" type="search" defaultValue={value} placeholder={label} /><button className="btn pale">Find</button></Form>;
export const asked = (request: Request) => { const u = new URL(request.url).searchParams; return { find: (u.get("find") ?? "").trim().slice(0, 80), show: u.get("show") ?? "", page: Math.max(0, Math.min(500, Number(u.get("page")) || 0)) }; };
