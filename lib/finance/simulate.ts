import { addMonths, type ISODate } from "./dates";
import { nthDue, perYear, periodicRate, annualRate } from "./loan";
import { round2 } from "./money";
import type { LoanTerms, RepaymentFrequency } from "./types";

export interface SimInput {
  balance: number;             // principal outstanding today
  original: number;            // original amount (used by flat-rate loans)
  ratePct: number;             // yearly, %
  flat: boolean;
  compound?: boolean;          // interest compounds monthly; only matters for non-monthly instalments
  emi: number; frequency: RepaymentFrequency; from: ISODate;
  extra?: number;              // added to every instalment
  oneTime?: number;            // paid today
  prepayPct?: number;          // lender's charge on amounts paid early
}
export interface SimResult {
  ok: boolean; reason?: string; periods: number; months: number; interest: number; charges: number; total: number;
  closesOn: ISODate | null; payment: number; startBalance: number; points: { month: number; balance: number }[];
}

/** Runs a loan forward to closure. Never touches stored records. */
export function simulate(s: SimInput): SimResult {
  const p = perYear(s.frequency) || 12, r = s.ratePct / 100;
  const rate = s.compound ? Math.pow(1 + r / 12, 12 / p) - 1 : r / p;
  const lump = Math.min(s.oneTime ?? 0, s.balance), extra = s.extra ?? 0, payment = round2(s.emi + extra);
  let bal = round2(s.balance - lump), interest = 0, charges = round2((lump * (s.prepayPct ?? 0)) / 100), k = 0;
  const startBalance = bal, points = [{ month: 0, balance: bal }];
  const fail = (reason: string): SimResult => ({ ok: false, reason, periods: 0, months: 0, interest: 0, charges, total: 0, closesOn: null, payment, startBalance, points: [] });
  while (bal > 0) {
    const i = round2((s.flat ? s.original : bal) * rate);
    if (payment <= i) return fail("This payment does not cover the interest, so the loan would never close.");
    if (++k > 100 * p) return fail("At this payment the loan would take more than 100 years.");
    let principal = Math.min(bal, round2(payment - i));
    if (bal - principal < payment * 0.01) principal = bal; // lenders add a few leftover rupees to the last instalment
    if (extra > 0) charges = round2(charges + (Math.min(extra, principal) * (s.prepayPct ?? 0)) / 100);
    interest = round2(interest + i);
    bal = round2(bal - principal);
    points.push({ month: +((k * 12) / p).toFixed(2), balance: bal });
  }
  return { ok: true, periods: k, months: Math.ceil((k * 12) / p), interest, charges, total: round2(startBalance + lump + interest + charges),
    closesOn: k ? nthDue(s.from, s.frequency, k) : s.from, payment, startBalance, points };
}

/** The yearly cost of a loan on one comparable scale. A flat rate costs far more than its label suggests. */
export function effectiveRate(l: LoanTerms, emi: number | null, n: number): number {
  const r = annualRate(l), p = perYear(l.repayment_frequency) || 12;
  if (l.interest_method === "flat" && emi && n > 0) {
    const bal = l.principal - l.prior_principal_paid;
    let lo = 0, hi = 1;
    for (let i = 0; i < 60; i++) {
      const m = (lo + hi) / 2, pv = m === 0 ? emi * n : (emi * (1 - Math.pow(1 + m, -n))) / m;
      if (pv > bal) lo = m; else hi = m;
    }
    return lo * p * 100;
  }
  if (l.interest_type === "compound") return (Math.pow(1 + periodicRate(l, "yearly"), 1) - 1) * 100;
  return r * 100;
}

export interface PayoffLoan { id: string; title: string; balance: number; ratePct: number; emi: number }
export interface PayoffResult { ok: boolean; months: number; interest: number; order: { id: string; title: string; month: number }[] }

/**
 * Pays every EMI, then puts any extra on one loan at a time. When a loan closes its EMI rolls into the extra.
 * avalanche = costliest rate first, snowball = smallest balance first, none = EMIs only.
 */
export function simulatePayoff(loans: PayoffLoan[], extra: number, strategy: "avalanche" | "snowball" | "none"): PayoffResult {
  const ls = loans.map((l) => ({ ...l }));
  const order: PayoffResult["order"] = [];
  let interest = 0, month = 0;
  while (ls.some((l) => l.balance > 0)) {
    if (++month > 1200) return { ok: false, months: 0, interest: 0, order };
    let pool = extra;
    for (const l of ls) {
      if (l.balance <= 0) { if (strategy !== "none") pool += l.emi; continue; }
      const i = round2((l.balance * l.ratePct) / 1200);
      interest += i;
      const pay = l.balance + i <= l.emi * 1.01 ? l.balance + i : l.emi;
      l.balance = round2(l.balance + i - pay);
      if (strategy !== "none") pool += Math.max(0, l.emi - pay);
    }
    if (strategy !== "none") {
      const targets = ls.filter((l) => l.balance > 0).sort(strategy === "avalanche"
        ? (a, b) => b.ratePct - a.ratePct || a.balance - b.balance : (a, b) => a.balance - b.balance || b.ratePct - a.ratePct);
      for (const l of targets) { const x = Math.min(pool, l.balance); l.balance = round2(l.balance - x); pool -= x; if (pool <= 0) break; }
    }
    for (const l of ls) if (l.balance <= 0 && !order.some((o) => o.id === l.id)) order.push({ id: l.id, title: l.title, month });
  }
  return { ok: true, months: month, interest: round2(interest), order };
}
export const monthsFrom = (d: ISODate, n: number) => addMonths(d, n);
