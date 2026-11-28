// Local-time helpers. Engine timestamps are local "YYYY-MM-DDTHH:mm" strings (sortable, timezone-free).
const p = (n: number) => String(n).padStart(2, "0");

export function toLocalIso(d: Date) {
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function addMinutes(iso: string, mins: number) {
  return toLocalIso(new Date(new Date(iso).getTime() + mins * 60000));
}

export function addDays(iso: string, days: number) {
  const d = new Date(iso.length === 10 ? `${iso}T12:00` : iso);
  d.setDate(d.getDate() + days);
  return toLocalIso(d);
}

export const dateOf = (iso: string) => iso.slice(0, 10);
export const tomorrowOf = (nowIso: string) => dateOf(addDays(nowIso, 1));
export const fmtTime = (iso: string) => iso.slice(11, 16);
