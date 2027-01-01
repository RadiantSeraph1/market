import { useId, type ComponentProps, type ReactNode } from "react";
import { Link, useNavigation } from "react-router";
import { Icon, type IconName } from "./icon";

export function Bar({ title, back, children }: { title: ReactNode; back?: string; children?: ReactNode }) {
  return (
    <header className={back ? "bar inner" : "bar"}>
      {back && <Link className="ib" to={back} aria-label="Back"><Icon name="arrow-left" /></Link>}
      <div className="t">{title}</div>
      {children}
    </header>
  );
}

type FieldProps = { label: string; name: string; error?: string; hint?: ReactNode } & (
  | ({ as?: "input" } & ComponentProps<"input">)
  | ({ as: "textarea" } & ComponentProps<"textarea">)
  | ({ as: "select" } & ComponentProps<"select">)
);
export function Field({ label, error, hint, as = "input", ...rest }: FieldProps) {
  const id = useId();
  const Tag = as as "input";
  return (
    <div className="f">
      <label htmlFor={id}>{label}</label>
      <Tag id={id} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${id}-x` : undefined} {...(rest as ComponentProps<"input">)} />
      {error ? <p className="e" id={`${id}-x`}>{error}</p> : hint ? <p className="hint" id={`${id}-x`}>{hint}</p> : null}
    </div>
  );
}

/** A button that shows it is working, so nobody taps twice. */
export function Send({ children, className = "btn", ...rest }: ComponentProps<"button">) {
  const nav = useNavigation();
  const mine = nav.state !== "idle" && nav.formData && (!rest.name || nav.formData.get(rest.name) === rest.value);
  return <button className={className} aria-busy={mine || undefined} {...rest}>{children}</button>;
}

export const Status = ({ kind, icon, children }: { kind?: "ok" | "warn" | "bad" | "live"; icon: IconName; children: ReactNode }) => (
  <span className={`st ${kind ?? ""}`}><Icon name={icon} />{children}</span>
);

export const Thumb = ({ photo, small }: { photo: string | null | undefined; small?: boolean }) => (
  <span className={small ? "th s" : "th"}>{photo && <img src={`/media/small/${photo}`} alt="" loading="lazy" decoding="async" />}</span>
);
