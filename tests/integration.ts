// Uses the Supabase project in .env.local with three temporary accounts
import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { buildSchedule } from "../lib/finance/loan";
import { positionAt } from "../lib/finance/position";
import { todayIST, addDays, addMonths } from "../lib/finance/dates";
import type { Finance, Loan } from "../lib/finance/types";

const e = process.env;
const url = e.NEXT_PUBLIC_SUPABASE_URL!;
const anon = (e.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!;
const key = (e.SUPABASE_SERVICE_ROLE_KEY ?? e.SUPABASE_SECRET_KEY)!;
const o = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(url, key, o);
const today = todayIST();
let pass = 0;
let failed = 0;

const ok = (name: string, cond: unknown, extra?: unknown) => {
  if (cond) pass++;
  else {
    failed++;
    console.log("FAILED ", name, extra ?? "");
  }
};

const users: { id: string; db: SupabaseClient; name: string }[] = [];

async function user() {
  const name = "test_" + randomBytes(5).toString("hex");
  const password = randomBytes(12).toString("hex") + "A1";
  const email = `${name}@users.smartfinance.internal`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { username: name },
  });
  if (error) throw error;
  const db = createClient(url, anon, o);
  await db.auth.signInWithPassword({ email, password });
  const u = { id: data.user.id, db, name };
  users.push(u);

  return u;
}

const bundle = async (u: { db: SupabaseClient }) =>
  ({ ...(await u.db.rpc("finance_bundle")).data, today }) as Finance;

const cash = async (u: { db: SupabaseClient }) => positionAt(await bundle(u));

async function main() {
  const A = await user();
  const B = await user();
  const C = await user();
  const db = A.db;
  const f0 = await bundle(A);
  ok("22 default categories", f0.categories.length === 22, f0.categories.length);
  const cat = (n: string) => f0.categories.find((c) => c.name === n)!.id;
  const tx = (x: object) => ({
    user_id: A.id,
    created_by: A.id,
    txn_date: today,
    payment_method: "UPI",
    ...x,
  });
  await db.from("user_settings").update({ opening_balance: 10000 }).eq("user_id", A.id);
  ok(
    "income added",
    !(
      await db.from("transactions").insert([
        tx({ title: "Salary", type: "income", amount: 50000, category_id: cat("Salary") }),
        tx({
          title: "Food",
          type: "expense",
          amount: 1200.5,
          category_id: cat("Food & Groceries"),
        }),
      ])
    ).error,
  );

  let p = await cash(A);
  ok("cash = opening + income - expense", p.cash === 58799.5, p.cash);

  // validation
  const rid = randomUUID();
  const dup = tx({ title: "Once", type: "expense", amount: 10, request_id: rid });
  await db.from("transactions").insert(dup);
  ok(
    "same request cannot save twice",
    (await db.from("transactions").insert(dup)).error?.code === "23505",
  );

  await db.from("transactions").delete().eq("request_id", rid);
  ok(
    "negative amount refused",
    (await db.from("transactions").insert(tx({ title: "x", type: "expense", amount: -5 }))).error,
  );

  ok(
    "future date refused",
    (
      await db
        .from("transactions")
        .insert(tx({ title: "x", type: "expense", amount: 5, txn_date: addDays(today, 5) }))
    ).error,
  );

  ok(
    "income category on an expense refused",
    (
      await db
        .from("transactions")
        .insert(tx({ title: "x", type: "expense", amount: 5, category_id: cat("Salary") }))
    ).error,
  );

  // borrowing
  const terms = {
    direction: "taken",
    title: "Bike loan",
    counterparty: "Test Bank",
    party_type: "bank",
    principal: 60000,
    prior_principal_paid: 0,
    affects_cash: true,
    interest_rate: 12,
    rate_period: "yearly",
    interest_type: "simple",
    interest_method: "reducing",
    interest_frequency: "monthly",
    interest_custom_days: null,
    repayment_frequency: "monthly",
    emi_amount: null,
    start_date: addMonths(today, -2),
    first_due_date: null,
    end_date: addMonths(today, 10),
    custom_schedule: [],
    processing_fee: 500,
    additional_charges: 0,
    prepayment_charge_pct: null,
    late_fee: null,
    purpose: "",
    payment_method: "Bank Transfer",
    scope: "personal",
    family_member_id: null,
    notes: "",
  } as unknown as Loan;
  const before = await cash(A);
  const sched = buildSchedule(terms);
  const req = randomUUID();
  const sl = await db.rpc("save_loan", {
    p_id: null,
    p: { ...terms, request_id: req },
    p_schedule: sched.rows,
  });
  ok("loan saved", !sl.error, sl.error);
  const again = await db.rpc("save_loan", {
    p_id: null,
    p: { ...terms, request_id: req },
    p_schedule: sched.rows,
  });
  ok("double submit returns the same loan", again.data === sl.data);
  const loan = sl.data as string;
  p = await cash(A);
  ok(
    "borrowing is not income",
    p.cash === before.cash + 59500 && p.payable === 60000 && p.netWorth === before.netWorth - 500,
    p,
  );

  const { data: sr } = await db.from("loan_schedules").select("*").eq("loan_id", loan);
  ok("schedule stored", sr?.length === sched.rows.length);
  const f1 = await bundle(A);
  ok(
    "borrowed money absent from income",
    !f1.rollup.some((r) => r.type === "income" && r.total !== 50000),
  );

  // repayments
  const pay = (x: object) => ({
    kind: "regular",
    amount: 5331,
    principal_component: 4731,
    interest_component: 600,
    charges_component: 0,
    paid_on: today,
    payment_method: "UPI",
    notes: "",
    ...x,
  });
  const nw = p.netWorth;
  const r1 = await db.rpc("save_repayment", {
    p_loan: loan,
    p_id: null,
    p: pay({}),
    p_schedule: sched.rows,
  });
  ok("repayment saved", !r1.error, r1.error);
  p = await cash(A);
  ok("only interest lowers net worth", p.netWorth === nw - 600 && p.payable === 55269, p);
  const { data: led } = await db
    .from("transactions")
    .select("type,amount")
    .eq("repayment_id", r1.data);
  ok(
    "one principal and one interest entry",
    led?.length === 2 &&
      led.some((x) => x.type === "principal_out" && x.amount === 4731) &&
      led.some((x) => x.type === "expense" && x.amount === 600),
    led,
  );

  await db.rpc("save_repayment", {
    p_loan: loan,
    p_id: r1.data,
    p: pay({ amount: 6000, principal_component: 6000, interest_component: 0 }),
    p_schedule: sched.rows,
  });

  p = await cash(A);
  ok("edit recalculates and drops the interest entry", p.payable === 54000 && p.netWorth === nw, p);
  ok(
    "components must add up",
    (
      await db.rpc("save_repayment", {
        p_loan: loan,
        p_id: null,
        p: pay({ amount: 9999 }),
        p_schedule: [],
      })
    ).error,
  );

  ok(
    "overpayment refused",
    /more than the loan/.test(
      (
        await db.rpc("save_repayment", {
          p_loan: loan,
          p_id: null,
          p: pay({ amount: 60000, principal_component: 60000, interest_component: 0 }),
          p_schedule: [],
        })
      ).error?.message ?? "",
    ),
  );

  ok(
    "refused overpayment changed nothing",
    (await cash(A)).payable === 54000 &&
      (await db.from("loan_schedules").select("id").eq("loan_id", loan)).data?.length ===
        sched.rows.length,
  );

  await db.rpc("save_repayment", {
    p_loan: loan,
    p_id: null,
    p: pay({
      kind: "prepayment",
      amount: 54000,
      principal_component: 54000,
      interest_component: 0,
    }),
    p_schedule: [],
  });

  ok(
    "status becomes fully repaid",
    (await db.from("loans").select("status").eq("id", loan).single()).data?.status ===
      "fully_repaid",
  );

  await db.rpc("delete_repayment", { p_loan: loan, p_id: r1.data, p_schedule: sched.rows });
  p = await cash(A);
  ok(
    "delete restores balance and status",
    p.payable === 6000 &&
      (await db.from("loans").select("status").eq("id", loan).single()).data?.status ===
        "partially_repaid",
    p.payable,
  );

  const { data: lt } = await db.from("transactions").select("id").eq("loan_id", loan);
  await db.from("transactions").update({ amount: 1 }).eq("id", lt![0].id);
  await db.from("transactions").delete().eq("id", lt![0].id);
  ok("loan entries cannot be edited or deleted directly", (await cash(A)).cash === p.cash);
  ok(
    "loan entries cannot be forged",
    (
      await db
        .from("transactions")
        .insert(tx({ title: "x", type: "principal_out", amount: 5, loan_id: loan }))
    ).error,
  );

  await db.from("loans").delete().eq("id", loan);
  p = await cash(A);
  ok("deleting the loan restores cash", p.cash === 58799.5 && p.payable === 0, p);

  // lending
  await db
    .rpc("save_loan", {
      p_id: null,
      p: {
        ...terms,
        direction: "given",
        title: "To Amit",
        counterparty: "Amit",
        party_type: "person",
        principal: 5000,
        interest_type: "none",
        interest_rate: null,
        repayment_frequency: "flexible",
        processing_fee: 0,
      },
      p_schedule: [],
    })
    .then(async (r) => {
      p = await cash(A);
      ok(
        "lending moves cash to a receivable",
        p.cash === 53799.5 && p.receivable === 5000 && p.netWorth === 58799.5,
        p,
      );

      await db.rpc("save_repayment", {
        p_loan: r.data,
        p_id: null,
        p: pay({ amount: 2100, principal_component: 2000, interest_component: 100 }),
        p_schedule: [],
      });

      p = await cash(A);
      ok(
        "returned principal is not income, interest is",
        p.receivable === 3000 && p.netWorth === 58899.5,
        p,
      );
    });

  // savings, assets and debts
  const g = (
    await db
      .from("savings_goals")
      .insert({ user_id: A.id, name: "Emergency", kind: "emergency_fund", target_amount: 30000 })
      .select("id")
      .single()
  ).data!.id;
  const a0 = (await cash(A)).netWorth;
  await db
    .from("transactions")
    .insert(tx({ title: "save", type: "saving_in", amount: 8000, goal_id: g }));

  p = await cash(A);
  ok("saving does not change net worth", p.savings === 8000 && p.netWorth === a0, p);
  ok(
    "cannot withdraw more than saved",
    (
      await db
        .from("transactions")
        .insert(tx({ title: "w", type: "saving_out", amount: 8001, goal_id: g }))
    ).error,
  );

  ok(
    "closing returns money to cash",
    (await db.rpc("close_goal", { p_id: g })).data === "closed" &&
      (await cash(A)).savings === 0 &&
      (await cash(A)).netWorth === a0,
  );

  const as = (
    await db
      .from("assets")
      .insert({ user_id: A.id, name: "Gold", kind: "gold", value: 1000 })
      .select("id")
      .single()
  ).data!.id;
  const a1 = (await cash(A)).netWorth;
  const { data: buy } = await db
    .from("transactions")
    .insert(tx({ title: "b", type: "asset_buy", amount: 500, asset_id: as }))
    .select("id")
    .single();
  p = await cash(A);
  ok("buying an asset does not change net worth", p.manualAssets === 1500 && p.netWorth === a1, p);
  await db.from("transactions").delete().eq("id", buy!.id);
  ok(
    "undoing it restores both sides",
    (await cash(A)).manualAssets === 1000 && (await cash(A)).netWorth === a1,
  );

  ok(
    "cannot sell more than its value",
    (
      await db
        .from("transactions")
        .insert(tx({ title: "s", type: "asset_sell", amount: 5000, asset_id: as }))
    ).error,
  );

  const li = (
    await db
      .from("liabilities")
      .insert({ user_id: A.id, name: "Card", kind: "credit_card", amount: 700 })
      .select("id")
      .single()
  ).data!.id;
  const a2 = (await cash(A)).netWorth;
  await db
    .from("transactions")
    .insert(tx({ title: "p", type: "liability_pay", amount: 700, liability_id: li }));

  p = await cash(A);
  ok("paying a debt does not change net worth", p.manualLiabilities === 0 && p.netWorth === a2, p);
  const s = (
    await db
      .from("scheduled_transactions")
      .insert({
        user_id: A.id,
        title: "Rent",
        amount: 100,
        type: "expense",
        next_date: "2026-01-31",
        anchor_day: 31,
        frequency: "monthly",
      })
      .select("*")
      .single()
  ).data!;
  await db.rpc("post_scheduled", {
    p_id: s.id,
    p_expected: "2026-01-31",
    p_amount: 100,
    p_date: today,
  });

  ok(
    "scheduled item cannot post twice",
    (
      await db.rpc("post_scheduled", {
        p_id: s.id,
        p_expected: "2026-01-31",
        p_amount: 100,
        p_date: today,
      })
    ).error,
  );

  await db.rpc("post_scheduled", {
    p_id: s.id,
    p_expected: "2026-02-28",
    p_amount: 100,
    p_date: today,
  });

  ok(
    "month-end dates do not drift",
    (await db.from("scheduled_transactions").select("next_date").eq("id", s.id).single()).data
      ?.next_date === "2026-03-31",
  );

  // privacy
  const mem = (
    await db
      .from("family_members")
      .insert({ user_id: A.id, name: "Meera", relation: "Spouse" })
      .select("id")
      .single()
  ).data!.id;
  await db.from("transactions").insert([
    tx({
      title: "Family dinner",
      type: "expense",
      amount: 900,
      scope: "family",
      family_member_id: mem,
      is_private: false,
    }),
    tx({
      title: "Secret gift",
      type: "expense",
      amount: 700,
      scope: "family",
      family_member_id: null,
      is_private: true,
    }),
  ]);

  const tables = [
    "transactions",
    "loans",
    "loan_repayments",
    "loan_schedules",
    "categories",
    "family_members",
    "budgets",
    "savings_goals",
    "assets",
    "liabilities",
    "scheduled_transactions",
    "notifications",
    "net_worth_snapshots",
    "financial_health_snapshots",
    "user_settings",
    "audit_log",
    "profiles",
    "loan_documents",
  ];
  for (const t of tables) {
    const { data } = await B.db.from(t).select("*");
    const mine = t === "profiles" ? "id" : "user_id";
    ok(`stranger sees nothing in ${t}`, !data?.some((r) => r[mine] !== B.id), data?.length);
  }

  const pub = createClient(url, anon, o);
  for (const t of [...tables, "account_recovery", "rate_limits", "family_access"])
    ok(`signed-out visitor blocked from ${t}`, !(await pub.from(t).select("*")).data?.length);

  for (const t of ["account_recovery", "rate_limits"])
    ok(`user blocked from ${t}`, !(await db.from(t).select("*")).data?.length);

  ok(
    "user cannot call server-only functions",
    (await db.rpc("revoke_sessions", { p_user: B.id, p_keep: null })).error &&
      (await db.rpc("hit_rate_limit", { p_key: "x", p_max: 1, p_seconds: 1 })).error,
  );

  ok("signed-out visitor cannot call functions", (await pub.rpc("finance_bundle")).error);
  ok(
    "cannot write into another account",
    (
      await B.db.from("transactions").insert({
        user_id: A.id,
        created_by: B.id,
        title: "x",
        type: "expense",
        amount: 1,
        txn_date: today,
        scope: "family",
      })
    ).error,
  );

  ok(
    "cannot attach to another account's loan",
    (
      await B.db.rpc("save_repayment", {
        p_loan: (await bundle(A)).loans[0].id,
        p_id: null,
        p: pay({}),
        p_schedule: [],
      })
    ).error,
  );

  ok(
    "cannot use another account's category",
    (
      await B.db.from("transactions").insert({
        user_id: B.id,
        created_by: B.id,
        title: "x",
        type: "expense",
        amount: 1,
        txn_date: today,
        category_id: cat("Shopping"),
      })
    ).error,
  );

  ok(
    "cannot rename own username directly",
    (await B.db.from("profiles").update({ username: "hacker" }).eq("id", B.id)).error,
  );

  ok(
    "audit log cannot be altered",
    (await db.from("audit_log").delete().eq("user_id", A.id)).error,
  );

  const pubSignup = await pub.auth.signUp({
    email: `x${randomBytes(4).toString("hex")}@example.org`,
    password: "Abcd12345!",
  });
  if (!pubSignup.error && pubSignup.data.user) {
    await admin.auth.admin.deleteUser(pubSignup.data.user.id);
  }

  ok("cannot sign up around the app without a username", pubSignup.error);

  // family access
  await db.rpc("invite_family_access", { p_username: B.name, p_role: "viewer", p_member: mem });
  const see = async (u: typeof B) =>
    ((await u.db.from("transactions").select("title").eq("user_id", A.id)).data ?? []).map(
      (x) => x.title,
    );
  ok("pending invite shows nothing", (await see(B)).length === 0);
  const { data: inv } = await B.db.from("family_access").select("id").single();
  ok(
    "only the invited person can accept",
    (await C.db.rpc("accept_family_access", { p_id: inv!.id })).error,
  );

  await B.db.rpc("accept_family_access", { p_id: inv!.id });
  ok(
    "member sees shared family entries only",
    JSON.stringify(await see(B)) === '["Family dinner"]',
    await see(B),
  );

  for (const t of [
    "loans",
    "savings_goals",
    "assets",
    "budgets",
    "user_settings",
    "audit_log",
    "scheduled_transactions",
  ])
    ok(
      `member cannot see ${t}`,
      !(await B.db.from(t).select("*").eq("user_id", A.id)).data?.length,
    );

  const add = {
    user_id: A.id,
    created_by: B.id,
    title: "Milk",
    type: "expense",
    amount: 60,
    txn_date: today,
    scope: "family",
  };
  ok("viewer cannot add", (await B.db.from("transactions").insert(add)).error);
  ok(
    "viewer cannot promote themselves",
    (await B.db.from("family_access").update({ role: "contributor" }).eq("id", inv!.id).select())
      .data?.length !== 1,
  );

  await db.from("family_access").update({ role: "contributor" }).eq("id", inv!.id);
  ok("contributor can add family entries", !(await B.db.from("transactions").insert(add)).error);
  ok(
    "contributor cannot add personal or income-shifting entries",
    (await B.db.from("transactions").insert({ ...add, scope: "personal" })).error &&
      (await B.db.from("transactions").insert({ ...add, created_by: A.id })).error,
  );

  await B.db.from("transactions").update({ amount: 1 }).eq("title", "Family dinner");
  ok(
    "contributor cannot change others' entries",
    (await db.from("transactions").select("amount").eq("title", "Family dinner").single()).data
      ?.amount === 900,
  );

  ok("own totals exclude shared records", (await cash(B)).cash === 0);
  ok(
    "search excludes shared records",
    (await B.db.rpc("search_transactions", { p: {} })).data.count === 0,
  );

  await db.from("family_access").delete().eq("id", inv!.id);
  ok("removing access works at once", (await see(B)).length === 0);
  ok("audit history recorded", ((await db.from("audit_log").select("id")).data?.length ?? 0) > 10);

  // khata book
  const at0 = await cash(A);
  const kx = (x: object) => ({ user_id: A.id, entry_date: today, payment_method: "UPI", ...x });
  const ins = (x: object) => db.from("khata_entries").insert(kx(x)).select("*").single();
  const kb = async () =>
    (await bundle(A)).khata.reduce(
      (n, k) => n + (k.direction === "gave" ? k.amount : -k.amount),
      0,
    );
  const ravi = (
    await db.from("parties").insert({ user_id: A.id, name: "Ravi" }).select("id").single()
  ).data!.id;
  const g1 = (await ins({ party_id: ravi, direction: "gave", amount: 1000 })).data!;
  p = await cash(A);
  ok(
    "giving on khata moves cash, not net worth",
    p.cash === at0.cash - 1000 &&
      p.receivable === at0.receivable + 1000 &&
      p.netWorth === at0.netWorth,
    p,
  );

  const f2 = await bundle(A);
  ok(
    "khata money is not spending",
    !f2.rollup.some((r) => r.type === "expense" && r.total === 1000),
  );

  await ins({ party_id: ravi, direction: "got", amount: 400 });
  ok("part payment lowers the balance", (await kb()) === 600);
  await db.from("khata_entries").update({ amount: 1500 }).eq("id", g1.id);
  p = await cash(A);
  ok(
    "editing an entry corrects cash",
    p.cash === at0.cash - 1100 && p.netWorth === at0.netWorth,
    p,
  );

  const cr = await ins({
    party_id: ravi,
    direction: "got",
    amount: 250,
    mode: "credit",
    category_id: cat("Food & Groceries"),
  });
  p = await cash(A);
  ok(
    "goods on credit: spending now, cash unchanged",
    !cr.error && p.cash === at0.cash - 1100 && p.netWorth === at0.netWorth - 250,
    p,
  );

  ok(
    "credit needs a matching category",
    (
      await ins({
        party_id: ravi,
        direction: "got",
        amount: 5,
        mode: "credit",
        category_id: cat("Salary"),
      })
    ).error && (await ins({ party_id: ravi, direction: "got", amount: 5, mode: "credit" })).error,
  );

  const op = await ins({ party_id: ravi, direction: "gave", amount: 70, mode: "opening" });
  p = await cash(A);
  ok(
    "old balance does not touch cash",
    p.cash === at0.cash - 1100 && p.receivable === at0.receivable + 920,
    p,
  );

  await db.from("khata_entries").delete().in("id", [cr.data!.id, op.data!.id]);
  p = await cash(A);
  ok(
    "deleting an entry undoes it",
    p.netWorth === at0.netWorth && p.receivable === at0.receivable + 1100,
    p,
  );

  const { data: kt } = await db.from("transactions").select("id").eq("khata_id", g1.id);
  await db.from("transactions").delete().eq("id", kt![0].id);
  await db.from("transactions").update({ amount: 1 }).eq("id", kt![0].id);
  ok("khata entries cannot be changed behind the ledger", (await cash(A)).cash === p.cash);
  ok(
    "khata entries cannot be forged",
    (await db.from("transactions").insert(tx({ title: "x", type: "khata_in", amount: 9 }))).error &&
      (
        await db
          .from("transactions")
          .insert(tx({ title: "x", type: "khata_in", amount: 9, khata_id: g1.id }))
      ).error,
  );

  ok(
    "someone with history cannot be deleted",
    (await db.from("parties").delete().eq("id", ravi)).error,
  );

  await db.from("parties").update({ name: "Ravi K" }).eq("id", ravi);
  ok(
    "renaming updates every entry",
    (await db.from("transactions").select("id").eq("person", "Ravi K")).data?.length === 2 &&
      !(await db.from("transactions").select("id").eq("person", "Ravi")).data?.length,
  );

  await db.from("transactions").insert(
    tx({
      title: "Lunch",
      type: "expense",
      amount: 80,
      person: " ravi k ",
      party_id: null,
      txn_time: "13:05",
    }),
  );

  const pr = (await db.rpc("search_transactions", { p: { person: "Ravi K" } })).data;
  ok(
    "a typed name joins the same person",
    pr.count === 3 && new Set(pr.rows.map((r: { party_id: string }) => r.party_id)).size === 1,
    pr.count,
  );

  ok(
    "time is stored",
    pr.rows.some((r: { txn_time: string }) => r.txn_time === "13:05:00"),
  );

  const fm = (await db.rpc("search_transactions", { p: { person: "Meera" } })).data;
  ok("person filter also finds family members", fm.count === 1);
  const fr = (
    await db.rpc("filtered_rollup", { p: { person: "Ravi K", method: "UPI" }, p_grain: "month" })
  ).data as { total: number }[];
  ok("charts use the same filter", fr.reduce((n, r) => n + r.total, 0) === 1500 + 400 + 80, fr);
  const dates = (r: { rows: { txn_date: string }[] }) => r.rows.map((x) => x.txn_date);
  const many = Array.from({ length: 60 }, (_, i) =>
    tx({
      title: `Order ${i}`,
      type: "expense",
      amount: 1 + ((i * 7) % 60),
      txn_date: addDays(today, -((i * 37) % 60)),
      category_id: cat(i % 2 ? "Fuel" : "Travel"),
    }),
  );
  await db.from("transactions").insert(many);
  const d1 = dates((await db.rpc("search_transactions", { p: {}, p_limit: 40 })).data);
  const d2 = dates((await db.rpc("search_transactions", { p: { dir: "asc" }, p_limit: 200 })).data);
  const am = (
    await db.rpc("search_transactions", { p: { sort: "amount" }, p_limit: 200 })
  ).data.rows.map((r: { amount: number }) => r.amount) as number[];
  ok(
    "newest first is really in order",
    d1.length === 40 && d1.every((x, i) => !i || d1[i - 1] >= x),
    d1,
  );

  ok(
    "oldest first and largest first are in order",
    d2.every((x, i) => !i || d2[i - 1] <= x) && am.every((x, i) => !i || am[i - 1] >= x),
  );

  await db.from("transactions").delete().like("title", "Order %");
  // funds
  const fund = (
    await db.from("funds").insert({ user_id: A.id, name: "Papa - Dec Fund" }).select("id").single()
  ).data!.id;
  const inc = (
    await db
      .from("transactions")
      .insert(
        tx({ title: "From Papa", type: "income", amount: 15000, fund_id: fund, person: "Papa" }),
      )
      .select("id")
      .single()
  ).data!.id;
  ok(
    "spending from a fund",
    !(
      await db
        .from("transactions")
        .insert(tx({ title: "Books", type: "expense", amount: 4000.5, fund_id: fund }))
    ).error,
  );

  const fu = (await bundle(A)).funds[0];
  ok("fund totals", fu.received === 15000 && fu.spent === 4000.5 && fu.entries === 2, fu);
  ok(
    "a fund cannot be overspent",
    /short by/.test(
      (
        await db
          .from("transactions")
          .insert(tx({ title: "Too much", type: "expense", amount: 11000, fund_id: fund }))
      ).error?.message ?? "",
    ),
  );

  ok(
    "fund income cannot shrink below what was spent",
    (await db.from("transactions").update({ amount: 100 }).eq("id", inc)).error &&
      (await db.from("transactions").delete().eq("id", inc)).error,
  );

  ok(
    "a loan cannot use a fund",
    (
      await db
        .from("transactions")
        .insert(tx({ title: "x", type: "saving_in", amount: 1, goal_id: g, fund_id: fund }))
    ).error,
  );

  // privacy
  for (const t of ["parties", "funds", "khata_entries"]) {
    ok(
      `stranger sees nothing in ${t}`,
      !(await C.db.from(t).select("*").eq("user_id", A.id)).data?.length,
    );

    ok(`signed-out visitor blocked from ${t}`, !(await pub.from(t).select("*")).data?.length);
  }

  ok(
    "cannot use another account's person or fund",
    (
      await C.db
        .from("khata_entries")
        .insert({ user_id: C.id, party_id: ravi, direction: "gave", amount: 1, entry_date: today })
    ).error &&
      (
        await C.db.from("transactions").insert({
          user_id: C.id,
          created_by: C.id,
          title: "x",
          type: "expense",
          amount: 1,
          txn_date: today,
          fund_id: fund,
        })
      ).error,
  );

  ok(
    "cannot write into another khata",
    (
      await C.db
        .from("khata_entries")
        .insert({ user_id: A.id, party_id: ravi, direction: "gave", amount: 1, entry_date: today })
    ).error,
  );

  ok(
    "shared search stays private",
    (await C.db.rpc("search_transactions", { p: { person: "Ravi K" } })).data.count === 0,
  );

  await db.rpc("invite_family_access", {
    p_username: C.name,
    p_role: "contributor",
    p_member: null,
  });

  await C.db.rpc("accept_family_access", {
    p_id: (await C.db.from("family_access").select("id").single()).data!.id,
  });

  await db
    .from("transactions")
    .insert(
      tx({ title: "Shared", type: "expense", amount: 5, scope: "family", is_private: false }),
    );

  const fam =
    (await C.db.from("transactions").select("title,khata_id").eq("user_id", A.id)).data ?? [];
  ok("family never sees khata entries", fam.length > 0 && fam.every((r) => !r.khata_id), fam);
  for (const t of ["parties", "funds", "khata_entries"])
    ok(
      `family cannot see ${t}`,
      !(await C.db.from(t).select("*").eq("user_id", A.id)).data?.length,
    );

  ok(
    "family cannot spend your fund",
    (await C.db.from("transactions").insert({ ...add, created_by: C.id, fund_id: fund })).error,
  );

  for (const t of ["parties", "funds", "khata_entries"]) tables.push(t);

  // account deletion
  await db
    .rpc("save_loan", { p_id: null, p: terms, p_schedule: sched.rows })
    .then((r) =>
      db.rpc("save_repayment", { p_loan: r.data, p_id: null, p: pay({}), p_schedule: sched.rows }),
    );

  const del = await admin.auth.admin.deleteUser(A.id);
  ok("account deletion succeeds", !del.error, del.error);
  for (const t of tables) {
    const { count } = await admin
      .from(t)
      .select("*", { count: "exact", head: true })
      .eq(t === "profiles" ? "id" : "user_id", A.id);
    ok(`nothing left in ${t}`, count === 0, count);
  }
}

main()
  .catch((x) => {
    failed++;
    console.error(x);
  })
  .finally(async () => {
    for (const u of users) await admin.auth.admin.deleteUser(u.id).catch(() => {});
    console.log(`${pass} checks passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
