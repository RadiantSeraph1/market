/** Ghana numbers as people type them: 024 123 4567, 24 123 4567, +233 24 123 4567. Null if it isn't one. */
export function ghanaPhone(typed: string): string | null {
  const d = typed.replace(/[\s().-]/g, "").replace(/^(\+|00)?233/, "").replace(/^0/, "");
  return /^[235]\d{8}$/.test(d) ? `+233${d}` : null;
}
export const showPhone = (e164: string) => e164.replace(/^\+233(\d{2})(\d{3})(\d{4})$/, "0$1 $2 $3");
/** As Ghanaian text companies want it: 0241234567. */
export const ghanaLocal = (e164: string) => e164.replace(/^\+233/, "0");
