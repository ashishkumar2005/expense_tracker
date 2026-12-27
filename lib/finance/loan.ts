import { addDays, addMonths, diffDays, type ISODate } from "./dates";
import { round2, sum } from "./money";
import type { Loan, LoanTerms, Repayment, RepaymentFrequency, ScheduleRow } from "./types";

type Paid = Pick<
  Repayment,
  "kind" | "amount" | "principal_component" | "interest_component" | "charges_component" | "paid_on"
>;

const PER_YEAR: Partial<Record<RepaymentFrequency, number>> = {
  weekly: 52,
  fortnightly: 26,
  monthly: 12,
  quarterly: 4,
  half_yearly: 2,
  yearly: 1,
};

const MONTHS: Partial<Record<RepaymentFrequency, number>> = {
  monthly: 1,
  quarterly: 3,
  half_yearly: 6,
  yearly: 12,
};

export const perYear = (f: RepaymentFrequency) => PER_YEAR[f] ?? 0;
export const isPeriodic = (f: RepaymentFrequency) => perYear(f) > 0;

export const rateUnknown = (l: LoanTerms) => l.interest_type !== "none" && l.interest_rate == null;

// Yearly rate as a fraction, so 2% a month becomes 0.24
export const annualRate = (l: LoanTerms) =>
  l.interest_type === "none" || l.interest_rate == null
    ? 0
    : (l.interest_rate * (l.rate_period === "monthly" ? 12 : 1)) / 100;

const compoundsPerYear = (l: LoanTerms) =>
  ({ monthly: 12, quarterly: 4, yearly: 1, custom: 365 / (l.interest_custom_days || 365) })[
    l.interest_frequency
  ];

export function periodicRate(l: LoanTerms, freq = l.repayment_frequency) {
  const r = annualRate(l);
  const p = perYear(freq) || 12;
  if (l.interest_type === "compound") {
    const m = compoundsPerYear(l);
    return Math.pow(1 + r / m, m / p) - 1;
  }

  return r / p;
}

export function nthDue(first: ISODate, freq: RepaymentFrequency, k: number): ISODate {
  if (freq === "weekly") return addDays(first, 7 * k);
  if (freq === "fortnightly") return addDays(first, 14 * k);
  return addMonths(first, (MONTHS[freq] ?? 1) * k);
}

// EMI = P * r / (1 - (1 + r)^-n). Flat loans spread P + P * r * n evenly
export function emiFor(principal: number, rate: number, n: number, flat = false) {
  if (n <= 0) return 0;
  if (rate === 0) return round2(principal / n);

  return round2(
    flat
      ? (principal + principal * rate * n) / n
      : (principal * rate) / (1 - Math.pow(1 + rate, -n)),
  );
}

export interface ScheduleResult {
  rows: ScheduleRow[];
  emi: number | null;
  error: string | null;
}

const none = (error: string | null = null): ScheduleResult => ({ rows: [], emi: null, error });

// A missed EMI stays on the schedule. A prepayment lowers the balance but not the EMI
export function buildSchedule(l: LoanTerms, repayments: Paid[] = []): ScheduleResult {
  const opening = round2(l.principal - l.prior_principal_paid);
  if (opening <= 0 || l.repayment_frequency === "flexible") return none();
  const flat = l.interest_method === "flat";

  if (l.repayment_frequency === "one_time") {
    if (!l.end_date) return none("Add the repayment date for a one-time repayment.");
    const interest = accrueInterest(l, repayments, l.end_date).accrued;

    return {
      rows: [
        {
          no: 1,
          date: l.end_date,
          amount: round2(opening + interest),
          principal: opening,
          interest,
          balance: 0,
        },
      ],
      emi: null,
      error: null,
    };
  }

  const prepaid = repayments
    .filter((r) => r.kind === "prepayment")
    .sort((a, b) => a.paid_on.localeCompare(b.paid_on));

  if (l.repayment_frequency === "custom") {
    const plan = [...l.custom_schedule].sort((a, b) => a.date.localeCompare(b.date));
    if (!plan.length) return none("Add at least one instalment to the custom schedule.");
    const r = annualRate(l);
    let bal = opening;
    let owed = 0;
    let from = accrualStart(l);
    let i = 0;
    const rows: ScheduleRow[] = [];
    for (const p of plan) {
      while (i < prepaid.length && prepaid[i].paid_on <= p.date) {
        owed +=
          (flat ? opening : bal) * r * (Math.max(0, diffDays(from, prepaid[i].paid_on)) / 365);

        from = prepaid[i].paid_on > from ? prepaid[i].paid_on : from;
        bal = Math.max(0, round2(bal - prepaid[i++].principal_component));
      }

      if (bal <= 0) break;
      owed += (flat ? opening : bal) * r * (Math.max(0, diffDays(from, p.date)) / 365);
      from = p.date > from ? p.date : from;
      const interest = round2(Math.min(owed, p.amount));
      const principal = round2(Math.min(bal, p.amount - interest));
      owed = Math.max(0, owed - interest);
      bal = round2(bal - principal);
      rows.push({
        no: rows.length + 1,
        date: p.date,
        amount: round2(interest + principal),
        principal,
        interest,
        balance: bal,
      });
    }

    return {
      rows,
      emi: null,
      error: bal > 0 ? `These instalments leave ₹${bal.toFixed(2)} of principal unpaid.` : null,
    };
  }

  const freq = l.repayment_frequency;
  const rate = periodicRate(l);
  const first = l.first_due_date ?? nthDue(l.start_date, freq, 1);
  let n = 0;
  if (l.end_date) while (n < 1300 && nthDue(first, freq, n) <= l.end_date) n++;
  if (l.end_date && n === 0) return none("The final date is before the first instalment.");
  const emi = l.emi_amount ?? (n ? emiFor(opening, rate, n, flat) : null);
  if (!emi) return none("Enter an instalment amount or a final repayment date.");

  let bal = opening;
  let i = 0;
  const rows: ScheduleRow[] = [];
  for (let k = 0; bal > 0; k++) {
    if (k >= 1300) return none("At this instalment the loan would run for more than 100 years.");
    const date = nthDue(first, freq, k);
    const prev = k ? nthDue(first, freq, k - 1) : l.start_date;
    let credit = 0;
    while (i < prepaid.length && prepaid[i].paid_on <= date) {
      const p = prepaid[i++];
      bal = Math.max(0, round2(bal - p.principal_component));
      if (p.paid_on > prev)
        credit +=
          p.principal_component *
          rate *
          (diffDays(prev, p.paid_on) / Math.max(1, diffDays(prev, date)));
    }

    if (bal <= 0) break;
    const interest = round2(flat ? opening * rate : bal * rate + credit);
    const last = n > 0 && k >= n - 1;
    if (!last && emi < interest - 0.01)
      return none(
        `The instalment does not cover the interest of ₹${interest.toFixed(2)} per period, so the loan would never close.`,
      );

    if (!last && !n && emi - interest < 0.01)
      return none("The instalment covers only interest, so the loan would never close.");

    const principal = round2(last ? bal : Math.min(bal, Math.max(0, emi - interest)));
    bal = round2(bal - principal);
    rows.push({
      no: k + 1,
      date,
      amount: round2(principal + interest),
      principal,
      interest,
      balance: bal,
    });
  }

  return { rows, emi, error: null };
}

const accrualStart = (l: LoanTerms) =>
  l.prior_principal_paid > 0 && l.created_at && l.created_at.slice(0, 10) > l.start_date
    ? l.created_at.slice(0, 10)
    : l.start_date;

// Daily interest on actual days / 365 for loans without instalments
export function accrueInterest(l: LoanTerms, repayments: Paid[], asOf: ISODate) {
  const r = annualRate(l);
  const opening = round2(l.principal - l.prior_principal_paid);
  const start = accrualStart(l);
  if (r === 0 || asOf <= start) return { accrued: 0, due: 0 };
  const pays = repayments
    .filter((p) => p.paid_on <= asOf)
    .sort((a, b) => a.paid_on.localeCompare(b.paid_on));
  const compound = l.interest_type === "compound";
  const boundary = (k: number) =>
    l.interest_frequency === "custom"
      ? addDays(start, (l.interest_custom_days || 365) * k)
      : addMonths(start, { monthly: 1, quarterly: 3, yearly: 12 }[l.interest_frequency] * k);
  let bal = opening;
  let simple = 0;
  let capital = 0;
  let accrued = 0;
  let from = start;
  let k = 1;
  let i = 0;
  while (from < asOf || i < pays.length) {
    const b = compound ? boundary(k) : "9999-12-31";
    const p = i < pays.length ? pays[i].paid_on : "9999-12-31";
    const to = [b, p, asOf].sort()[0];
    if (to > from) {
      const base =
        l.interest_method === "flat" ? (bal > 0 ? opening : 0) : bal + (bal > 0 ? capital : 0);
      const add = (base * r * diffDays(from, to)) / 365;
      simple += add;
      accrued += add;
      from = to;
    }

    if (p === to || p <= from) {
      let x = pays[i].interest_component;
      const s = Math.min(x, simple);
      simple -= s;
      x -= s;
      capital = Math.max(0, capital - x);
      bal = Math.max(0, round2(bal - pays[i].principal_component));
      i++;
    } else if (b === to) {
      capital += simple;
      simple = 0;
      k++;
    } else break;
  }

  return { accrued: round2(accrued), due: round2(Math.max(0, simple + capital)) };
}

export interface LoanRow extends ScheduleRow {
  paid: number;
  status: "paid" | "partial" | "overdue" | "upcoming";
}

export type LoanDisplayStatus = "active" | "partially_repaid" | "fully_repaid" | "overdue";

export interface LoanState {
  outstanding: number;
  principalRepaid: number;
  interestPaid: number;
  chargesPaid: number;
  totalPaid: number;
  interestDue: number;
  remainingInterest: number;
  rows: LoanRow[];
  next: LoanRow | null;
  emi: number | null;
  overdueAmount: number;
  overdueCount: number;
  oldestOverdue: ISODate | null;
  monthlyObligation: number;
  progress: number;
  status: LoanDisplayStatus;
  closesOn: ISODate | null;
  error: string | null;
}

export function loanState(
  l: Loan | LoanTerms,
  repayments: Repayment[] | Paid[],
  today: ISODate,
): LoanState {
  const reps = repayments as Paid[];
  const opening = round2(l.principal - l.prior_principal_paid);
  const repaid = sum(reps.map((r) => r.principal_component));
  const outstanding = round2(Math.max(0, opening - repaid));
  const { rows: plan, emi, error } = buildSchedule(l, reps);
  let pool = sum(
    reps
      .filter((r) => l.repayment_frequency === "one_time" || r.kind === "regular")
      .map((r) => r.principal_component + r.interest_component),
  );
  const rows: LoanRow[] = plan.map((row) => {
    const paid = outstanding === 0 ? row.amount : round2(Math.min(pool, row.amount));
    pool = round2(pool - Math.min(pool, row.amount));
    const settled = row.amount - paid < 0.01;

    return {
      ...row,
      paid,
      status: settled ? "paid" : row.date < today ? "overdue" : paid > 0 ? "partial" : "upcoming",
    };
  });
  const open = rows.filter((r) => r.status !== "paid");
  const late = open.filter((r) => r.status === "overdue");
  const interestLeft = (r: LoanRow) => Math.max(0, r.interest - r.paid);
  const periodic = isPeriodic(l.repayment_frequency);
  const interestDue =
    outstanding === 0 && periodic
      ? 0
      : periodic
        ? sum(open.filter((r) => r.date <= today).map(interestLeft))
        : accrueInterest(l, reps, today).due;
  let overdueAmount = sum(late.map((r) => r.amount - r.paid));
  let overdueCount = late.length;
  let oldestOverdue = late[0]?.date ?? null;
  if (!rows.length && l.end_date && l.end_date < today && outstanding > 0) {
    overdueAmount = round2(outstanding + interestDue);
    overdueCount = 1;
    oldestOverdue = l.end_date;
  }

  const next = open.find((r) => r.status !== "overdue") ?? null;

  return {
    outstanding,
    principalRepaid: round2(repaid + l.prior_principal_paid),
    interestPaid: sum(reps.map((r) => r.interest_component)),
    chargesPaid: sum(reps.map((r) => r.charges_component)),
    totalPaid: sum(reps.map((r) => r.amount)),
    interestDue,
    remainingInterest:
      periodic || l.repayment_frequency === "custom" ? sum(open.map(interestLeft)) : interestDue,
    rows,
    next,
    emi,
    overdueAmount,
    overdueCount,
    oldestOverdue,
    monthlyObligation:
      periodic && open.length
        ? round2(((emi ?? open[0].amount) * perYear(l.repayment_frequency)) / 12)
        : 0,
    progress: l.principal ? (l.principal - outstanding) / l.principal : 0,
    status:
      outstanding === 0
        ? "fully_repaid"
        : overdueCount
          ? "overdue"
          : outstanding < l.principal
            ? "partially_repaid"
            : "active",
    closesOn: outstanding === 0 ? null : (open.at(-1)?.date ?? l.end_date),
    error,
  };
}

export function splitRepayment(
  l: Loan,
  reps: Repayment[],
  amount: number,
  date: ISODate,
  kind: "regular" | "prepayment",
) {
  const st = loanState(l, reps, date);
  let interest = 0,
    charges = 0,
    principal: number;
  if (kind === "prepayment") {
    const fee = (l.prepayment_charge_pct ?? 0) / 100;
    principal = Math.min(st.outstanding, round2(amount / (1 + fee)));
    charges = fee ? round2(amount - principal) : 0;
  } else {
    if (isPeriodic(l.repayment_frequency)) {
      // Oldest instalment first, interest before principal
      let left = amount;
      for (const r of [
        ...st.rows.filter((x) => x.status === "overdue"),
        ...(st.next ? [st.next] : []),
      ]) {
        const i = round2(Math.min(left, Math.max(0, r.interest - r.paid)));
        interest = round2(interest + i);
        left = round2(left - Math.min(left, r.amount - r.paid));
        if (left <= 0) break;
      }
    } else interest = Math.min(amount, st.interestDue);

    principal = Math.min(st.outstanding, round2(amount - interest));
  }

  return {
    principal: round2(principal),
    interest: round2(interest),
    charges,
    excess: round2(amount - principal - interest - charges),
    outstanding: st.outstanding,
  };
}
