import {
  formatDate,
  isDate,
  monthEnd,
  monthStart,
  weekStart,
  addDays,
  type ISODate,
} from "./finance/dates";

export type RangeKey = "today" | "week" | "month" | "year" | "custom";

export const RANGES: [RangeKey, string][] = [
  ["today", "Today"],
  ["week", "This week"],
  ["month", "This month"],
  ["year", "This year"],
  ["custom", "Custom"],
];

export type KhataRange = "all" | RangeKey;

export const KHATA_RANGES: [KhataRange, string][] = [
  ["all", "All"],
  ["today", "Daily"],
  ["week", "Weekly"],
  ["month", "Monthly"],
  ["year", "Yearly"],
  ["custom", "Custom"],
];

export function readRange(sp: Record<string, string | string[] | undefined>, today: ISODate) {
  const k = (RANGES.some(([r]) => r === sp.range) ? sp.range : "month") as RangeKey;
  let from = monthStart(today);
  let to = monthEnd(today);
  if (k === "today") from = to = today;
  else if (k === "week") {
    from = weekStart(today);
    to = addDays(from, 6);
  } else if (k === "year") {
    from = today.slice(0, 4) + "-01-01";
    to = today.slice(0, 4) + "-12-31";
  } else if (k === "custom") {
    from = isDate(sp.from) ? sp.from : from;
    to = isDate(sp.to) ? sp.to : today;
    if (from > to) [from, to] = [to, from];
  }

  return {
    key: k,
    from,
    to,
    label:
      k === "custom"
        ? `${formatDate(from)} to ${formatDate(to)}`
        : RANGES.find(([r]) => r === k)![1],
  };
}
