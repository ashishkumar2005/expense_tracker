import "server-only";
import { getFinance, searchTransactions, type TxnFilter, type TxnRow } from "./data";
import { advise } from "./finance/advisor";
import {
  addDays,
  addMonths,
  formatDate,
  formatDay,
  formatMonth,
  formatMonthShort,
  fyStart,
  isDate,
  monthEnd,
  monthStart,
  weekStart,
  diffDays,
} from "./finance/dates";
import { healthAt } from "./finance/health";
import { inr, sum } from "./finance/money";
import { budgetsFor, positionAt, totalsOf, withStates, type MonthTotals } from "./finance/position";
import type { RollupRow } from "./finance/types";

export type ReportType = "weekly" | "monthly" | "yearly" | "custom";

const TYPE: Record<string, string> = {
  income: "Income",
  expense: "Expense",
  lend: "Money lent",
  borrow: "Money borrowed",
  principal_in: "Principal received",
  principal_out: "Principal repaid",
  saving_in: "To savings",
  saving_out: "From savings",
  asset_buy: "To asset",
  asset_sell: "From asset",
  liability_pay: "Debt payment",
  khata_in: "Khata: you got",
  khata_out: "Khata: you gave",
};

export const txnRows = (rows: TxnRow[]): (string | number | null)[][] => [
  [
    "Date",
    "Title",
    "Type",
    "Category",
    "Amount",
    "Cash effect",
    "Payment method",
    "Group",
    "Family member",
    "Person",
    "Notes",
    "Time",
    "Fund",
  ],
  ...rows.map((t) => [
    t.txn_date,
    t.title,
    TYPE[t.type],
    t.category_name,
    t.amount,
    t.cash_effect,
    t.payment_method,
    t.scope === "family" ? "Family" : "Personal",
    t.member_name,
    t.person,
    t.notes,
    t.txn_time?.slice(0, 5) ?? "",
    t.fund_name,
  ]),
];

const toRollup = (rows: TxnRow[]): RollupRow[] =>
  rows.map((t) => ({
    d: t.txn_date,
    type: t.type,
    cat: t.category_id,
    scope: t.scope,
    member: t.family_member_id,
    loan: !!t.loan_id,
    total: t.amount,
    n: 1,
  }));

export async function buildReport(sp: Record<string, string | undefined>) {
  const f = await getFinance();
  const type = (
    ["weekly", "monthly", "yearly", "custom"].includes(sp.type ?? "") ? sp.type : "monthly"
  ) as ReportType;
  const at = isDate(sp.date) ? sp.date : f.today;
  let from = monthStart(at);
  let to = monthEnd(at);
  let title = "Monthly report";
  let period = formatMonth(at);
  if (type === "weekly") {
    from = weekStart(at);
    to = addDays(from, 6);
    title = "Weekly report";
    period = `${formatDate(from)} to ${formatDate(to)}`;
  }

  if (type === "yearly") {
    from = fyStart(at, f.settings.financial_year_start);
    to = addDays(addMonths(from, 12), -1);
    title = "Yearly report";
    period = `${formatDate(from)} to ${formatDate(to)}`;
  }

  if (type === "custom") {
    from = isDate(sp.from) ? sp.from : from;
    to = isDate(sp.to) ? sp.to : f.today;
    if (from > to) [from, to] = [to, from];
    title = "Custom report";
    period = `${formatDate(from)} to ${formatDate(to)}`;
  }

  const pick = (k: string, ok: RegExp) => (ok.test(sp[k] ?? "") ? sp[k] : undefined);
  const id = /^[0-9a-f-]{36}$/i;
  const filter = {
    scope: pick("scope", /^(personal|family)$/),
    member: pick("member", id),
    type: pick("flow", /^(income|expense)$/),
    category: pick("category", id),
    method: pick("method", /^(Cash|UPI|Bank Transfer|Credit Card|Debit Card|Other)$/),
  };
  const clean = Object.fromEntries(Object.entries(filter).filter(([, v]) => v)) as TxnFilter;
  const loansOn = sp.loans !== "0" && !clean.type && !clean.category && !clean.method;
  const span = diffDays(from, to) + 1;
  const prevFrom =
    type === "monthly"
      ? addMonths(from, -1)
      : type === "yearly"
        ? addMonths(from, -12)
        : addDays(from, -span);
  const prevTo = addDays(from, -1);
  const [cur, before] = await Promise.all([
    searchTransactions({ ...clean, from, to, sort: "date", dir: "asc" }, 200000),
    searchTransactions({ ...clean, from: prevFrom, to: prevTo }, 200000),
  ]);
  const roll = toRollup(cur.rows);
  const totals = totalsOf(roll, f);
  const prev = totalsOf(toRollup(before.rows), f);
  const catName = (k: string) => f.categories.find((c) => c.id === k)?.name ?? "No category";
  const cats = (t: MonthTotals) =>
    Object.entries(t.byCategory)
      .map(([k, v]) => ({ name: catName(k), value: v, prev: prev.byCategory[k] ?? 0 }))
      .sort((a, b) => b.value - a.value);
  const inScope = (loanId: string) => {
    const l = f.loans.find((x) => x.id === loanId);

    return (
      !!l &&
      (!clean.scope || l.scope === clean.scope) &&
      (!clean.member || l.family_member_id === clean.member)
    );
  };
  const reps = loansOn
    ? f.repayments
        .filter((r) => r.paid_on >= from && r.paid_on <= to && inScope(r.loan_id))
        .map((r) => {
          const l = f.loans.find((x) => x.id === r.loan_id)!;
          return { ...r, loan: l.title, party: l.counterparty, direction: l.direction };
        })
        .reverse()
    : [];
  const asOf = to < f.today ? to : f.today;
  const loans = loansOn
    ? withStates(f, asOf).filter((l) => l.start_date <= to && inScope(l.id))
    : [];
  const series: { label: string; income: number; expense: number }[] = [];
  if (span > 62)
    for (let m = monthStart(from); m <= to; m = addMonths(m, 1)) {
      const t = totalsOf(
        roll.filter((r) => r.d.slice(0, 7) === m.slice(0, 7)),
        f,
      );
      series.push({ label: formatMonthShort(m), income: t.income, expense: t.expense });
    }
  else {
    const step = span > 14 ? 7 : 1;
    for (let d = from; d <= to; d = addDays(d, step)) {
      const e = addDays(d, step - 1);
      const t = totalsOf(
        roll.filter((r) => r.d >= d && r.d <= e),
        f,
      );
      series.push({ label: formatDay(d), income: t.income, expense: t.expense });
    }
  }

  const whole = !Object.keys(clean).length;
  const worth: { month: string; netWorth: number; score: number | null }[] = [];
  if (type === "yearly" && whole)
    for (let m = from; m <= to && m <= f.today; m = addMonths(m, 1)) {
      const e = monthEnd(m) < f.today ? monthEnd(m) : f.today;
      worth.push({ month: m, netWorth: positionAt(f, e).netWorth, score: healthAt(f, e).score });
    }

  const members = f.members
    .map((m) => ({
      name: m.name,
      value: sum(roll.filter((r) => r.type === "expense" && r.member === m.id).map((r) => r.total)),
    }))
    .filter((m) => m.value);
  const a = sp.insights === "1" ? advise(f) : null;
  const best = a?.loans.avalanche[0];
  const insights = a
    ? [
        ...a.expenses
          .slice(0, 5)
          .map(
            (e) =>
              `${e.category}: ${inr(e.current)} in ${formatMonth(a.compare.current)}. ${e.reason} Suggested limit ${inr(e.suggested)}, saving about ${inr(e.saving)} a month.`,
          ),
        ...(best
          ? [`Repay first: ${best.title}, ${inr(best.outstanding)} outstanding. ${best.why}`]
          : []),
        ...(a.plan.income
          ? [
              `Average monthly surplus after spending and EMIs: ${inr(a.plan.surplus)}. ${a.plan.notes.join(" ")}`,
            ]
          : []),
        ...a.health.areas
          .filter((x) => x.score != null && x.score < 70)
          .map((x) => `${x.label} (${x.score}/100): ${x.detail} ${x.action}`),
        ...a.netWorthTips.slice(0, 2),
      ]
    : [];
  const labels = [
    clean.scope && (clean.scope === "family" ? "Family only" : "Personal only"),
    clean.member && f.members.find((m) => m.id === clean.member)?.name,
    clean.type && (clean.type === "income" ? "Income only" : "Expenses only"),
    clean.category && catName(clean.category),
    clean.method,
  ].filter(Boolean) as string[];

  return {
    type,
    title: clean.scope === "family" ? `Family ${title.toLowerCase()}` : title,
    period,
    from,
    to,
    labels,
    totals,
    prev,
    prevLabel:
      type === "monthly"
        ? formatMonth(prevFrom)
        : `${formatDate(prevFrom)} to ${formatDate(prevTo)}`,
    categories: cats(totals),
    members,
    repayments: reps,
    loans,
    budgets: type === "monthly" && whole ? budgetsFor(f, from) : [],
    series,
    worth,
    transactions: cur.rows,
    insights,
    insightsAsked: !!a,
    position: whole ? positionAt(f, type === "weekly" || type === "custom" ? f.today : asOf) : null,
    slug: `${type}-report-${from}`,
  };
}

export type Report = Awaited<ReturnType<typeof buildReport>>;
