export { cn } from "cn";

export const gbp = (n: number) => `£${n.toLocaleString("en-GB", { maximumFractionDigits: 0 })}`;
export const hhmm = (iso: string) => iso.slice(11, 16);
export function dayLabel(iso: string, opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "short" }) {
  return new Date(iso).toLocaleDateString("en-GB", opts);
}
