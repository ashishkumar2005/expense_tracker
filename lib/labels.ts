import { diffDays } from "./finance/dates";
import { dueLabel } from "./finance/khata";
import type { Tone } from "@/components/ui/bits";

export const STATUS: Record<string, [string, Tone]> = {
  active: ["Active", "info"],
  partially_repaid: ["Partially repaid", "violet"],
  fully_repaid: ["Settled", "settled"],
  overdue: ["Overdue", "overdue"],
};

export const ROW_STATUS: Record<string, [string, Tone]> = {
  paid: ["Paid", "settled"],
  partial: ["Part paid", "violet"],
  overdue: ["Overdue", "overdue"],
  upcoming: ["Upcoming", "neutral"],
};

export const FREQ: Record<string, string> = {
  flexible: "Any time",
  one_time: "One payment",
  weekly: "Weekly",
  fortnightly: "Every two weeks",
  monthly: "Monthly",
  quarterly: "Quarterly",
  half_yearly: "Half-yearly",
  yearly: "Yearly",
  custom: "Custom schedule",
};

export const rateLabel = (l: {
  interest_type: string;
  interest_rate: number | null;
  rate_period: string;
  interest_method: string;
}) =>
  l.interest_type === "none"
    ? "No interest"
    : l.interest_rate == null
      ? "Rate not recorded"
      : `${l.interest_rate}% ${l.rate_period === "monthly" ? "a month" : "a year"}, ${l.interest_type === "compound" ? "compound" : l.interest_method === "flat" ? "flat" : "reducing balance"}`;

export function dueBadge(due: string, today: string): [string, Tone] {
  const d = diffDays(today, due);
  return [dueLabel(d), d < 0 ? "overdue" : d <= 7 ? "due" : "neutral"];
}
