/** Calendar dates are plain "YYYY-MM-DD" strings everywhere, so time zones can never shift a day. */
export type ISODate = string;

export const todayIST = (now = new Date()): ISODate =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);

const utc = (d: ISODate) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const iso = (ms: number): ISODate => new Date(ms).toISOString().slice(0, 10);

export const addDays = (d: ISODate, n: number) => iso(utc(d) + n * 86400000);
export const diffDays = (from: ISODate, to: ISODate) => Math.round((utc(to) - utc(from)) / 86400000);
export const daysInMonth = (d: ISODate) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).getUTCDate();

/** Adds months, clamping to month end. Pass the original day as `anchor` so 31 Jan > 28 Feb > 31 Mar. */
export function addMonths(d: ISODate, n: number, anchor = +d.slice(8, 10)): ISODate {
  const total = +d.slice(0, 4) * 12 + (+d.slice(5, 7) - 1) + n;
  const first = `${String(Math.floor(total / 12)).padStart(4, "0")}-${String((total % 12) + 1).padStart(2, "0")}-01`;
  return first.slice(0, 8) + String(Math.min(anchor, daysInMonth(first))).padStart(2, "0");
}

export const monthStart = (d: ISODate) => d.slice(0, 8) + "01";
export const monthEnd = (d: ISODate) => d.slice(0, 8) + String(daysInMonth(d)).padStart(2, "0");
/** Monday of the week containing d. */
export const weekStart = (d: ISODate) => addDays(d, -((new Date(utc(d)).getUTCDay() + 6) % 7));
export const weekday = (d: ISODate) => (new Date(utc(d)).getUTCDay() + 6) % 7;

/** First day of the financial year containing d, for years starting in month `startMonth`. */
export function fyStart(d: ISODate, startMonth = 4): ISODate {
  const y = +d.slice(0, 4) - (+d.slice(5, 7) < startMonth ? 1 : 0);
  return `${y}-${String(startMonth).padStart(2, "0")}-01`;
}

const fmt = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat("en-IN", { ...o, timeZone: "UTC" });
  return (d: ISODate) => f.format(utc(d));
};
export const formatDate = fmt({ day: "numeric", month: "short", year: "numeric" });
export const formatDay = fmt({ day: "numeric", month: "short" });
export const formatMonth = fmt({ month: "long", year: "numeric" });
export const formatMonthShort = fmt({ month: "short", year: "2-digit" });
export const isDate = (s: unknown): s is ISODate =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(utc(s)) && iso(utc(s)) === s;
