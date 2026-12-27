// The score is a weighted average of six areas, each marked from 0 to 100.
// Areas without enough data are left out and their weight is shared among the rest.
import { addDays, addMonths, monthEnd, monthStart, type ISODate } from "./dates";
import { loanState, isPeriodic } from "./loan";
import { inr, pct, round2, sum } from "./money";
import { budgetsFor, goalPlan, monthTotals, positionAt, type MonthTotals } from "./position";
import type { Finance } from "./types";

export type AreaKey = "savings" | "debt" | "emi" | "expenses" | "payments" | "emergency";

export const AREAS: Record<AreaKey, { label: string; weight: number; method: string }> = {
  savings: {
    label: "Savings",
    weight: 25,
    method:
      "70% savings rate (0% of income scores 0, 30% or more scores 100), 15% share of months with money left over, 15% savings goals on track.",
  },
  debt: {
    label: "Debt management",
    weight: 20,
    method:
      "Total debt divided by yearly income. No debt scores 100, half a year of income 70, one year 50, two years 25, four years 0.",
  },
  emi: {
    label: "EMI management",
    weight: 15,
    method:
      "Monthly EMIs divided by monthly income. None scores 100, 20% scores 85, 30% scores 70, 40% scores 50, 50% scores 25, 60% scores 0.",
  },
  expenses: {
    label: "Expense control",
    weight: 15,
    method:
      "Average of: staying inside budgets, share of spending that is non-essential (20% or less scores 100, 60% scores 0), and how much spending rose against earlier months (50% rise scores 0).",
  },
  payments: {
    label: "Payment history",
    weight: 15,
    method:
      "Loan instalments due in the last 12 months. On time (up to 3 days late) counts 1, late counts half, unpaid counts 0.",
  },
  emergency: {
    label: "Emergency fund",
    weight: 10,
    method: "Months of essential spending covered by emergency savings. Six months scores 100.",
  },
};

export interface Area {
  key: AreaKey;
  label: string;
  weight: number;
  score: number | null;
  detail: string;
  action: string;
}

export interface Health {
  score: number | null;
  band: string;
  areas: Area[];
  basis: Basis;
  missing: string[];
}

export interface Basis {
  months: ISODate[];
  partial: boolean;
  income: number;
  expense: number;
  essential: number;
  discretionary: number;
  loanCost: number;
  net: number;
  totals: MonthTotals[];
}

const scale = (x: number, pts: [number, number][]) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++)
    if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }

  return pts.at(-1)![1];
};

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export const bandOf = (s: number | null) =>
  s == null
    ? "Not enough data"
    : s >= 85
      ? "Excellent"
      : s >= 70
        ? "Good"
        : s >= 50
          ? "Needs improvement"
          : s >= 30
            ? "Financial risk"
            : "Critical attention required";

export function basisAt(f: Finance, at: ISODate): Basis {
  const cur = monthStart(at);
  const closed = at === monthEnd(at) && at < f.today;
  const months: ISODate[] = [];
  for (let i = closed ? 0 : 1; i <= 6 && months.length < 3; i++) {
    const m = addMonths(cur, -i);
    const t = monthTotals(f, m);
    if (t.income || t.expense) months.push(m);
  }

  const now = monthTotals(f, cur);
  const partial = !months.length && !!(now.income || now.expense);
  if (partial) months.push(cur);
  const totals = months.map((m) => monthTotals(f, m));
  const a = (k: "income" | "expense" | "essential" | "loanCost") =>
    Math.round(avg(totals.map((t) => t[k])));
  const income = a("income");
  const expense = a("expense");
  const essential = Math.min(expense, a("essential"));

  return {
    months,
    partial,
    income,
    expense,
    essential,
    discretionary: expense - essential,
    loanCost: a("loanCost"),
    net: income - expense,
    totals,
  };
}

export const emergencySavings = (f: Finance) => {
  const g = f.goals.filter((x) => !x.is_archived && x.kind === "emergency_fund");
  return { amount: sum(g.map((x) => x.saved)), dedicated: g.length > 0 };
};

export function monthlyEmi(f: Finance, at: ISODate = f.today) {
  return sum(
    f.loans
      .filter((l) => l.direction === "taken" && l.start_date <= at)
      .map(
        (l) =>
          loanState(
            l,
            f.repayments.filter((r) => r.loan_id === l.id && r.paid_on <= at),
            at,
          ).monthlyObligation,
      ),
  );
}

export function healthAt(f: Finance, at: ISODate = f.today): Health {
  const b = basisAt(f, at);
  const pos = positionAt(f, at);
  const hasIncome = b.income > 0;
  const out: Area[] = [];
  const add = (key: AreaKey, score: number | null, detail: string, action: string) =>
    out.push({
      key,
      label: AREAS[key].label,
      weight: AREAS[key].weight,
      score: score == null ? null : Math.round(Math.min(100, Math.max(0, score))),
      detail,
      action,
    });
  const period = b.partial
    ? "this month so far"
    : `the last ${b.months.length} full month${b.months.length > 1 ? "s" : ""}`;

  if (!hasIncome)
    add("savings", null, "No income recorded yet.", "Record your income to measure savings.");
  else {
    const rate = b.net / b.income;
    const parts: [number, number][] = [
      [
        scale(rate, [
          [0, 0],
          [0.3, 100],
        ]),
        70,
      ],
    ];
    if (b.totals.length > 1) parts.push([avg(b.totals.map((t) => (t.net > 0 ? 100 : 0))), 15]);
    const goals = at === f.today ? f.goals.filter((g) => !g.is_archived && g.target_date) : [];
    if (goals.length)
      parts.push([
        avg(
          goals.map((g) => {
            const p = goalPlan(g, at);

            return p.done || p.onTrack
              ? 100
              : p.late
                ? 0
                : Math.min(100, (g.monthly_contribution / (p.needed || 1)) * 100);
          }),
        ),
        15,
      ]);

    const w = parts.reduce((s, p) => s + p[1], 0);
    const gap = round2(b.income * 0.2 - b.net);
    add(
      "savings",
      parts.reduce((s, p) => s + p[0] * p[1], 0) / w,
      `You kept ${inr(b.net)} of ${inr(b.income)} a month, or ${pct(rate)}, over ${period}.`,
      gap > 0
        ? `Freeing up ${inr(gap)} more a month would bring you to a 20% savings rate.`
        : "Keep this rate going and point the surplus at your goals.",
    );
  }

  const debt = pos.liabilities;
  if (!debt)
    add(
      "debt",
      b.months.length ? 100 : null,
      b.months.length ? "You have no recorded debt." : "Nothing recorded yet.",
      "No action needed.",
    );
  else if (!hasIncome)
    add(
      "debt",
      null,
      `You owe ${inr(debt)}, but no income is recorded to compare it with.`,
      "Record your income to measure debt.",
    );
  else {
    const ratio = debt / (b.income * 12);
    add(
      "debt",
      scale(ratio, [
        [0, 100],
        [0.5, 70],
        [1, 50],
        [2, 25],
        [4, 0],
      ]),
      `You owe ${inr(debt)}, which is ${pct(ratio)} of a year's income (${inr(b.income * 12)}).`,
      ratio > 0.5
        ? "Avoid new borrowing and put spare money on the costliest loan."
        : "Your debt is modest for your income. Keep paying on schedule.",
    );
  }

  const emi = monthlyEmi(f, at);
  if (!emi)
    add(
      "emi",
      b.months.length ? 100 : null,
      b.months.length ? "You have no monthly instalments." : "Nothing recorded yet.",
      "No action needed.",
    );
  else if (!hasIncome)
    add(
      "emi",
      null,
      `EMIs come to ${inr(emi)} a month, but no income is recorded.`,
      "Record your income to measure EMIs.",
    );
  else {
    const r = emi / b.income;
    add(
      "emi",
      scale(r, [
        [0, 100],
        [0.2, 85],
        [0.3, 70],
        [0.4, 50],
        [0.5, 25],
        [0.6, 0],
      ]),
      `EMIs take ${inr(emi)} of ${inr(b.income)} a month, or ${pct(r)}.`,
      r > 0.4
        ? "Above 40% leaves little room for surprises. Avoid new EMIs until this falls."
        : "EMIs are within a commonly used 40% limit.",
    );
  }

  if (!b.expense)
    add("expenses", null, "No spending recorded yet.", "Record your expenses to measure this.");
  else {
    const parts: number[] = [];
    const notes: string[] = [];
    const m = b.months[0];
    const buds = budgetsFor(f, m);
    if (buds.length) {
      parts.push(
        avg(
          buds.map((x) =>
            scale(x.used, [
              [1, 100],
              [1.5, 0],
            ]),
          ),
        ),
      );

      const over = buds.filter((x) => x.used > 1).length;
      notes.push(
        over
          ? `${over} of ${buds.length} budgets went over`
          : `all ${buds.length} budgets were kept`,
      );
    }

    const share = b.discretionary / b.expense;
    parts.push(
      scale(share, [
        [0.2, 100],
        [0.6, 0],
      ]),
    );

    notes.push(`${pct(share)} of spending was non-essential`);
    if (b.totals.length > 1) {
      const prev = avg(b.totals.slice(1).map((t) => t.expense));
      const rise = prev ? b.totals[0].expense / prev - 1 : 0;
      parts.push(
        scale(rise, [
          [0.05, 100],
          [0.5, 0],
        ]),
      );

      if (rise > 0.05) notes.push(`spending rose ${pct(rise)}`);
    }

    const s = notes.join(", ");
    add(
      "expenses",
      avg(parts),
      s[0].toUpperCase() + s.slice(1) + ".",
      share > 0.35
        ? `Trim non-essential spending, now ${inr(b.discretionary)} a month.`
        : buds.length
          ? "Keep checking budgets through the month."
          : "Set budgets for your largest categories.",
    );
  }

  let good = 0;
  let due = 0;
  let missed = 0;
  let late = 0;
  for (const l of f.loans.filter((x) => x.direction === "taken" && x.start_date <= at)) {
    const reps = f.repayments.filter((r) => r.loan_id === l.id && r.paid_on <= at);
    const st = loanState(l, reps, at);
    const settle =
      isPeriodic(l.repayment_frequency) || l.repayment_frequency === "custom"
        ? reps.filter((r) => r.kind === "regular")
        : reps;
    let cum = 0;
    for (const row of st.rows) {
      cum = round2(cum + row.amount);
      if (
        row.date >= at ||
        row.date < addMonths(at, -12) ||
        (l.prior_principal_paid === 0 &&
          l.created_at.slice(0, 10) > addDays(row.date, 31) &&
          row.status !== "paid" &&
          !reps.length)
      )
        continue;

      due++;
      const inTime = sum(
        settle
          .filter((r) => r.paid_on <= addDays(row.date, 3))
          .map((r) => r.principal_component + r.interest_component),
      );
      if (inTime >= cum - 0.01) good++;
      else if (row.status === "paid") {
        good += 0.5;
        late++;
      } else missed++;
    }

    if (!st.rows.length && l.end_date && l.end_date < at && st.outstanding > 0) {
      due++;
      missed++;
    }
  }

  if (!due)
    add(
      "payments",
      null,
      "No instalments have fallen due yet.",
      "This fills in once a repayment is due.",
    );
  else
    add(
      "payments",
      (good / due) * 100,
      missed
        ? `${missed} of ${due} instalments are unpaid${late ? ` and ${late} were late` : ""}.`
        : late
          ? `${late} of ${due} instalments were paid late.`
          : `All ${due} instalments were paid on time.`,
      missed
        ? "Clear overdue instalments before any other extra payment."
        : late
          ? "Turn on EMI reminders to pay before the due date."
          : "Keep paying on time.",
    );

  const em = emergencySavings(f);
  const fund = em.dedicated ? em.amount : pos.savings;
  if (!b.essential)
    add(
      "emergency",
      null,
      "No essential spending recorded yet.",
      "Record essential expenses to size your emergency fund.",
    );
  else if (!f.goals.some((g) => !g.is_archived))
    add(
      "emergency",
      null,
      "No savings goal has been set up yet.",
      `Create an emergency fund goal. Three months of essentials is ${inr(b.essential * 3)}.`,
    );
  else {
    const mths = fund / b.essential;
    add(
      "emergency",
      scale(mths, [
        [0, 0],
        [6, 100],
      ]),
      `${em.dedicated ? "Your emergency fund" : "Your total savings"} of ${inr(fund)} cover${em.dedicated ? "s" : ""} ${mths.toFixed(1)} months of essentials (${inr(b.essential)} a month).`,
      mths < 3
        ? `Add ${inr(b.essential * 3 - fund)} to reach three months of cover.`
        : mths < 6
          ? `Add ${inr(b.essential * 6 - fund)} to reach six months.`
          : "You have a strong cushion.",
    );
  }

  const known = out.filter((a) => a.score != null);
  const enough = known.length >= 3 && hasIncome;
  const score = enough
    ? Math.round(
        known.reduce((s, a) => s + a.score! * a.weight, 0) /
          known.reduce((s, a) => s + a.weight, 0),
      )
    : null;

  return {
    score,
    band: bandOf(score),
    areas: out,
    basis: b,
    missing: out.filter((a) => a.score == null).map((a) => a.label),
  };
}

export function healthSeries(f: Finance, n: number) {
  const cur = monthStart(f.today);

  return Array.from({ length: n }, (_, i) => addMonths(cur, i - n + 1)).map((m) => ({
    month: m,
    score: healthAt(f, m === cur ? f.today : monthEnd(m)).score,
  }));
}
