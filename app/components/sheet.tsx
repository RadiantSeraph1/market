import { useRef, type ReactNode } from "react";
import { Form, Link } from "react-router";
import { Icon, type IconName } from "./icon";

/** One quiet icon that opens a sheet. Used where a row or a page would otherwise carry several buttons. */
export function Sheet({ icon, label, title, dot, children }: { icon: IconName; label: string; title: string; dot?: boolean; children: (close: () => void) => ReactNode }) {
  const box = useRef<HTMLDialogElement>(null), close = () => box.current?.close();
  return (
    <>
      <button type="button" className={dot ? "ib dot" : "ib"} aria-label={label} onClick={() => { box.current!.showModal(); box.current!.querySelector("h2")!.focus(); /* not the search box: that would raise the keyboard over the choices */ }}><Icon name={icon} /></button>
      <dialog ref={box} className="up" onClick={(e) => { if (e.target === box.current) close(); }}>
        <h2 tabIndex={-1}>{title}</h2>
        {children(close)}
        <button type="button" className="btn pale shut" onClick={close}>Close</button>
      </dialog>
    </>
  );
}

/** Search and every "show me" choice, behind one button. */
export function Filter({ title, options, find, findLabel }: { title: string; options: { to: string; label: string; on: boolean }[]; find: string; findLabel: string }) {
  return (
    <Sheet icon="funnel-simple" label="Search and filter" title={title} dot={!!find || !options[0]!.on}>
      {(close) => (
        <>
          <Form className="search" role="search" onSubmit={close}><label className="hidden-label" htmlFor="find">{findLabel}</label><input id="find" name="find" type="search" defaultValue={find} key={find} placeholder={findLabel} /><button className="btn pale">Find</button></Form>
          <div className="choices">{options.map((o) => <Link key={o.to} to={o.to} onClick={close} aria-current={o.on && !find ? "page" : undefined}><span className="g">{o.label}</span>{o.on && !find && <Icon name="check" />}</Link>)}</div>
        </>
      )}
    </Sheet>
  );
}
