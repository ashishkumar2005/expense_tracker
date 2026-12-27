import { describe, expect, it } from "vitest";
import { addMonths, diffDays, fyStart, weekStart, isDate, monthEnd } from "@/lib/finance/dates";
import { inr, inrShort, round2, sum } from "@/lib/finance/money";
import {
  accrueInterest,
  buildSchedule,
  emiFor,
  loanState,
  splitRepayment,
} from "@/lib/finance/loan";
import { effectiveRate, simulate, simulatePayoff } from "@/lib/finance/simulate";
import {
  budgetsFor,
  goalPlan,
  netWorthBreakdown,
  positionAt,
  upcoming,
} from "@/lib/finance/position";
import { healthAt } from "@/lib/finance/health";
import { advise } from "@/lib/finance/advisor";
import { buildAlerts } from "@/lib/alerts";
import {
  accountOf,
  dueLabel,
  khataSummary,
  reminders,
  reminderText,
  waNumber,
} from "@/lib/finance/khata";
import type { Finance, KhataEntry, Party, Loan, Repayment, RollupRow } from "@/lib/finance/types";

const loan = (o: Partial<Loan> = {}): Loan => ({
  id: "L",
  direction: "taken",
  title: "Loan",
  counterparty: "Bank",
  party_type: "bank",
  affects_cash: true,
  processing_fee: 0,
  additional_charges: 0,
  prepayment_charge_pct: null,
  late_fee: null,
  purpose: "",
  payment_method: "UPI",
  scope: "personal",
  family_member_id: null,
  notes: "",
  status: "active",
  created_at: "2026-01-01T00:00:00Z",
  principal: 500000,
  prior_principal_paid: 0,
  interest_rate: 12,
  rate_period: "yearly",
  interest_type: "simple",
  interest_method: "reducing",
  interest_frequency: "monthly",
  interest_custom_days: null,
  repayment_frequency: "monthly",
  emi_amount: null,
  start_date: "2026-01-10",
  first_due_date: null,
  end_date: "2028-01-10",
  custom_schedule: [],
  ...o,
});

const rep = (o: Partial<Repayment>): Repayment => ({
  id: "r",
  loan_id: "L",
  kind: "regular",
  amount: 0,
  principal_component: 0,
  interest_component: 0,
  charges_component: 0,
  paid_on: "2026-02-10",
  payment_method: "UPI",
  notes: "",
  receipt_no: 1,
  created_at: "",
  ...o,
});

describe("dates and money", () => {
  it("keeps month-end anchors", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-01-31", 2)).toBe("2026-03-31");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
    expect(monthEnd("2028-02-03")).toBe("2028-02-29");
  });

  it("handles weeks, financial years and validity", () => {
    expect(weekStart("2026-12-27")).toBe("2026-12-21");
    expect(fyStart("2026-03-31")).toBe("2025-04-01");
    expect(fyStart("2026-04-01")).toBe("2026-04-01");
    expect(isDate("2026-02-30")).toBe(false);
    expect(diffDays("2026-01-01", "2027-01-01")).toBe(365);
  });

  it("rounds and formats rupees the Indian way", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(-2.675)).toBe(-2.68);
    expect(sum([0.1, 0.2, 0.3])).toBe(0.6);
    expect(inr(1234567.5)).toBe("₹12,34,567.50");
    expect(inr(-500)).toBe("−₹500");
    expect(inrShort(250000)).toBe("₹2.5L");
  });
});

describe("loan schedules", () => {
  it("matches published EMI figures", () => {
    expect(emiFor(1000000, 0.085 / 12, 240)).toBeCloseTo(8678.23, 2);
    expect(emiFor(500000, 0.01, 24)).toBeCloseTo(23536.74, 2);
    expect(emiFor(120000, 0, 12)).toBe(10000);
    expect(emiFor(100000, 0.01, 12, true)).toBeCloseTo(9333.33, 2);
  });

  it("amortises to exactly zero and conserves principal", () => {
    const { rows, emi } = buildSchedule(loan());
    expect(emi).toBeCloseTo(23536.74, 2);
    expect(rows).toHaveLength(24);
    expect(rows[0]).toMatchObject({ date: "2026-02-10", interest: 5000, principal: 18536.74 });
    expect(rows.at(-1)!.balance).toBe(0);
    expect(sum(rows.map((r) => r.principal))).toBe(500000);
    expect(sum(rows.map((r) => r.interest))).toBeCloseTo(64881.7, 0);
  });

  it("reads 2% a month as 24% a year", () => {
    expect(buildSchedule(loan({ interest_rate: 2, rate_period: "monthly" })).rows[0].interest).toBe(
      10000,
    );
  });

  it("derives the tenure from an EMI", () => {
    const { rows } = buildSchedule(loan({ end_date: null, emi_amount: 50000 }));
    expect(rows).toHaveLength(11);
    expect(rows.at(-1)!.amount).toBeLessThanOrEqual(50000);
  });

  it("refuses an EMI that never clears the loan", () => {
    expect(buildSchedule(loan({ end_date: null, emi_amount: 5000 })).error).toMatch(/never close/);
    expect(buildSchedule(loan({ emi_amount: 4000 })).error).toMatch(/does not cover/);
  });

  it("allows interest-only loans with principal at the end", () => {
    const { rows } = buildSchedule(loan({ emi_amount: 5000 }));
    expect(rows[3]).toMatchObject({ principal: 0, interest: 5000 });
    expect(rows.at(-1)!.principal).toBe(500000);
  });

  it("shortens the loan after a prepayment", () => {
    const pre = rep({
      kind: "prepayment",
      amount: 100000,
      principal_component: 100000,
      paid_on: "2026-02-10",
    });
    const { rows } = buildSchedule(loan({ emi_amount: 23536.74 }), [pre]);
    expect(rows.length).toBeLessThan(24);
    expect(sum(rows.map((r) => r.principal))).toBe(400000);
  });

  it("handles one-time loans with simple and compound interest", () => {
    const t = {
      principal: 100000,
      interest_rate: 12,
      repayment_frequency: "one_time" as const,
      start_date: "2026-01-01",
      end_date: "2027-01-01",
    };
    expect(buildSchedule(loan(t)).rows[0]).toMatchObject({ amount: 112000, interest: 12000 });
    const c = buildSchedule(loan({ ...t, interest_type: "compound" })).rows[0];
    expect(c.interest).toBeGreaterThan(12670);
    expect(c.interest).toBeLessThan(12695);
    expect(
      buildSchedule(loan({ ...t, interest_type: "compound", interest_frequency: "yearly" })).rows[0]
        .interest,
    ).toBe(12000);
  });

  it("supports custom instalments and reports a shortfall", () => {
    const base = {
      principal: 30000,
      interest_type: "none" as const,
      repayment_frequency: "custom" as const,
      end_date: null,
    };
    expect(
      buildSchedule(
        loan({
          ...base,
          custom_schedule: [
            { date: "2026-05-01", amount: 10000 },
            { date: "2026-03-01", amount: 20000 },
          ],
        }),
      ).rows.map((r) => r.balance),
    ).toEqual([10000, 0]);

    expect(
      buildSchedule(loan({ ...base, custom_schedule: [{ date: "2026-05-01", amount: 10000 }] }))
        .error,
    ).toMatch(/20000/);
  });
});

describe("interest accrual", () => {
  const flex = {
    principal: 100000,
    interest_rate: 10,
    repayment_frequency: "flexible" as const,
    end_date: null,
    start_date: "2026-01-01",
  };
  it("charges on the reducing balance", () => {
    const pays = [
      rep({
        paid_on: "2026-07-02",
        amount: 54986.3,
        principal_component: 50000,
        interest_component: 4986.3,
      }),
    ];
    expect(accrueInterest(loan(flex), pays, "2026-07-02").due).toBeCloseTo(0, 1);
    expect(accrueInterest(loan(flex), pays, "2027-01-01").due).toBeCloseTo(
      (50000 * 0.1 * 183) / 365,
      1,
    );
  });

  it("charges flat loans on the original amount", () => {
    const pays = [rep({ paid_on: "2026-07-02", amount: 50000, principal_component: 50000 })];
    expect(accrueInterest(loan({ ...flex, interest_method: "flat" }), pays, "2027-01-01").due).toBe(
      10000,
    );
  });

  it("never invents interest for unknown or zero rates", () => {
    expect(accrueInterest(loan({ ...flex, interest_rate: null }), [], "2027-01-01")).toEqual({
      accrued: 0,
      due: 0,
    });

    expect(accrueInterest(loan({ ...flex, interest_type: "none" }), [], "2027-01-01").due).toBe(0);
  });
});

describe("loan state and repayment split", () => {
  it("splits an EMI and leaves the right balance", () => {
    const l = loan();
    const s = splitRepayment(l, [], 23536.74, "2026-02-10", "regular");
    expect(s).toMatchObject({ interest: 5000, principal: 18536.74, excess: 0 });
    const st = loanState(
      l,
      [rep({ amount: 23536.74, principal_component: 18536.74, interest_component: 5000 })],
      "2026-02-20",
    );
    expect(st).toMatchObject({
      outstanding: 481463.26,
      status: "partially_repaid",
      overdueCount: 0,
    });

    expect(st.next!.date).toBe("2026-03-10");
  });

  it("does not charge the next month's interest when an overdue EMI is paid", () => {
    const l = loan();
    expect(splitRepayment(l, [], 23536.74, "2026-02-20", "regular")).toMatchObject({
      interest: 5000,
      principal: 18536.74,
    });

    const rows = buildSchedule(l).rows;
    expect(
      splitRepayment(l, [], round2(rows[0].amount + rows[1].amount), "2026-03-20", "regular")
        .interest,
    ).toBe(round2(rows[0].interest + rows[1].interest));

    expect(splitRepayment(l, [], 3000, "2026-02-20", "regular")).toMatchObject({
      interest: 3000,
      principal: 0,
    });
  });

  it("closes on schedule despite leftover paise", () => {
    expect(
      simulate({
        balance: 93892.64,
        original: 120000,
        ratePct: 18,
        flat: false,
        emi: 5990.89,
        frequency: "monthly",
        from: "2026-12-10",
      }).months,
    ).toBe(18);
  });

  it("flags missed EMIs and partial payments", () => {
    const st = loanState(
      loan(),
      [rep({ amount: 10000, principal_component: 5000, interest_component: 5000 })],
      "2026-03-15",
    );
    expect(st).toMatchObject({ status: "overdue", overdueCount: 2 });
    expect(st.overdueAmount).toBeCloseTo(23536.74 * 2 - 10000, 2);
  });

  it("adds the prepayment charge", () => {
    expect(
      splitRepayment(loan({ prepayment_charge_pct: 2 }), [], 10200, "2026-02-01", "prepayment"),
    ).toMatchObject({ principal: 10000, charges: 200, interest: 0 });
  });

  it("reports money beyond the balance as excess", () => {
    const l = loan({ principal: 1000, interest_type: "none", repayment_frequency: "flexible" });
    expect(splitRepayment(l, [], 1500, "2026-02-01", "regular")).toMatchObject({
      principal: 1000,
      excess: 500,
    });
  });

  it("closes a fully repaid loan", () => {
    const st = loanState(
      loan(),
      [
        rep({
          kind: "prepayment",
          amount: 500000,
          principal_component: 500000,
          paid_on: "2026-01-20",
        }),
      ],
      "2026-06-01",
    );
    expect(st).toMatchObject({
      outstanding: 0,
      status: "fully_repaid",
      overdueCount: 0,
      monthlyObligation: 0,
    });
  });
});

describe("simulator", () => {
  const base = {
    balance: 500000,
    original: 500000,
    ratePct: 12,
    flat: false,
    emi: 23536.74,
    frequency: "monthly" as const,
    from: "2026-01-10",
  };
  it("agrees with the schedule", () => {
    const a = simulate(base);
    expect(a.interest).toBeCloseTo(
      sum(buildSchedule(loan({ emi_amount: 23536.74 })).rows.map((r) => r.interest)),
      0,
    );

    expect(a.closesOn!.slice(0, 7)).toMatch(/2028-0[12]/);
  });

  it("saves interest and time with extra money, after charges", () => {
    const a = simulate(base);
    const b = simulate({ ...base, extra: 3000 });
    const c = simulate({ ...base, oneTime: 100000, prepayPct: 2 });
    expect(b.interest).toBeLessThan(a.interest);
    expect(b.months).toBeLessThan(a.months);
    expect(c.charges).toBe(2000);
    expect(c.startBalance).toBe(400000);
    expect(simulate({ ...base, emi: 4000 }).ok).toBe(false);
  });

  it("orders avalanche by rate and snowball by balance", () => {
    const ls = [
      { id: "a", title: "Card", balance: 80000, ratePct: 36, emi: 4000 },
      { id: "b", title: "Phone", balance: 20000, ratePct: 10, emi: 1500 },
    ];
    const av = simulatePayoff(ls, 5000, "avalanche");
    const sn = simulatePayoff(ls, 5000, "snowball");
    const no = simulatePayoff(ls, 0, "none");
    expect(sn.order[0].id).toBe("b");
    expect(av.interest).toBeLessThanOrEqual(sn.interest);
    expect(sn.interest).toBeLessThan(no.interest);
  });

  it("shows the true cost of a flat rate", () => {
    const l = loan({ interest_method: "flat", principal: 100000 });
    const s = buildSchedule(l);
    expect(effectiveRate(l, s.emi, 24)).toBeGreaterThan(21);
    expect(effectiveRate(l, s.emi, 24)).toBeLessThan(22.5);
  });
});

const row = (
  d: string,
  type: RollupRow["type"],
  total: number,
  cat: string | null = null,
  o: Partial<RollupRow> = {},
): RollupRow => ({ d, type, cat, scope: "personal", member: null, loan: false, total, n: 1, ...o });

const cat = (
  id: string,
  name: string,
  ess: boolean,
  kind: "income" | "expense" = "expense",
  key: string | null = null,
) => ({ id, name, kind, icon: "circle", is_essential: ess, system_key: key, is_default: true });

const fin = (o: Partial<Finance> = {}): Finance => ({
  today: "2026-06-15",
  settings: {
    opening_balance: 10000,
    financial_year_start: 4,
    default_payment_method: "UPI",
    default_scope: "personal",
    emi_reminders: true,
    emi_reminder_days: 5,
    budget_alerts: true,
    savings_alerts: true,
    scheduled_alerts: true,
    health_alerts: true,
    ai_consent: false,
    dismissed: [],
    derived_at: null,
  },
  categories: [
    cat("food", "Food", true),
    cat("shop", "Shopping", false),
    cat("emi", "EMI / Loans", true, "expense", "emi_loans"),
    cat("sal", "Salary", false, "income"),
  ],
  members: [],
  parties: [],
  khata: [],
  funds: [],
  loans: [],
  repayments: [],
  goals: [],
  budgets: [],
  assets: [],
  liabilities: [],
  scheduled: [],
  snapshots: [],
  rollup: [],
  ...o,
});

describe("position: no double counting", () => {
  it("treats savings transfers, lending and borrowing as moves, not wealth", () => {
    const before = positionAt(fin({ rollup: [row("2026-06-01", "income", 50000, "sal")] }));
    const after = positionAt(
      fin({
        rollup: [
          row("2026-06-01", "income", 50000, "sal"),
          row("2026-06-01", "saving_in", 8000),
          row("2026-06-01", "lend", 5000, null, { loan: true }),
          row("2026-06-01", "borrow", 20000, null, { loan: true }),
        ],
        goals: [
          {
            id: "g",
            name: "G",
            kind: "personal",
            target_amount: 100000,
            initial_amount: 0,
            started_on: "2026-06-01",
            target_date: null,
            monthly_contribution: 0,
            scope: "personal",
            description: "",
            is_archived: false,
            saved: 8000,
          },
        ],
        loans: [
          loan({ id: "a", direction: "given", principal: 5000, start_date: "2026-06-02" }),
          loan({ id: "b", principal: 20000, start_date: "2026-06-02" }),
        ],
      }),
    );
    expect(before.netWorth).toBe(60000);
    expect(after).toMatchObject({
      cash: 67000,
      savings: 8000,
      receivable: 5000,
      payable: 20000,
      netWorth: 60000,
    });
  });

  it("breakdown totals equal the position", () => {
    const f = fin({
      assets: [
        { id: "1", name: "Gold", kind: "gold", value: 40000, as_of: "2026-01-01", notes: "" },
      ],
      liabilities: [
        {
          id: "1",
          name: "Card",
          kind: "credit_card",
          amount: 7000,
          as_of: "2026-01-01",
          notes: "",
        },
      ],
      loans: [loan({ principal: 20000 })],
    });
    const b = netWorthBreakdown(f);
    expect(sum(b.assets.map((x) => x.value))).toBe(b.position.assets);
    expect(sum(b.liabilities.map((x) => x.value))).toBe(b.position.liabilities);
  });
});

const P = (id: string, name: string): Party => ({ id, name, phone: "", notes: "", in_khata: true });

const K = (
  party_id: string,
  direction: "gave" | "got",
  amount: number,
  entry_date: string,
  o: Partial<KhataEntry> = {},
): KhataEntry => ({
  id: Math.random().toString(36),
  party_id,
  direction,
  amount,
  mode: "cash",
  category_id: null,
  payment_method: "UPI",
  entry_date,
  entry_time: null,
  due_date: null,
  notes: "",
  attachment_path: null,
  attachment_name: null,
  fund_id: null,
  created_at: entry_date,
  ...o,
});

describe("khata book", () => {
  const parties = [P("a", "Amit"), P("b", "Bela")];
  const khata = [
    K("a", "gave", 5000, "2026-05-01", { due_date: "2026-06-10" }),
    K("a", "gave", 2000, "2026-06-01", { due_date: "2026-06-20", category_id: "food" }),
    K("a", "got", 3000, "2026-06-05"),
    K("b", "got", 900, "2026-06-15", { due_date: "2026-06-15", payment_method: "Cash" }),
  ];
  const f = fin({ parties, khata });
  it("keeps a running balance and settles the oldest dues first", () => {
    const a = accountOf(f, parties[0]);
    expect(a.lines.map((l) => l.balance)).toEqual([5000, 7000, 4000]);
    expect(a.pieces.map((p) => p.left)).toEqual([2000, 2000]);
    expect(a).toMatchObject({ balance: 4000, overdue: 2000, settled: false });
  });

  it("totals who owes whom, and what is late", () => {
    expect(khataSummary(f, {})).toMatchObject({
      get: 4000,
      give: 900,
      net: 3100,
      overdue: 2000,
      overduePeople: 1,
    });
  });

  it("filters by period, person, category and payment mode", () => {
    expect(khataSummary(f, { from: "2026-06-01", to: "2026-06-30" })).toMatchObject({
      get: 2000,
      give: 900,
      overdue: 0,
      gave: 2000,
      got: 3900,
    });

    expect(khataSummary(f, { person: "bela" })).toMatchObject({ get: 0, give: 900 });
    expect(khataSummary(f, { category: "food" }).get).toBe(2000);
    expect(khataSummary(f, { method: "Cash" })).toMatchObject({ get: 0, give: 900 });
  });

  it("groups reminders into overdue, today and the next seven days", () => {
    const r = reminders(khataSummary(f, {}).pieces, f.today);
    expect([r.overdue.length, r.today.length, r.upcoming.length]).toEqual([1, 1, 1]);
    expect(r.overdue[0]).toMatchObject({ amount: 2000, days: -5 });
    expect(dueLabel(-5)).toBe("5 days overdue");
  });

  it("marks a zero balance as settled and keeps its history", () => {
    const a = accountOf(
      fin({ parties, khata: [...khata, K("a", "got", 4000, "2026-06-14")] }),
      parties[0],
    );
    expect(a).toMatchObject({ balance: 0, settled: true, overdue: 0 });
    expect(a.lines).toHaveLength(4);
  });

  it("turns an overpayment into money you owe back", () => {
    const a = accountOf(
      fin({
        parties,
        khata: [K("a", "gave", 100, "2026-06-01"), K("a", "got", 150, "2026-06-02")],
      }),
      parties[0],
    );
    expect(a.balance).toBe(-50);
    expect(a.pieces).toMatchObject([{ side: "give", left: 50 }]);
  });

  it("shows a loan with the same person once, and leaves bank loans out", () => {
    const l = loan({
      id: "x",
      direction: "given",
      counterparty: "Amit",
      party_type: "person",
      principal: 10000,
      interest_type: "none",
      repayment_frequency: "one_time",
      start_date: "2026-04-01",
      end_date: "2026-06-01",
    });
    const g = fin({
      parties: [...parties, { ...P("c", "Bank"), in_khata: false }],
      khata,
      loans: [l, loan({ id: "y" })],
      repayments: [
        rep({ loan_id: "x", amount: 4000, principal_component: 4000, paid_on: "2026-05-01" }),
      ],
    });
    const s = khataSummary(g, {});
    expect(s.accounts).toHaveLength(2);
    expect(s).toMatchObject({ get: 10000, give: 900, overdue: 8000 });
    expect(positionAt(g).receivable).toBe(10000);
  });

  it("feeds net worth, the calendar and alerts", () => {
    const g = fin({
      parties,
      khata,
      rollup: [row("2026-06-01", "khata_out", 7000), row("2026-06-01", "khata_in", 3900)],
    });
    expect(positionAt(g)).toMatchObject({
      cash: 6900,
      receivable: 4000,
      payable: 900,
      netWorth: 10000,
    });

    expect(upcoming(g, "2026-06-01", "2026-06-30").map((u) => [u.date, u.amount])).toEqual([
      ["2026-06-10", 2000],
      ["2026-06-15", 900],
      ["2026-06-20", 2000],
    ]);

    expect(
      buildAlerts(g)
        .filter((a) => a.dedupe_key.startsWith("khata"))
        .map((a) => a.kind),
    ).toEqual(["overdue", "loan", "loan"]);
  });

  it("prepares WhatsApp numbers and messages", () => {
    expect([
      waNumber("98765 43210"),
      waNumber("+91 98765-43210"),
      waNumber("098765 43210"),
      waNumber(""),
    ]).toEqual(["919876543210", "919876543210", "919876543210", ""]);

    expect(reminderText("Amit", "₹2,000", "10 Jun 2026", true, "Asha")).toBe(
      "Hi Amit, a reminder that ₹2,000 is pending and was due on 10 Jun 2026. Please pay when you can. Thank you, Asha.",
    );
  });
});

describe("budgets, goals and upcoming payments", () => {
  it("repeats budgets until replaced", () => {
    const f = fin({
      rollup: [
        row("2026-06-01", "expense", 900, "food"),
        row("2026-06-01", "expense", 100, "food", { scope: "family" }),
      ],
      budgets: [
        {
          id: "1",
          month: "2026-04-01",
          scope: "all",
          category_id: "food",
          amount: 2000,
          repeats: true,
        },
        {
          id: "2",
          month: "2026-06-01",
          scope: "all",
          category_id: "food",
          amount: 1000,
          repeats: true,
        },
        {
          id: "3",
          month: "2026-05-01",
          scope: "all",
          category_id: null,
          amount: 500,
          repeats: false,
        },
        {
          id: "4",
          month: "2026-05-01",
          scope: "family",
          category_id: null,
          amount: 400,
          repeats: true,
        },
      ],
    });
    const b = budgetsFor(f, "2026-06-01");
    expect(b.map((x) => [x.id, x.spent, x.used])).toEqual([
      ["4", 100, 0.25],
      ["2", 1000, 1],
    ]);
  });

  it("works out the monthly saving a goal needs", () => {
    const g = {
      id: "g",
      name: "Laptop",
      kind: "laptop",
      target_amount: 60000,
      initial_amount: 0,
      started_on: "2026-01-01",
      target_date: "2026-12-15",
      monthly_contribution: 5000,
      scope: "personal" as const,
      description: "",
      is_archived: false,
      saved: 12000,
    };
    expect(goalPlan(g, "2026-06-15")).toMatchObject({
      left: 48000,
      months: 6,
      needed: 8000,
      onTrack: false,
    });
  });

  it("lists instalments due in a window", () => {
    expect(
      upcoming(fin({ loans: [loan()] }), "2026-06-15", "2026-07-31").map((u) => u.date),
    ).toEqual(["2026-07-10"]);
  });
});

describe("health score", () => {
  const months = ["2026-03-01", "2026-04-01", "2026-05-01"];
  const steady = months.flatMap((m) => [
    row(m, "income", 100000, "sal"),
    row(m, "expense", 50000, "food"),
    row(m, "expense", 10000, "shop"),
  ]);
  it("does not score an empty account", () => {
    const h = healthAt(fin());
    expect(h.score).toBeNull();
    expect(h.areas.every((a) => a.score === null)).toBe(true);
  });

  it("rates a steady debt-free saver highly and skips missing areas", () => {
    const h = healthAt(fin({ rollup: steady }));
    expect(h.basis).toMatchObject({ income: 100000, expense: 60000, net: 40000 });
    expect(h.score).toBeGreaterThanOrEqual(85);
    expect(h.missing).toEqual(["Payment history", "Emergency fund"]);
  });

  it("falls with heavy, overdue debt", () => {
    const h = healthAt(
      fin({
        rollup: steady,
        loans: [loan({ principal: 1500000, end_date: "2029-01-10" })],
        repayments: [
          rep({ amount: 49821.46, principal_component: 34821.46, interest_component: 15000 }),
        ],
      }),
    );
    const s = Object.fromEntries(h.areas.map((a) => [a.key, a.score]));
    expect(s.emi).toBeLessThan(30);
    expect(s.payments).toBeLessThan(40);
    expect(h.score!).toBeLessThan(70);
  });
});

describe("advisor", () => {
  const roll = ["2026-03-01", "2026-04-01"]
    .flatMap((m) => [
      row(m, "income", 60000, "sal"),
      row(m, "expense", 15000, "food"),
      row(m, "expense", 5000, "shop"),
    ])
    .concat([
      row("2026-05-01", "income", 60000, "sal"),
      row("2026-05-01", "expense", 15000, "food"),
      row("2026-05-01", "expense", 9000, "shop"),
    ]);
  const card = loan({
    id: "card",
    title: "Card loan",
    principal: 60000,
    interest_rate: 30,
    emi_amount: 5000,
    end_date: null,
    start_date: "2026-06-01",
  });
  const bike = loan({
    id: "bike",
    title: "Bike loan",
    principal: 20000,
    interest_rate: 9,
    emi_amount: 2000,
    end_date: null,
    start_date: "2026-06-01",
  });
  it("flags the category that rose, with matching arithmetic", () => {
    const t = advise(fin({ rollup: roll })).expenses;
    expect(t[0]).toMatchObject({
      category: "Shopping",
      current: 9000,
      previous: 5000,
      average: 5000,
      suggested: 5000,
      saving: 4000,
      priority: "High",
    });
  });

  it("ranks loans by each method and never spends more than the surplus", () => {
    const a = advise(fin({ rollup: roll, loans: [bike, card] }));
    expect(a.loans.avalanche[0].id).toBe("card");
    expect(a.loans.snowball[0].id).toBe("bike");
    expect(a.plan.emi).toBe(7000);
    expect(round2(a.plan.emergency + a.plan.debt + a.plan.goals + a.plan.buffer)).toBe(
      a.plan.surplus,
    );

    expect(a.loans.avalanche[0].extra).toBeLessThanOrEqual(a.plan.surplus);
    expect(a.loans.avalanche[0].interestSaved!).toBeGreaterThan(0);
  });

  it("puts overdue loans first and suggests no optional extra", () => {
    const late = loan({ ...bike, start_date: "2026-03-01" });
    const a = advise(fin({ rollup: roll, loans: [card, late] }));
    expect(a.loans.avalanche[0].id).toBe("bike");
    expect(a.loans.avalanche.every((t) => t.extra === 0)).toBe(true);
  });

  it("suggests no extra repayment without a surplus", () => {
    const a = advise(
      fin({
        rollup: roll.map((r) => (r.type === "income" ? { ...r, total: 20000 } : r)),
        loans: [card],
      }),
    );
    expect(a.plan.surplus).toBeLessThan(0);
    expect(a.loans.avalanche[0].extra).toBe(0);
  });
});
