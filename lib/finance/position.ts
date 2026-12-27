import { addMonths, monthEnd, monthStart, type ISODate } from "./dates";
import { loanState, type LoanState } from "./loan";
import { round2, sum } from "./money";
import { duePieces, khataBalances } from "./khata";
import type { Finance, Loan, RollupRow, Scope } from "./types";

const INFLOW = new Set([
  "income",
  "borrow",
  "principal_in",
  "saving_out",
  "asset_sell",
  "khata_in",
]);

export const signed = (r: Pick<RollupRow, "type" | "total">) =>
  INFLOW.has(r.type) ? r.total : -r.total;

export type LoanWithState = Loan & { st: LoanState };

export const withStates = (f: Finance, at: ISODate = f.today): LoanWithState[] =>
  f.loans.map((l) => ({
    ...l,
    st: loanState(
      l,
      f.repayments.filter((r) => r.loan_id === l.id && r.paid_on <= at),
      at,
    ),
  }));

export interface MonthTotals {
  month: ISODate;
  income: number;
  expense: number;
  net: number;
  personal: number;
  family: number;
  essential: number;
  discretionary: number;
  loanCost: number;
  saved: number;
  principalPaid: number;
  byCategory: Record<string, number>;
}

export function totalsOf(
  rows: RollupRow[],
  f: Pick<Finance, "categories">,
  month = "",
): MonthTotals {
  const ess = new Set(f.categories.filter((c) => c.is_essential).map((c) => c.id));
  const t: MonthTotals = {
    month,
    income: 0,
    expense: 0,
    net: 0,
    personal: 0,
    family: 0,
    essential: 0,
    discretionary: 0,
    loanCost: 0,
    saved: 0,
    principalPaid: 0,
    byCategory: {},
  };
  for (const r of rows) {
    if (r.type === "income") t.income += r.total;
    else if (r.type === "expense") {
      t.expense += r.total;
      t[r.scope] += r.total;
      if (r.loan) t.loanCost += r.total;
      if (r.loan || (r.cat && ess.has(r.cat))) t.essential += r.total;
      else t.discretionary += r.total;

      const k = r.cat ?? "none";
      t.byCategory[k] = round2((t.byCategory[k] ?? 0) + r.total);
    } else if (r.type === "saving_in") t.saved += r.total;
    else if (r.type === "saving_out") t.saved -= r.total;
    else if (r.type === "principal_out") t.principalPaid += r.total;
  }

  for (const k of [
    "income",
    "expense",
    "personal",
    "family",
    "essential",
    "discretionary",
    "loanCost",
    "saved",
    "principalPaid",
  ] as const)
    t[k] = round2(t[k]);

  t.net = round2(t.income - t.expense);

  return t;
}

export const monthTotals = (f: Finance, month: ISODate, scope?: Scope) =>
  totalsOf(
    f.rollup.filter((r) => r.d === month && (!scope || r.scope === scope)),
    f,
    month,
  );

export const lastMonths = (today: ISODate, n: number) =>
  Array.from({ length: n }, (_, i) => addMonths(monthStart(today), i - n + 1));

export interface Position {
  cash: number;
  savings: number;
  receivable: number;
  payable: number;
  manualAssets: number;
  manualLiabilities: number;
  assets: number;
  liabilities: number;
  netWorth: number;
}

export function positionAt(f: Finance, at: ISODate = f.today): Position {
  const month = monthStart(at);
  const rows = f.rollup.filter((r) => r.d <= month);
  const cash = round2(f.settings.opening_balance + sum(rows.map(signed)));
  const savings = sum([
    ...f.goals.filter((g) => g.started_on <= at).map((g) => g.initial_amount),
    ...rows.map((r) => (r.type === "saving_in" ? r.total : r.type === "saving_out" ? -r.total : 0)),
  ]);
  let receivable = 0;
  let payable = 0;
  for (const l of f.loans) {
    if (l.start_date > at) continue;
    const left =
      l.principal -
      l.prior_principal_paid -
      sum(
        f.repayments
          .filter((r) => r.loan_id === l.id && r.paid_on <= at)
          .map((r) => r.principal_component),
      );
    if (l.direction === "given") receivable += left;
    else payable += left;
  }

  const khata = khataBalances(f, at);
  receivable += khata.get;
  payable += khata.give;
  const snap = month < monthStart(f.today) ? f.snapshots.find((s) => s.month === month) : undefined;
  const manualAssets = snap
    ? snap.manual_assets
    : sum(f.assets.filter((a) => a.as_of <= at).map((a) => a.value));
  const manualLiabilities = snap
    ? snap.manual_liabilities
    : sum(f.liabilities.filter((a) => a.as_of <= at).map((a) => a.amount));
  receivable = round2(receivable);
  payable = round2(payable);
  const assets = round2(cash + savings + receivable + manualAssets);
  const liabilities = round2(payable + manualLiabilities);

  return {
    cash,
    savings,
    receivable,
    payable,
    manualAssets,
    manualLiabilities,
    assets,
    liabilities,
    netWorth: round2(assets - liabilities),
  };
}

export function firstActivity(f: Finance): ISODate {
  const d = [
    ...f.rollup.map((r) => r.d),
    ...f.loans.map((l) => l.start_date),
    ...f.assets.map((a) => a.as_of),
    ...f.liabilities.map((a) => a.as_of),
    ...f.goals.map((g) => g.started_on),
    ...f.khata.map((k) => k.entry_date),
  ].sort()[0];
  return d ? monthStart(d) : monthStart(f.today);
}

export function netWorthSeries(f: Finance, n: number) {
  const first = firstActivity(f);

  return lastMonths(f.today, n)
    .filter((m) => m >= first)
    .map((m) => ({
      month: m,
      ...positionAt(f, m === monthStart(f.today) ? f.today : monthEnd(m)),
    }));
}

export const ASSET_KINDS: Record<string, string> = {
  bank_savings: "Bank savings",
  investment: "Investments",
  property: "Property",
  vehicle: "Vehicle",
  gold: "Gold",
  other: "Other assets",
};

export const LIABILITY_KINDS: Record<string, string> = {
  credit_card: "Credit card balance",
  personal_loan: "Personal loan",
  bank_loan: "Bank loan",
  friends_family: "Friends or family",
  other: "Other debt",
};

export function netWorthBreakdown(f: Finance) {
  const p = positionAt(f);
  const group = (m: Map<string, number>, k: string, v: number) =>
    m.set(k, round2((m.get(k) ?? 0) + v));
  const a = new Map<string, number>();
  const b = new Map<string, number>();
  if (p.cash) a.set("Available cash", p.cash);
  if (p.savings) a.set("Savings goals", p.savings);
  const k = khataBalances(f, f.today);
  const lent = round2(p.receivable - k.get);
  if (lent) a.set("Money lent", lent);
  if (k.get) a.set("Khata: you will get", k.get);
  for (const x of f.assets) if (x.value) group(a, ASSET_KINDS[x.kind] ?? "Other assets", x.value);
  for (const l of withStates(f))
    if (l.direction === "taken" && l.st.outstanding)
      group(
        b,
        l.party_type === "person" ? "Borrowed from people" : "Bank and institution loans",
        l.st.outstanding,
      );

  if (k.give) b.set("Khata: you will give", k.give);
  for (const x of f.liabilities)
    if (x.amount) group(b, LIABILITY_KINDS[x.kind] ?? "Other debt", x.amount);

  return {
    position: p,
    assets: [...a].map(([name, value]) => ({ name, value })),
    liabilities: [...b].map(([name, value]) => ({ name, value })),
  };
}

export interface BudgetUse {
  id: string;
  name: string;
  category_id: string | null;
  scope: "all" | Scope;
  amount: number;
  spent: number;
  left: number;
  used: number;
  repeats: boolean;
  inherited: boolean;
}

export function budgetsFor(f: Finance, month: ISODate): BudgetUse[] {
  const pick = new Map<string, Finance["budgets"][number]>();
  for (const b of [...f.budgets].sort((x, y) => x.month.localeCompare(y.month)))
    if (b.month === month || (b.month < month && b.repeats))
      pick.set(`${b.scope}:${b.category_id}`, b);

  const rows = f.rollup.filter((r) => r.d === month && r.type === "expense");

  return [...pick.values()]
    .map((b) => {
      const spent = sum(
        rows
          .filter(
            (r) =>
              (b.scope === "all" || r.scope === b.scope) &&
              (!b.category_id || r.cat === b.category_id),
          )
          .map((r) => r.total),
      );

      return {
        id: b.id,
        category_id: b.category_id,
        scope: b.scope,
        amount: b.amount,
        repeats: b.repeats,
        inherited: b.month !== month,
        name: b.category_id
          ? (f.categories.find((c) => c.id === b.category_id)?.name ?? "Category")
          : "Overall spending",
        spent,
        left: round2(b.amount - spent),
        used: spent / b.amount,
      };
    })
    .sort((a, b) => +!!a.category_id - +!!b.category_id || b.used - a.used);
}

export function goalPlan(g: Finance["goals"][number], today: ISODate) {
  const left = round2(Math.max(0, g.target_amount - g.saved));
  let needed: number | null = null;
  let months: number | null = null;
  if (g.target_date && left > 0) {
    months = Math.max(
      1,
      (+g.target_date.slice(0, 4) - +today.slice(0, 4)) * 12 +
        (+g.target_date.slice(5, 7) - +today.slice(5, 7)),
    );

    needed = round2(Math.ceil((left / months) * 100) / 100);
  }

  const eta =
    left > 0 && g.monthly_contribution > 0
      ? addMonths(today, Math.ceil(left / g.monthly_contribution))
      : null;

  return {
    left,
    needed,
    months,
    eta,
    progress: Math.min(1, g.saved / g.target_amount),
    done: left === 0,
    late: !!g.target_date && left > 0 && g.target_date < today,
    onTrack: needed == null || needed <= g.monthly_contribution + 0.01,
  };
}

export function upcoming(f: Finance, from: ISODate, to: ISODate) {
  const out: {
    date: ISODate;
    title: string;
    amount: number;
    kind: "emi" | "receivable" | "scheduled" | "khata";
    inflow: boolean;
    id: string;
    overdue: boolean;
  }[] = [];
  for (const l of withStates(f))
    for (const r of l.st.rows)
      if (r.status !== "paid" && r.date >= from && r.date <= to)
        out.push({
          date: r.date,
          title: l.title,
          amount: round2(r.amount - r.paid),
          kind: l.direction === "taken" ? "emi" : "receivable",
          inflow: l.direction === "given",
          id: l.id,
          overdue: r.date < f.today,
        });

  for (const d of duePieces(f))
    if (d.source === "khata" && d.due! >= from && d.due! <= to)
      out.push({
        date: d.due!,
        title: d.name,
        amount: d.left,
        kind: "khata",
        inflow: d.side === "get",
        id: d.party_id,
        overdue: d.due! < f.today,
      });

  for (const s of f.scheduled)
    if (s.is_active && s.next_date >= from && s.next_date <= to)
      out.push({
        date: s.next_date,
        title: s.title,
        amount: s.amount,
        kind: "scheduled",
        inflow: s.type === "income",
        id: s.id,
        overdue: s.next_date < f.today,
      });

  return out.sort((a, b) => a.date.localeCompare(b.date));
}
