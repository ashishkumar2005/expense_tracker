import { addMonths, formatMonth, monthStart, type ISODate } from "./dates";
import { annualRate, isPeriodic, rateUnknown } from "./loan";
import { inr, pct, round2, sum } from "./money";
import { basisAt, emergencySavings, healthAt, monthlyEmi, type Basis, type Health } from "./health";
import {
  budgetsFor,
  goalPlan,
  monthTotals,
  positionAt,
  withStates,
  type LoanWithState,
} from "./position";
import { effectiveRate, simulate, simulatePayoff, type PayoffLoan } from "./simulate";
import type { Finance } from "./types";

export type Priority = "High" | "Medium" | "Low";

export interface ExpenseTip {
  category_id: string;
  category: string;
  current: number;
  previous: number;
  average: number;
  suggested: number;
  saving: number;
  reason: string;
  action: string;
  priority: Priority;
}

export interface LoanTip {
  id: string;
  title: string;
  counterparty: string;
  rank: number;
  outstanding: number;
  ratePct: number | null;
  statedRate: string;
  emi: number;
  overdue: number;
  nextDue: ISODate | null;
  prepayPct: number | null;
  extra: number;
  interestSaved: number | null;
  monthsSaved: number | null;
  why: string;
  caution: string | null;
}

export interface BudgetTip {
  key: string;
  category_id: string;
  category: string;
  average: number;
  current: number | null;
  suggested: number;
  reason: string;
}

export interface Plan {
  income: number;
  spending: number;
  emi: number;
  surplus: number;
  emergency: number;
  debt: number;
  goals: number;
  buffer: number;
  emergencyTarget: number;
  emergencyHave: number;
  essentials: number;
  notes: string[];
}

export interface Strategy {
  baseline: { months: number; interest: number } | null;
  avalanche: { months: number; interest: number; first: string } | null;
  snowball: { months: number; interest: number; first: string } | null;
}

export interface Advice {
  basis: Basis;
  health: Health;
  periodLabel: string;
  compare: { current: ISODate; previous: ISODate };
  expenses: ExpenseTip[];
  loans: { avalanche: LoanTip[]; snowball: LoanTip[]; strategy: Strategy };
  budgets: BudgetTip[];
  plan: Plan;
  netWorthTips: string[];
  ready: boolean;
}

const up = (n: number, step = 100) => Math.ceil(n / step) * step;
const down = (n: number, step = 100) => Math.floor(n / step) * step;

export function monthlyPlan(f: Finance, b = basisAt(f, f.today)): Plan {
  const spending = round2(b.expense - b.loanCost);
  const emi = Math.ceil(monthlyEmi(f));
  const surplus = round2(b.income - spending - emi);
  const notes: string[] = [];
  const em = emergencySavings(f);
  const have = em.dedicated ? em.amount : positionAt(f).savings;
  const target = round2(b.essential * 3);
  const costly = withStates(f).some(
    (l) => l.direction === "taken" && l.st.outstanding > 0 && annualRate(l) > 0,
  );
  let emergency = 0;
  let debt = 0;
  let goals = 0;
  let buffer = 0;
  if (surplus > 0) {
    const short = Math.max(0, target - have);
    const share = short > 0 ? { e: 0.5, d: costly ? 0.2 : 0 } : { e: 0, d: costly ? 0.5 : 0 };
    emergency = Math.min(down(surplus * share.e), up(short));
    debt = down(surplus * share.d);
    buffer = down(surplus * 0.1);
    goals = round2(surplus - emergency - debt - buffer);
    notes.push(
      short > 0
        ? `Your emergency savings are ${inr(short)} short of three months of essentials, so half of the surplus goes there first.`
        : "Your emergency savings cover three months of essentials, so the surplus can go further.",
    );

    notes.push(
      costly
        ? `${pct(share.d)} of the surplus goes to interest-bearing debt.`
        : "You have no interest-bearing debt to prepay.",
    );

    notes.push("10% stays in cash as a buffer. The rest goes to savings goals.");
  } else if (b.income)
    notes.push(
      "There is no monthly surplus yet. Reduce spending before making extra repayments or new savings commitments.",
    );

  return {
    income: b.income,
    spending,
    emi,
    surplus,
    emergency,
    debt,
    goals,
    buffer,
    emergencyTarget: target,
    emergencyHave: have,
    essentials: b.essential,
    notes,
  };
}

function comparison(f: Finance) {
  const cur = monthStart(f.today);
  const now = monthTotals(f, cur);
  const prev = monthTotals(f, addMonths(cur, -1));
  const current =
    (+f.today.slice(8) >= 25 && now.expense) || !prev.expense ? cur : addMonths(cur, -1);

  return { current, previous: addMonths(current, -1) };
}

export function expenseTips(f: Finance, b: Basis): ExpenseTip[] {
  const { current, previous } = comparison(f);
  const c = monthTotals(f, current);
  const p = monthTotals(f, previous);
  const tips: ExpenseTip[] = [];
  for (const cat of f.categories) {
    if (cat.kind !== "expense" || cat.system_key === "emi_loans") continue;
    const cur = c.byCategory[cat.id] ?? 0;
    const prev = p.byCategory[cat.id] ?? 0;
    if (cur < 300) continue;
    const history = b.totals
      .filter((t) => t.month !== current)
      .map((t) => t.byCategory[cat.id] ?? 0);
    const average = history.length ? Math.round(sum(history) / history.length) : cur;
    const share = b.income ? cur / b.income : 0;
    const rise = average > 0 && history.length ? cur / average - 1 : 0;
    const base = Math.max(cur, average);
    let suggested = base;
    let reason = "";
    let action = "";
    if (rise > 0.2) {
      suggested = cat.is_essential ? average : Math.min(average, base * 0.8);
      reason = `${pct(rise)} higher than your earlier average of ${inr(average)}.`;
      action = cat.is_essential
        ? "Check what changed and bring it back to your usual level."
        : "Return to your usual level and set a limit.";
    } else if (!cat.is_essential && share > 0.1) {
      suggested = base * 0.7;
      reason = `Takes ${pct(share)} of your monthly income and is non-essential.`;
      action = "Set a monthly limit and postpone what can wait.";
    } else if (!cat.is_essential && share > 0.02) {
      suggested = base * 0.85;
      reason = `${pct(share)} of your income each month.`;
      action = "Review these purchases and drop what you do not use.";
    } else if (cat.is_essential && share > 0.25 && !/rent/i.test(cat.name)) {
      suggested = base * 0.9;
      reason = `An essential category, but it takes ${pct(share)} of your income.`;
      action = "Compare prices and plan purchases to trim about 10%.";
    } else continue;

    suggested = up(suggested);
    const saving = round2(cur - suggested);
    if (saving < 100) continue;
    tips.push({
      category_id: cat.id,
      category: cat.name,
      current: cur,
      previous: prev,
      average,
      suggested,
      saving,
      reason,
      action,
      priority:
        (b.income && saving / b.income >= 0.04) || rise > 0.5
          ? "High"
          : b.income && saving / b.income >= 0.015
            ? "Medium"
            : "Low",
    });
  }

  const rank = { High: 0, Medium: 1, Low: 2 };

  return tips.sort((x, y) => rank[x.priority] - rank[y.priority] || y.saving - x.saving);
}

const payoffInput = (l: LoanWithState): PayoffLoan | null => {
  const emi = l.st.monthlyObligation;
  if (!isPeriodic(l.repayment_frequency) || !emi || rateUnknown(l)) return null;
  const rate = effectiveRate(l, l.st.emi, l.st.rows.length);

  return emi > (l.st.outstanding * rate) / 1200
    ? { id: l.id, title: l.title, balance: l.st.outstanding, ratePct: rate, emi }
    : null;
};

export function loanTips(f: Finance, plan: Plan) {
  const taken = withStates(f).filter((l) => l.direction === "taken" && l.st.outstanding > 0);
  const eff = (l: LoanWithState) =>
    rateUnknown(l) ? null : effectiveRate(l, l.st.emi, l.st.rows.length);
  const make = (method: "avalanche" | "snowball"): LoanTip[] => {
    const sorted = [...taken].sort((a, b) =>
      method === "avalanche"
        ? (eff(b) ?? -1) - (eff(a) ?? -1) || a.st.outstanding - b.st.outstanding
        : a.st.outstanding - b.st.outstanding || (eff(b) ?? 0) - (eff(a) ?? 0),
    );
    const anyOverdue = taken.some((l) => l.st.overdueCount);

    return sorted
      .map((l, i) => {
        const rate = eff(l);
        const first = i === 0;
        const extra = first && !anyOverdue ? Math.min(plan.debt, l.st.outstanding) : 0;
        let interestSaved: number | null = null;
        let monthsSaved: number | null = null;
        if (extra > 0 && rate && isPeriodic(l.repayment_frequency) && l.st.emi) {
          const base = {
            balance: l.st.outstanding,
            original: l.principal,
            ratePct: rate,
            flat: false,
            emi: l.st.monthlyObligation,
            frequency: "monthly" as const,
            from: f.today,
            prepayPct: l.prepayment_charge_pct ?? 0,
          };
          const a = simulate(base);
          const b = simulate({ ...base, extra });
          if (a.ok && b.ok) {
            interestSaved = round2(a.interest - b.interest - b.charges);
            monthsSaved = a.months - b.months;
          }
        }

        const cautions: string[] = [];
        if (rateUnknown(l))
          cautions.push("The interest rate is not recorded, so savings cannot be estimated.");

        if (l.interest_method === "flat" && l.interest_type !== "none")
          cautions.push(
            "This is a flat-rate loan. Ask the lender how much interest is waived before paying early.",
          );

        if (l.prepayment_charge_pct)
          cautions.push(
            `Prepayment charge of ${l.prepayment_charge_pct}% is included in the estimate.`,
          );
        else if (l.party_type !== "person" && l.prepayment_charge_pct == null)
          cautions.push("No prepayment charge is recorded. Check the lender's terms first.");

        const why = l.st.overdueCount
          ? `${inr(l.st.overdueAmount)} is overdue. Pay this before any optional extra repayment.`
          : !first
            ? method === "avalanche"
              ? "Pay the regular instalment only while costlier loans are open."
              : "Pay the regular instalment only while smaller loans are open."
            : anyOverdue
              ? "Next in line once overdue instalments are cleared."
              : method === "avalanche"
                ? rate
                  ? `It costs the most, at about ${rate.toFixed(1)}% a year, so each extra rupee saves the most interest here.`
                  : "No loan carries a known interest cost, so the smallest balance comes first."
                : `It has the smallest balance, so it closes soonest and frees ${inr(l.st.monthlyObligation)} a month.`;

        return {
          id: l.id,
          title: l.title,
          counterparty: l.counterparty,
          rank: i + 1,
          outstanding: l.st.outstanding,
          ratePct: rate == null ? null : +rate.toFixed(2),
          statedRate:
            l.interest_type === "none"
              ? "Interest-free"
              : l.interest_rate == null
                ? "Not recorded"
                : `${l.interest_rate}% ${l.rate_period === "monthly" ? "a month" : "a year"}${l.interest_method === "flat" ? " flat" : ""}`,
          emi: l.st.monthlyObligation,
          overdue: l.st.overdueAmount,
          nextDue: l.st.next?.date ?? null,
          prepayPct: l.prepayment_charge_pct,
          extra,
          interestSaved,
          monthsSaved,
          why,
          caution: cautions.join(" ") || null,
        };
      })
      .sort((a, b) => +(b.overdue > 0) - +(a.overdue > 0) || a.rank - b.rank)
      .map((t, i) => ({ ...t, rank: i + 1 }));
  };
  const pool = taken.map(payoffInput).filter((x): x is PayoffLoan => !!x);
  const strategy: Strategy = { baseline: null, avalanche: null, snowball: null };
  if (pool.length) {
    const b = simulatePayoff(pool, 0, "none");
    const a = simulatePayoff(pool, plan.debt, "avalanche");
    const s = simulatePayoff(pool, plan.debt, "snowball");
    if (b.ok && a.ok && s.ok) {
      strategy.baseline = b;
      strategy.avalanche = { ...a, first: a.order[0].title };
      strategy.snowball = { ...s, first: s.order[0].title };
    }
  }

  return { avalanche: make("avalanche"), snowball: make("snowball"), strategy };
}

export function budgetTips(f: Finance, b: Basis, plan: Plan): BudgetTip[] {
  if (!b.expense) return [];
  const month = monthStart(f.today);
  const existing = budgetsFor(f, month);
  const rows = f.categories
    .filter((c) => c.kind === "expense" && c.system_key !== "emi_loans")
    .map((c) => ({
      c,
      avg: Math.round(sum(b.totals.map((t) => t.byCategory[c.id] ?? 0)) / b.totals.length),
      fixed: new Set(b.totals.map((t) => t.byCategory[c.id] ?? 0)).size === 1,
    }))
    .filter((r) => r.avg >= 100);
  const ess = sum(rows.filter((r) => r.c.is_essential).map((r) => r.avg));
  const non = sum(rows.filter((r) => !r.c.is_essential).map((r) => r.avg));
  const goals = sum(
    f.goals.filter((g) => !g.is_archived).map((g) => goalPlan(g, f.today).needed ?? 0),
  );
  const save = Math.max(b.income * 0.2, goals);
  const room = b.income - plan.emi - ess * 1.05 - save;
  const factor = non > 0 && b.income ? Math.min(1, Math.max(0.6, room / non)) : 1;

  return rows
    .map(({ c, avg, fixed }) => {
      const cur = existing.find((x) => x.category_id === c.id && x.scope === "all");

      return {
        key: `budget:${c.id}:${month}`,
        category_id: c.id,
        category: c.name,
        average: avg,
        current: cur?.amount ?? null,
        suggested: c.is_essential ? (fixed ? up(avg) : up(avg * 1.05)) : up(avg * factor),
        reason: c.is_essential
          ? fixed
            ? "Essential: the same every month."
            : "Essential: your average plus 5% headroom."
          : factor < 1
            ? `Non-essential: ${pct(1 - factor)} below your average, to leave room for EMIs (${inr(plan.emi)}) and savings (${inr(save)}).`
            : "Non-essential: held at your average, which already fits your income.",
      };
    })
    .filter((t) => t.current !== t.suggested && !f.settings.dismissed.includes(t.key))
    .sort((x, y) => y.average - x.average);
}

export function advise(f: Finance): Advice {
  const basis = basisAt(f, f.today);
  const health = healthAt(f);
  const plan = monthlyPlan(f, basis);
  const compare = comparison(f);
  const pos = positionAt(f);
  const tips: string[] = [];
  const loans = loanTips(f, plan);
  const late = withStates(f).filter((l) => l.direction === "given" && l.st.overdueCount);
  if (plan.surplus > 0)
    tips.push(
      `Your monthly surplus of ${inr(plan.surplus)} adds about ${inr(plan.surplus * 12)} a year if it is saved or used to repay principal.`,
    );

  if (late.length)
    tips.push(
      `${inr(sum(late.map((l) => l.st.overdueAmount)))} that others owe you is overdue: ${late.map((l) => l.counterparty).join(", ")}. Following up turns it back into cash.`,
    );

  const top = loans.avalanche[0];
  if (top?.ratePct)
    tips.push(
      `Interest lowers net worth. ${top.title} costs about ${inr((top.outstanding * top.ratePct) / 100)} a year at its current balance.`,
    );

  if (pos.netWorth < 0)
    tips.push(
      `You owe ${inr(-pos.netWorth)} more than you own. Paying principal moves this up steadily.`,
    );

  return {
    basis,
    health,
    compare,
    periodLabel: basis.partial
      ? "this month so far"
      : basis.months.length
        ? `${formatMonth(basis.months.at(-1)!)}${basis.months.length > 1 ? ` to ${formatMonth(basis.months[0])}` : ""}`
        : "",
    expenses: expenseTips(f, basis),
    loans,
    budgets: budgetTips(f, basis, plan),
    plan,
    netWorthTips: tips,
    ready: basis.months.length > 0,
  };
}
