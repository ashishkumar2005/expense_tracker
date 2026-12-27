import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { addDays, addMonths, monthStart, todayIST } from "../lib/finance/dates";
import { buildSchedule, loanState } from "../lib/finance/loan";
import type { Loan, Repayment } from "../lib/finance/types";

const e = process.env;
const url = e.NEXT_PUBLIC_SUPABASE_URL!;
const o = { auth: { persistSession: false, autoRefreshToken: false } };
const NAME = "sample_data";
const email = `${NAME}@${e.AUTH_EMAIL_DOMAIN ?? "users.smartfinance.internal"}`;
const admin = createClient(url, (e.SUPABASE_SERVICE_ROLE_KEY ?? e.SUPABASE_SECRET_KEY)!, o);

const die = (x: { message: string } | null) => {
  if (x) throw new Error(x.message);
};

async function remove() {
  const { data } = await admin.from("profiles").select("id").eq("username", NAME).maybeSingle();
  if (data) die((await admin.auth.admin.deleteUser(data.id)).error);
  return !!data;
}

async function add() {
  await remove();
  const password = "Sample-" + randomBytes(6).toString("hex") + "1";
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { username: NAME },
  });
  die(error);
  const uid = data.user!.id;
  const db = createClient(
    url,
    (e.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!,
    o,
  );
  die((await db.auth.signInWithPassword({ email, password })).error);
  await db.from("profiles").update({ display_name: "Sample data" }).eq("id", uid);
  await db.from("user_settings").update({ opening_balance: 85000 }).eq("user_id", uid);
  const { data: cats } = await db.from("categories").select("id,name");
  const c = (n: string) => cats!.find((x) => x.name === n)!.id;
  const today = todayIST();
  const m0 = monthStart(today);
  const { data: mem, error: me } = await db
    .from("family_members")
    .insert([
      { user_id: uid, name: "Meera", relation: "Spouse" },
      { user_id: uid, name: "Aarav", relation: "Son" },
      { user_id: uid, name: "Papa", relation: "Father" },
    ])
    .select("id,name");
  die(me);
  const who = (n: string) => mem!.find((x) => x.name === n)!.id;
  const rows: Record<string, unknown>[] = [];
  const put = (
    d: string,
    title: string,
    type: string,
    cat: string,
    amount: number,
    method = "UPI",
    scope = "personal",
    member: string | null = null,
  ) => {
    if (d <= today)
      rows.push({
        user_id: uid,
        created_by: uid,
        title,
        type,
        category_id: c(cat),
        amount,
        txn_date: d,
        payment_method: method,
        scope,
        family_member_id: member ? who(member) : null,
      });
  };
  for (let i = 8; i >= 0; i--) {
    const m = addMonths(m0, -i);
    const d = (n: number) => addDays(m, n - 1);
    const w = [0, 3, -2, 5, 1, -4, 2, 4, 6][i];
    put(d(1), "Monthly salary", "income", "Salary", 78000, "Bank Transfer");
    if (i % 2)
      put(d(12), "Website project", "income", "Freelancing", 9000 + w * 500, "Bank Transfer");

    put(d(3), "Meera tuition classes", "income", "Other Income", 12000, "UPI", "family", "Meera");
    put(d(2), "House rent", "expense", "House Rent", 16000, "Bank Transfer", "family");
    for (const [n, a] of [
      [4, 2450],
      [11, 2180],
      [18, 2640],
      [25, 1990],
    ])
      put(d(n), "Groceries", "expense", "Food & Groceries", a + w * 60, "UPI", "family");

    put(
      d(6),
      "Electricity bill",
      "expense",
      "Electricity & Bills",
      1850 + w * 110,
      "UPI",
      "family",
    );

    put(d(7), "Fibre and mobile", "expense", "Mobile & Internet", 1298, "UPI", "family");
    put(d(8), "Petrol", "expense", "Fuel", 1600 + w * 40, "Credit Card");
    put(d(21), "Petrol", "expense", "Fuel", 1450, "Credit Card");
    put(d(9), "School fees", "expense", "Education", 4200, "Bank Transfer", "family", "Aarav");
    put(
      d(13),
      "Clothes and shoes",
      "expense",
      "Shopping",
      i === 1 ? 9800 : 3600 + w * 180,
      "Credit Card",
      i % 2 ? "personal" : "family",
      i % 2 ? null : "Meera",
    );

    put(d(15), "Movie and dinner", "expense", "Entertainment", 1900 + w * 70, "UPI", "family");
    put(d(5), "Streaming and cloud", "expense", "Online Subscriptions", 1147, "Credit Card");
    put(d(17), "Papa's medicines", "expense", "Medical", 1380, "Cash", "family", "Papa");
  }

  die((await db.from("transactions").insert(rows)).error);
  const loan = (x: Partial<Loan>) =>
    ({
      title: "",
      counterparty: "",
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
      ...x,
    }) as Loan;
  const save = async (l: Loan, pays: (reps: Repayment[]) => Partial<Repayment>[]) => {
    const { data: id, error } = await db.rpc("save_loan", {
      p_id: null,
      p: l,
      p_schedule: buildSchedule(l).rows,
    });
    die(error);
    const reps: Repayment[] = [];
    for (const p of pays(reps)) {
      const r = {
        kind: "regular",
        interest_component: 0,
        charges_component: 0,
        payment_method: "Bank Transfer",
        notes: "",
        ...p,
      } as Repayment;
      reps.push(r);
      die(
        (
          await db.rpc("save_repayment", {
            p_loan: id,
            p_id: null,
            p: r,
            p_schedule: buildSchedule(l, reps).rows,
          })
        ).error,
      );
    }
  };
  const emi = (l: Loan, n: number) => () =>
    loanState(l, [], today)
      .rows.filter((r) => r.date <= today)
      .slice(0, n)
      .map((r) => ({
        amount: r.amount,
        principal_component: r.principal,
        interest_component: r.interest,
        paid_on: r.date,
      }));
  const bike = loan({
    direction: "taken",
    title: "Bike loan",
    counterparty: "City Bank",
    principal: 90000,
    interest_rate: 10.5,
    interest_type: "simple",
    repayment_frequency: "monthly",
    start_date: addDays(addMonths(m0, -8), 4),
    end_date: addDays(addMonths(m0, 16), 4),
    processing_fee: 900,
    prepayment_charge_pct: 2,
  });
  const pl = loan({
    direction: "taken",
    title: "Personal loan",
    counterparty: "QuickFin",
    party_type: "institution",
    principal: 120000,
    interest_rate: 18,
    interest_type: "simple",
    repayment_frequency: "monthly",
    start_date: addDays(addMonths(m0, -6), 9),
    end_date: addDays(addMonths(m0, 18), 9),
    processing_fee: 2400,
    late_fee: 500,
  });
  await save(bike, emi(bike, 99));
  await save(pl, emi(pl, 99));
  await save(
    loan({
      direction: "given",
      title: "Loan to Rohit",
      counterparty: "Rohit",
      party_type: "person",
      principal: 25000,
      start_date: addMonths(today, -4),
      end_date: addDays(today, 20),
    }),
    () => [
      {
        amount: 10000,
        principal_component: 10000,
        paid_on: addMonths(today, -1),
        payment_method: "UPI",
      },
    ],
  );

  await save(
    loan({
      direction: "given",
      title: "Shop deposit for cousin",
      counterparty: "Vikas",
      party_type: "person",
      principal: 8000,
      start_date: addMonths(today, -5),
      end_date: addDays(today, -12),
    }),
    () => [],
  );

  const { data: goals, error: ge } = await db
    .from("savings_goals")
    .insert([
      {
        user_id: uid,
        name: "Emergency fund",
        kind: "emergency_fund",
        target_amount: 150000,
        monthly_contribution: 7000,
        started_on: addMonths(m0, -7),
        target_date: addMonths(m0, 14),
        initial_amount: 0,
      },
      {
        user_id: uid,
        name: "New laptop",
        kind: "laptop",
        target_amount: 65000,
        monthly_contribution: 4000,
        started_on: addMonths(m0, -4),
        target_date: addMonths(m0, 8),
        initial_amount: 5000,
      },
    ])
    .select("id,name");
  die(ge);
  const sv = (g: number, i: number, a: number) => ({
    user_id: uid,
    created_by: uid,
    type: "saving_in",
    title: `Saved to ${goals![g].name}`,
    amount: a,
    goal_id: goals![g].id,
    txn_date: addDays(addMonths(m0, -i), 1),
    payment_method: "Bank Transfer",
    is_private: true,
  });
  die(
    (
      await db
        .from("transactions")
        .insert([
          ...[7, 6, 5, 4, 3, 2, 1, 0].map((i) => sv(0, i, 7000)),
          ...[4, 3, 2, 1, 0].map((i) => sv(1, i, 4000)),
        ])
    ).error,
  );

  die(
    (
      await db.from("assets").insert([
        {
          user_id: uid,
          name: "Fixed deposit",
          kind: "bank_savings",
          value: 75000,
          as_of: addMonths(m0, -8),
        },
        { user_id: uid, name: "Gold coins", kind: "gold", value: 42000, as_of: addMonths(m0, -8) },
      ])
    ).error,
  );

  die(
    (
      await db.from("liabilities").insert({
        user_id: uid,
        name: "Old credit card dues",
        kind: "credit_card",
        amount: 6500,
        as_of: addMonths(m0, -2),
      })
    ).error,
  );

  die(
    (
      await db.from("budgets").insert(
        [
          ["", 52000],
          ["Food & Groceries", 10000],
          ["Shopping", 4500],
          ["Entertainment", 2000],
          ["Fuel", 3500],
        ].map(([n, a]) => ({
          user_id: uid,
          month: addMonths(m0, -2),
          scope: "all",
          category_id: n ? c(n as string) : null,
          amount: a,
          repeats: true,
        })),
      )
    ).error,
  );

  die(
    (
      await db.from("scheduled_transactions").insert([
        {
          user_id: uid,
          title: "House rent",
          amount: 16000,
          type: "expense",
          category_id: c("House Rent"),
          next_date: addDays(addMonths(m0, 1), 1),
          anchor_day: 2,
          scope: "family",
        },
        {
          user_id: uid,
          title: "Streaming and cloud",
          amount: 1147,
          type: "expense",
          category_id: c("Online Subscriptions"),
          next_date: addDays(addMonths(m0, 1), 4),
          anchor_day: 5,
          scope: "personal",
        },
      ])
    ).error,
  );

  const who2 = async (name: string, phone = "") => {
    const { data, error } = await db
      .from("parties")
      .upsert({ user_id: uid, name, phone, in_khata: true })
      .select("id")
      .single();
    if (error) {
      const { data: d } = await db
        .from("parties")
        .update({ phone, in_khata: true })
        .eq("name", name)
        .select("id")
        .single();
      return d!.id as string;
    }

    return data.id as string;
  };
  const imran = await who2("Imran", "9876500011");
  const neha = await who2("Neha");
  const kirana = await who2("Sharma Kirana");
  const suresh = await who2("Suresh", "9876500014");
  const ago = (n: number) => addDays(today, -n);
  const kh = (
    party_id: string,
    direction: string,
    amount: number,
    n: number,
    notes: string,
    x: object = {},
  ) => ({
    user_id: uid,
    party_id,
    direction,
    amount,
    entry_date: ago(n),
    entry_time: "17:30",
    notes,
    payment_method: "UPI",
    mode: "cash",
    category_id: null,
    due_date: null,
    ...x,
  });
  die(
    (
      await db.from("khata_entries").insert([
        kh(imran, "gave", 6000, 24, "Bike repair", { due_date: ago(5) }),
        kh(imran, "got", 2500, 9, "Part payment"),
        kh(neha, "gave", 1800, 3, "Concert tickets", { due_date: today }),
        kh(kirana, "got", 1240, 6, "Monthly ration", {
          mode: "credit",
          category_id: c("Food & Groceries"),
          due_date: addDays(today, 4),
        }),
        kh(suresh, "gave", 3000, 40, "Cash for travel", { payment_method: "Cash" }),
        kh(suresh, "got", 3000, 12, "Returned in full"),
      ])
    ).error,
  );

  const { data: fd, error: fe } = await db
    .from("funds")
    .insert({ user_id: uid, name: "Papa - Dec Fund" })
    .select("id")
    .single();
  die(fe);
  const ft = (
    title: string,
    type: string,
    amount: number,
    n: number,
    cat: string,
    payment_method: string,
    txn_time: string,
    person = "",
  ) => ({
    user_id: uid,
    created_by: uid,
    title,
    type,
    amount,
    txn_date: ago(n),
    txn_time,
    category_id: c(cat),
    payment_method,
    person,
    fund_id: fd!.id,
  });
  die(
    (
      await db
        .from("transactions")
        .insert(ft("From Papa", "income", 15000, 12, "Other Income", "UPI", "10:15", "Papa"))
    ).error,
  );

  die(
    (
      await db
        .from("transactions")
        .insert([
          ft("Shoes", "expense", 2400, 8, "Shopping", "UPI", "18:40"),
          ft("Course books", "expense", 3150, 2, "Education", "Debit Card", "12:05"),
          ft("Train tickets", "expense", 1860, 1, "Travel", "UPI", "09:20"),
        ])
    ).error,
  );

  console.log(
    `Sample account ready.\n  Username: ${NAME}\n  Password: ${password}\nRemove it with: npm run demo:remove`,
  );
}

(process.argv[2] === "remove"
  ? remove().then((x) =>
      console.log(x ? "Sample account and all its data removed." : "There is no sample account."),
    )
  : add()
).catch((x) => {
  console.error("Failed:", x.message);
  process.exit(1);
});
