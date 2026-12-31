import { useEffect, useRef, type ReactNode } from "react";
import { useFetcher, useRouteLoaderData } from "react-router";
import type { Done } from "~/lib/staff.server";
import { Field } from "./parts";

/** A sensitive action: says what will happen, asks why, and asks for a fresh code if the last one was over 5 minutes ago. */
export function Act({ label, title, what, go, values, why = "Why?", link, children }: { label: ReactNode; title: string; what?: ReactNode; go?: string; values: Record<string, string>; why?: string | false; link?: boolean; children?: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null), f = useFetcher<Done>(), form = useRef<HTMLFormElement>(null);
  const fresh = (useRouteLoaderData("routes/staff/frame") as { me: { fresh: boolean } } | undefined)?.me.fresh;
  const done = f.state === "idle" && f.data?.ok;
  useEffect(() => { if (done) { box.current?.close(); box.current?.parentElement?.closest("dialog")?.close(); form.current?.reset(); } }, [done, f.data]);
  return (
    <>
      <button type="button" className={link ? "link" : "btn pale small"} onClick={() => box.current!.showModal()}>{label}</button>
      <dialog ref={box} className="up" onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
        <f.Form method="post" ref={form} className="stack">
          <div><h2>{title}</h2>{what && <p>{what}</p>}</div>
          {Object.entries(values).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          {children}
          {why && <Field label={why} name="why" maxLength={400} />}
          {(!fresh || f.data?.needCode) && <Field label="Code from your authenticator app" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={20} />}
          {f.data?.problem && <p className="e" role="alert">{f.data.problem}</p>}
          <div className="two"><button type="button" className="btn pale" onClick={() => box.current!.close()}>Not now</button><button className="btn" aria-busy={f.state !== "idle" || undefined}>{go ?? label}</button></div>
        </f.Form>
      </dialog>
    </>
  );
}
