import "server-only";
import { buildAlerts } from "@/lib/alerts";
import { addDays, addMonths, monthStart, todayIST, type ISODate } from "@/lib/finance/dates";
import { loanState } from "@/lib/finance/loan";
import { round2, sum } from "@/lib/finance/money";
import type {
  Category,
  Finance,
  Fund,
  KhataEntry,
  Loan,
  Party,
  PaymentMethod,
  Repayment,
  RollupRow,
  Scope,
  Txn,
  TxnType,
} from "@/lib/finance/types";

export const PREVIEW_USER = { uid: "00000000-0000-4000-8000-000000000000", username: "preview" };

const READ_ONLY = {
  code: "P0001",
  message:
    "This is a preview with sample data, so nothing is saved. Connect Supabase to save changes.",
};

const INFLOW = new Set<TxnType>([
  "income",
  "borrow",
  "principal_in",
  "saving_out",
  "asset_sell",
  "khata_in",
]);

type Row = Record<string, unknown>;

const EXPENSE: [string, string, boolean, string?][] = [
  ["Food & Groceries", "shopping-basket", true],
  ["Shopping", "shopping-bag", false],
  ["House Rent", "home", true],
  ["Electricity & Bills", "zap", true],
  ["Transportation", "bus", true],
  ["Fuel", "fuel", true],
  ["Medical", "heart-pulse", true],
  ["Education", "graduation-cap", true],
  ["Entertainment", "clapperboard", false],
  ["Travel", "plane", false],
  ["Mobile & Internet", "smartphone", true],
  ["EMI / Loans", "landmark", true, "emi_loans"],
  ["Personal Care", "sparkles", false],
  ["Online Subscriptions", "tv", false],
  ["Household Expenses", "sofa", true],
  ["Other", "circle", false],
];

const INCOME: typeof EXPENSE = [
  ["Salary", "briefcase", false],
  ["Freelancing", "laptop", false],
  ["Business", "store", false],
  ["Investments", "trending-up", false],
  ["Interest Received", "percent", false, "interest_received"],
  ["Other Income", "circle", false],
];

function rollup(txns: Txn[], from: ISODate | null, to: ISODate | null, grain: string): RollupRow[] {
  const out = new Map<string, RollupRow>();
  for (const t of txns) {
    if ((from && t.txn_date < from) || (to && t.txn_date > to)) continue;
    const d = grain === "day" ? t.txn_date : monthStart(t.txn_date);
    const k = [d, t.type, t.category_id, t.scope, t.family_member_id, !!t.loan_id].join("|");
    const r = out.get(k) ?? {
      d,
      type: t.type,
      cat: t.category_id,
      scope: t.scope,
      member: t.family_member_id,
      loan: !!t.loan_id,
      total: 0,
      n: 0,
    };
    r.total = round2(r.total + t.amount);
    r.n++;
    out.set(k, r);
  }

  return [...out.values()].sort((a, b) => a.d.localeCompare(b.d));
}

function build(today: ISODate) {
  let n = 0;
  const { uid } = PREVIEW_USER;
  const id = () => `00000000-0000-4000-8000-${(++n).toString(16).padStart(12, "0")}`;
  const m0 = monthStart(today);
  const at = (months: number, day: number) => addDays(addMonths(m0, months), day - 1);
  const stamp = (d: ISODate) => `${d}T06:00:00.000Z`;
  const cat =
    (kind: Category["kind"]) =>
    ([name, icon, is_essential, key]: (typeof EXPENSE)[number]): Category => ({
      id: id(),
      name,
      kind,
      icon,
      is_essential,
      system_key: key ?? null,
      is_default: true,
    });
  const categories = [...EXPENSE.map(cat("expense")), ...INCOME.map(cat("income"))].sort(
    (a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name),
  );
  const c = (name: string) => categories.find((x) => x.name === name)!.id;
  const members = [
    ["Aarav", "Son"],
    ["Meera", "Spouse"],
    ["Papa", "Father"],
  ].map(([name, relation]) => ({ id: id(), name, relation }));
  const who = (name: string) => members.find((x) => x.name === name)!.id;

  const txns: Txn[] = [];
  const add = (
    txn_date: ISODate,
    title: string,
    type: TxnType,
    amount: number,
    x: Partial<Txn> = {},
  ) => {
    if (amount > 0 && txn_date <= today)
      txns.push({
        id: id(),
        user_id: uid,
        created_by: uid,
        title,
        amount,
        type,
        cash_effect: INFLOW.has(type) ? amount : -amount,
        category_id: null,
        txn_date,
        payment_method: "UPI",
        scope: "personal",
        family_member_id: null,
        person: "",
        notes: "",
        is_private: false,
        attachment_path: null,
        attachment_name: null,
        loan_id: null,
        repayment_id: null,
        goal_id: null,
        asset_id: null,
        liability_id: null,
        txn_time: null,
        party_id: null,
        fund_id: null,
        khata_id: null,
        created_at: stamp(txn_date),
        ...x,
      });
  };
  for (let i = 8; i >= 0; i--) {
    const w = [0, 3, -2, 5, 1, -4, 2, 4, 6][i];
    const put = (
      day: number,
      title: string,
      type: "income" | "expense",
      category: string,
      amount: number,
      payment_method: PaymentMethod = "UPI",
      scope: Scope = "personal",
      member?: string,
    ) =>
      add(at(-i, day), title, type, amount, {
        category_id: c(category),
        payment_method,
        scope,
        family_member_id: member ? who(member) : null,
      });
    put(1, "Monthly salary", "income", "Salary", 78000, "Bank Transfer");
    if (i % 2) put(12, "Website project", "income", "Freelancing", 9000 + w * 500, "Bank Transfer");
    put(3, "Meera tuition classes", "income", "Other Income", 12000, "UPI", "family", "Meera");
    put(2, "House rent", "expense", "House Rent", 16000, "Bank Transfer", "family");
    for (const [day, amount] of [
      [4, 2450],
      [11, 2180],
      [18, 2640],
      [25, 1990],
    ])
      put(day, "Groceries", "expense", "Food & Groceries", amount + w * 60, "UPI", "family");

    put(6, "Electricity bill", "expense", "Electricity & Bills", 1850 + w * 110, "UPI", "family");
    put(7, "Fibre and mobile", "expense", "Mobile & Internet", 1298, "UPI", "family");
    put(8, "Petrol", "expense", "Fuel", 1600 + w * 40, "Credit Card");
    put(21, "Petrol", "expense", "Fuel", 1450, "Credit Card");
    put(9, "School fees", "expense", "Education", 4200, "Bank Transfer", "family", "Aarav");
    put(
      13,
      "Clothes and shoes",
      "expense",
      "Shopping",
      3600 + w * 180,
      "Credit Card",
      i % 2 ? "personal" : "family",
      i % 2 ? undefined : "Meera",
    );

    put(15, "Movie and dinner", "expense", "Entertainment", 1900 + w * 70, "UPI", "family");
    put(5, "Streaming and cloud", "expense", "Online Subscriptions", 1147, "Credit Card");
    put(17, "Papa's medicines", "expense", "Medical", 1380, "Cash", "family", "Papa");
  }

  const loans: Loan[] = [];
  const repayments: Repayment[] = [];
  const loan = (
    x: Pick<Loan, "direction" | "title" | "counterparty" | "principal" | "start_date"> &
      Partial<Loan>,
    pays?: Partial<Repayment>[],
  ) => {
    const l: Loan = {
      id: id(),
      party_type: "bank",
      prior_principal_paid: 0,
      affects_cash: true,
      interest_rate: null,
      rate_period: "yearly",
      interest_type: "none",
      interest_method: "reducing",
      interest_frequency: "monthly",
      interest_custom_days: null,
      repayment_frequency: "flexible",
      emi_amount: null,
      first_due_date: null,
      end_date: null,
      custom_schedule: [],
      processing_fee: 0,
      additional_charges: 0,
      prepayment_charge_pct: null,
      late_fee: null,
      purpose: "",
      payment_method: "Bank Transfer",
      scope: "personal",
      family_member_id: null,
      notes: "",
      status: "active",
      created_at: stamp(x.start_date),
      ...x,
    };
    const given = l.direction === "given";
    const link = {
      loan_id: l.id,
      person: l.counterparty,
      is_private: true,
      payment_method: l.payment_method,
    };
    add(
      l.start_date,
      `${given ? "Lent" : "Borrowed"}: ${l.title}`,
      given ? "lend" : "borrow",
      l.principal,
      link,
    );

    if (!given)
      add(l.start_date, `Loan fees: ${l.title}`, "expense", l.processing_fee, {
        ...link,
        category_id: c("EMI / Loans"),
      });

    const list =
      pays ??
      loanState(l, [], today)
        .rows.filter((r) => r.date <= today)
        .map((r) => ({
          amount: r.amount,
          principal_component: r.principal,
          interest_component: r.interest,
          paid_on: r.date,
        }));
    for (const p of list) {
      const r: Repayment = {
        id: id(),
        loan_id: l.id,
        kind: "regular",
        amount: 0,
        principal_component: 0,
        interest_component: 0,
        charges_component: 0,
        paid_on: today,
        payment_method: "Bank Transfer",
        notes: "",
        receipt_no: repayments.length + 1,
        created_at: stamp(p.paid_on ?? today),
        ...p,
      };
      const own = { ...link, repayment_id: r.id, payment_method: r.payment_method };
      add(
        r.paid_on,
        `Principal: ${l.title}`,
        given ? "principal_in" : "principal_out",
        r.principal_component,
        own,
      );

      add(r.paid_on, `Interest: ${l.title}`, given ? "income" : "expense", r.interest_component, {
        ...own,
        category_id: c(given ? "Interest Received" : "EMI / Loans"),
      });

      repayments.push(r);
      l.status = "partially_repaid";
    }

    loans.push(l);
  };
  loan({
    direction: "taken",
    title: "Bike loan",
    counterparty: "City Bank",
    principal: 90000,
    interest_rate: 10.5,
    interest_type: "simple",
    repayment_frequency: "monthly",
    start_date: at(-8, 5),
    end_date: at(16, 5),
    processing_fee: 900,
    prepayment_charge_pct: 2,
  });

  loan({
    direction: "taken",
    title: "Personal loan",
    counterparty: "QuickFin",
    party_type: "institution",
    principal: 120000,
    interest_rate: 18,
    interest_type: "simple",
    repayment_frequency: "monthly",
    start_date: at(-6, 10),
    end_date: at(18, 10),
    processing_fee: 2400,
    late_fee: 500,
  });

  loan(
    {
      direction: "given",
      title: "Loan to Rohit",
      counterparty: "Rohit",
      party_type: "person",
      principal: 25000,
      start_date: addMonths(today, -4),
      end_date: addDays(today, 20),
    },
    [
      {
        amount: 10000,
        principal_component: 10000,
        paid_on: addMonths(today, -1),
        payment_method: "UPI",
      },
    ],
  );

  loan(
    {
      direction: "given",
      title: "Shop deposit for cousin",
      counterparty: "Vikas",
      party_type: "person",
      principal: 8000,
      start_date: addMonths(today, -5),
      end_date: addDays(today, -12),
    },
    [],
  );

  loans.sort((a, b) => b.start_date.localeCompare(a.start_date));
  repayments.sort((a, b) => b.paid_on.localeCompare(a.paid_on) || b.receipt_no - a.receipt_no);

  const parties: Party[] = [
    ["Imran", "9876500011"],
    ["Rohit", "9876500012"],
    ["Sharma Kirana", ""],
    ["Vikas", "9876500013"],
    ["Neha", ""],
    ["Papa", ""],
  ].map(([name, phone]) => ({ id: id(), name, phone, notes: "", in_khata: name !== "Papa" }));
  const khata: KhataEntry[] = [];
  const pid = (name: string) => parties.find((p) => p.name === name)!.id;
  const kh = (
    name: string,
    direction: "gave" | "got",
    amount: number,
    ago: number,
    notes: string,
    x: Partial<KhataEntry> = {},
  ) => {
    const e: KhataEntry = {
      id: id(),
      party_id: pid(name),
      direction,
      amount,
      mode: "cash",
      category_id: null,
      payment_method: "UPI",
      entry_date: addDays(today, -ago),
      entry_time: "17:30:00",
      due_date: null,
      notes,
      attachment_path: null,
      attachment_name: null,
      fund_id: null,
      created_at: stamp(addDays(today, -ago)),
      ...x,
    };
    const own = {
      khata_id: e.id,
      party_id: e.party_id,
      person: name,
      txn_time: e.entry_time,
      payment_method: e.payment_method,
      is_private: true,
      notes,
    };
    khata.push(e);
    add(
      e.entry_date,
      `${direction === "gave" ? "Gave to" : "Got from"} ${name}`,
      direction === "gave" ? "khata_out" : "khata_in",
      amount,
      own,
    );

    if (e.mode === "credit")
      add(
        e.entry_date,
        `On credit ${direction === "gave" ? "to" : "from"} ${name}`,
        direction === "gave" ? "income" : "expense",
        amount,
        { ...own, category_id: e.category_id },
      );
  };
  kh("Imran", "gave", 6000, 24, "Bike repair", { due_date: addDays(today, -5) });
  kh("Imran", "got", 2500, 9, "Part payment");
  kh("Neha", "gave", 1800, 3, "Concert tickets", { due_date: today });
  kh("Sharma Kirana", "got", 1240, 6, "Monthly ration", {
    mode: "credit",
    category_id: c("Food & Groceries"),
    due_date: addDays(today, 4),
  });

  khata.sort((a, b) => a.entry_date.localeCompare(b.entry_date));
  const fund: Fund = {
    id: id(),
    name: "Papa - Fund",
    notes: "",
    is_closed: false,
    received: 0,
    spent: 0,
    entries: 0,
    created_at: stamp(at(0, 1)),
  };
  add(addDays(today, -12), "From Papa", "income", 15000, {
    fund_id: fund.id,
    person: "Papa",
    party_id: pid("Papa"),
    category_id: c("Other Income"),
    txn_time: "10:15:00",
  });

  add(addDays(today, -8), "Shoes", "expense", 2400, {
    fund_id: fund.id,
    category_id: c("Shopping"),
    txn_time: "18:40:00",
  });

  add(addDays(today, -2), "Course books", "expense", 3150, {
    fund_id: fund.id,
    category_id: c("Education"),
    payment_method: "Debit Card",
    txn_time: "12:05:00",
  });

  const inFund = txns.filter((t) => t.fund_id === fund.id);
  fund.entries = inFund.length;
  fund.received = sum(inFund.filter((t) => t.cash_effect > 0).map((t) => t.amount));
  fund.spent = sum(inFund.filter((t) => t.cash_effect < 0).map((t) => t.amount));

  const goal = (
    name: string,
    kind: string,
    target_amount: number,
    monthly_contribution: number,
    initial_amount: number,
    months: number,
    target: number,
  ) => {
    const g = {
      id: id(),
      name,
      kind,
      target_amount,
      initial_amount,
      started_on: addMonths(m0, -months),
      target_date: addMonths(m0, target),
      monthly_contribution,
      scope: "personal" as Scope,
      description: "",
      is_archived: false,
    };
    for (let i = months; i >= 0; i--)
      add(at(-i, 2), `Saved to ${name}`, "saving_in", monthly_contribution, {
        goal_id: g.id,
        payment_method: "Bank Transfer",
        is_private: true,
      });

    return {
      ...g,
      saved: initial_amount + sum(txns.filter((t) => t.goal_id === g.id).map((t) => t.amount)),
    };
  };
  const goals = [
    goal("Emergency fund", "emergency_fund", 150000, 7000, 0, 7, 14),
    goal("New laptop", "laptop", 65000, 4000, 5000, 4, 8),
  ];

  const f: Finance = {
    today,
    categories,
    members,
    parties,
    khata,
    funds: [fund],
    loans,
    repayments,
    goals,
    snapshots: [],
    settings: {
      opening_balance: 85000,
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
      derived_at: new Date().toISOString(),
    },
    budgets: (
      [
        [null, 52000],
        ["Food & Groceries", 10000],
        ["Shopping", 4500],
        ["Entertainment", 2000],
        ["Fuel", 3500],
      ] as const
    ).map(([name, amount]) => ({
      id: id(),
      month: addMonths(m0, -2),
      scope: "all",
      category_id: name && c(name),
      amount,
      repeats: true,
    })),
    assets: [
      {
        id: id(),
        name: "Fixed deposit",
        kind: "bank_savings",
        value: 75000,
        as_of: addMonths(m0, -8),
        notes: "",
      },
      {
        id: id(),
        name: "Gold coins",
        kind: "gold",
        value: 42000,
        as_of: addMonths(m0, -8),
        notes: "",
      },
    ],
    liabilities: [
      {
        id: id(),
        name: "Old credit card dues",
        kind: "credit_card",
        amount: 6500,
        as_of: addMonths(m0, -2),
        notes: "",
      },
    ],
    scheduled: [
      {
        id: id(),
        title: "House rent",
        amount: 16000,
        type: "expense",
        category_id: c("House Rent"),
        payment_method: "Bank Transfer",
        scope: "family",
        family_member_id: null,
        frequency: "monthly",
        next_date: at(1, 2),
        is_active: true,
      },
      {
        id: id(),
        title: "Streaming and cloud",
        amount: 1147,
        type: "expense",
        category_id: c("Online Subscriptions"),
        payment_method: "Credit Card",
        scope: "personal",
        family_member_id: null,
        frequency: "monthly",
        next_date: at(1, 5),
        is_active: true,
      },
    ],
    rollup: rollup(txns, null, null, "month"),
  };
  const own = (rows: object[]) => rows.map((r): Row => ({ user_id: uid, ...r }));
  const tables: Record<string, Row[]> = {
    profiles: [
      {
        id: uid,
        username: PREVIEW_USER.username,
        display_name: "Preview",
        created_at: stamp(at(-8, 1)),
      },
    ],
    transactions: own(txns),
    categories: own(categories),
    family_members: own(members),
    loans: own(loans),
    loan_repayments: own(repayments),
    parties: own(parties),
    khata_entries: own(khata),
    funds: own([fund]),
    user_settings: own([f.settings]),
    notifications: own(
      buildAlerts(f).map((a) => ({
        id: id(),
        ...a,
        is_read: false,
        created_at: new Date().toISOString(),
      })),
    ),
  };

  return { f, txns, tables };
}

let cached: ReturnType<typeof build> | undefined;

const data = () => {
  const today = todayIST();
  return cached?.f.today === today ? cached : (cached = build(today));
};

type Params = Record<string, string | undefined>;

function matching(p: Params) {
  const { f, txns } = data();
  const q = (p.q ?? "").toLowerCase();
  const who = p.person?.toLowerCase();

  return txns
    .map((t) => {
      const k = f.categories.find((x) => x.id === t.category_id);

      return {
        ...t,
        category_name: k?.name ?? null,
        category_icon: k?.icon ?? null,
        member_name: f.members.find((m) => m.id === t.family_member_id)?.name ?? null,
        fund_name: f.funds.find((x) => x.id === t.fund_id)?.name ?? null,
      };
    })
    .filter(
      (t) =>
        (!p.from || t.txn_date >= p.from) &&
        (!p.to || t.txn_date <= p.to) &&
        (!p.type ||
          t.type === p.type ||
          (p.type === "transfer" && t.type !== "income" && t.type !== "expense")) &&
        (!p.category || t.category_id === p.category) &&
        (!p.method || t.payment_method === p.method) &&
        (!p.scope || t.scope === p.scope) &&
        (!p.member || t.family_member_id === p.member) &&
        (!p.fund || t.fund_id === p.fund) &&
        (!who || t.person.toLowerCase() === who || t.member_name?.toLowerCase() === who) &&
        (!p.min || t.amount >= +p.min) &&
        (!p.max || t.amount <= +p.max) &&
        (!q ||
          `${t.title} ${t.person} ${t.notes} ${t.category_name ?? ""}`.toLowerCase().includes(q)),
    );
}

function search(p: Params, limit: number, offset: number) {
  const hits = matching(p);
  const flip = p.dir === "asc" ? 1 : -1;
  hits.sort(
    (a, b) =>
      (p.sort === "amount"
        ? a.amount - b.amount
        : p.sort === "title"
          ? a.title.toLowerCase().localeCompare(b.title.toLowerCase())
          : a.txn_date.localeCompare(b.txn_date)) * flip ||
      b.txn_date.localeCompare(a.txn_date) ||
      (b.txn_time ?? "").localeCompare(a.txn_time ?? "") ||
      a.id.localeCompare(b.id),
  );

  const total = (type: TxnType) => sum(hits.filter((t) => t.type === type).map((t) => t.amount));

  return {
    rows: hits.slice(offset, offset + limit),
    count: hits.length,
    income: total("income"),
    expense: total("expense"),
    money_in: sum(hits.filter((t) => t.cash_effect > 0).map((t) => t.cash_effect)),
    money_out: sum(hits.filter((t) => t.cash_effect < 0).map((t) => -t.cash_effect)),
  };
}

class Query {
  private sorts: [string, number][] = [];
  private one = false;
  private write = false;
  private span: [number, number] = [0, Infinity];
  constructor(private rows: Row[]) {}
  select() {
    return this;
  }
  insert() {
    this.write = true;
    return this;
  }
  update() {
    return this.insert();
  }
  upsert() {
    return this.insert();
  }
  delete() {
    return this.insert();
  }
  private keep(ok: (r: Row) => boolean) {
    this.rows = this.rows.filter(ok);
    return this;
  }
  eq(k: string, v: unknown) {
    return this.keep((r) => r[k] === v);
  }
  gte(k: string, v: string) {
    return this.keep((r) => String(r[k]) >= v);
  }
  lte(k: string, v: string) {
    return this.keep((r) => String(r[k]) <= v);
  }
  in(k: string, v: unknown[]) {
    return this.keep((r) => v.includes(r[k]));
  }
  order(k: string, o?: { ascending?: boolean }) {
    this.sorts.push([k, o?.ascending === false ? -1 : 1]);
    return this;
  }
  limit(n: number) {
    this.span = [0, n];
    return this;
  }
  range(from: number, to: number) {
    this.span = [from, to + 1];
    return this;
  }
  single() {
    this.one = true;
    return this;
  }
  maybeSingle() {
    return this.single();
  }
  then<T>(
    done: (r: { data: unknown; error: typeof READ_ONLY | null; count: number | null }) => T,
    failed?: (e: unknown) => T,
  ) {
    const rows = [...this.rows].sort((a, b) => {
      for (const [k, s] of this.sorts) {
        const x = String(a[k]);
        const y = String(b[k]);
        if (x !== y) return x < y ? -s : s;
      }

      return 0;
    });

    return Promise.resolve(
      this.write
        ? { data: null, error: READ_ONLY, count: null }
        : {
            data: this.one ? (rows[0] ?? null) : rows.slice(...this.span),
            error: null,
            count: rows.length,
          },
    ).then(done, failed);
  }
}

const refuse = async () => ({ data: { user: null, session: null }, error: READ_ONLY });

export const previewDb = {
  from: (table: string) => new Query(data().tables[table] ?? []),
  rpc: async (
    name: string,
    a: {
      p_from?: string | null;
      p_to?: string | null;
      p_grain?: string;
      p?: Record<string, string>;
      p_limit?: number;
      p_offset?: number;
    } = {},
  ) => {
    const ok = (d: unknown) => ({ data: d, error: null });
    if (name === "finance_bundle") return ok(data().f);
    if (name === "ledger_rollup")
      return ok(rollup(data().txns, a.p_from ?? null, a.p_to ?? null, a.p_grain ?? "month"));

    if (name === "filtered_rollup")
      return ok(rollup(matching(a.p ?? {}), null, null, a.p_grain ?? "month"));

    if (name === "search_transactions")
      return ok(search(a.p ?? {}, a.p_limit ?? 25, a.p_offset ?? 0));

    if (name === "list_my_sessions") return ok([]);
    if (name === "hit_rate_limit") return ok(true);

    return { data: null, error: READ_ONLY };
  },
  auth: {
    signInWithPassword: refuse,
    signOut: async () => ({ error: null }),
    admin: { createUser: refuse, updateUserById: refuse, deleteUser: refuse },
  },
  storage: {
    from: () => ({
      upload: refuse,
      remove: refuse,
      list: refuse,
      createSignedUrl: async () => ({ data: null, error: READ_ONLY }),
    }),
  },
};
