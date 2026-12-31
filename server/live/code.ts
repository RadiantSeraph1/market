/** Turns what a buyer typed ("d7", "D 07", "d-07") into the stored form ("D07"), or null if it can't be a code. */
export function normalizeCode(typed: string): string | null {
  const m = typed.toUpperCase().replace(/[\s._-]/g, "").match(/^([A-Z]{1,2})(\d{1,3})$/);
  return m ? m[1]! + m[2]!.replace(/^0+(?=\d{2})/, "").padStart(2, "0") : null;
}
