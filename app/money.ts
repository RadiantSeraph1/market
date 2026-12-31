/** Money is whole pesewas everywhere; this is the only place it becomes text. */
export const ghs = (minor: number) => `GHS ${Math.trunc(minor / 100).toLocaleString("en-GH")}.${String(minor % 100).padStart(2, "0")}`;
