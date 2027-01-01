export type Errors = Record<string, string>;

/** Trimmed text from a form, cut to a sensible length. Empty becomes "". */
export const text = (f: FormData, name: string, max = 120) => {
  const v = f.get(name);
  return typeof v === "string" ? v.trim().replace(/\r\n/g, "\n").slice(0, max) : "";
};

/** "1,200", "100" or "100.50" cedis as whole pesewas. Null if it isn't a price. */
export function pesewas(typed: string): number | null {
  const s = typed.replace(/^\s*(ghs|gh₵|₵)\s*/i, "").replace(/[,\s]/g, "");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return null;
  const [c, p = ""] = s.split(".");
  return Number(c) * 100 + Number(p.padEnd(2, "0"));
}
export const cedis = (minor: number) => (minor % 100 ? (minor / 100).toFixed(2) : String(minor / 100));
