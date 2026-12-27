import { z } from "zod";
import { addDays, isDate, todayIST } from "./finance/dates";

export const MAX = 999999999999;
const has2dp = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-4;

export const money = z.coerce
  .number({ error: "Enter an amount." })
  .positive("Enter an amount above ₹0.")
  .max(MAX, "That amount is too large.")
  .refine(has2dp, "Use at most two decimal places.");

export const money0 = z.coerce
  .number({ error: "Enter an amount." })
  .min(0, "This cannot be negative.")
  .max(MAX, "That amount is too large.")
  .refine(has2dp, "Use at most two decimal places.");

const blank = (v: unknown) => (v === "" || v === undefined ? null : v);
const opt = <T extends z.ZodType>(s: T) => z.preprocess(blank, s.nullable());
export const day = z.string().refine(isDate, "Choose a valid date.");

export const pastDay = day.refine(
  (d) => d <= addDays(todayIST(), 0),
  "The date cannot be in the future.",
);

export const uuid = z.uuid();

export const method = z.enum([
  "Cash",
  "UPI",
  "Bank Transfer",
  "Credit Card",
  "Debit Card",
  "Other",
]);

export const scope = z.enum(["personal", "family"]);

const text = (max: number) =>
  z.string().trim().max(max, `Keep this under ${max} characters.`).default("");

const name = (what: string, max = 80) =>
  z.string().trim().min(1, `Enter ${what}.`).max(max, `Keep this under ${max} characters.`);

export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z][a-z0-9_]{2,23}$/,
    "Use 3 to 24 letters, numbers or underscores, starting with a letter.",
  );

export const password = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(72, "Use at most 72 characters.")
  .regex(/[A-Za-z]/, "Include at least one letter.")
  .regex(/\d/, "Include at least one number.");

const time = opt(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:\d\d)?$/, "Enter a valid time."));

export const txnSchema = z.object({
  title: text(120),
  amount: money,
  type: z.enum(["income", "expense"]),
  category_id: opt(uuid),
  txn_date: pastDay,
  txn_time: time,
  payment_method: method,
  scope,
  fund_id: opt(z.union([uuid, z.literal("new")])),
  new_fund: text(60),
  family_member_id: opt(uuid),
  person: text(80),
  notes: text(1000),
  is_private: z.boolean().default(false),
  attachment_path: opt(z.string().max(300)),
  attachment_name: opt(z.string().max(200)),
});

export const khataSchema = z
  .object({
    person: text(80),
    direction: z.enum(["gave", "got"]),
    amount: money,
    mode: z.enum(["cash", "credit", "opening"]),
    category_id: opt(uuid),
    payment_method: method,
    entry_date: pastDay,
    entry_time: time,
    due_date: opt(day),
    notes: text(1000),
    fund_id: opt(uuid),
    attachment_path: opt(z.string().max(300)),
    attachment_name: opt(z.string().max(200)),
  })
  .superRefine((k, c) => {
    if (k.due_date && k.due_date < k.entry_date)
      c.addIssue({ code: "custom", path: ["due_date"], message: "This is before the entry date." });

    if (k.mode === "credit" && !k.category_id)
      c.addIssue({ code: "custom", path: ["category_id"], message: "Choose a category." });
  })
  .transform((k) => ({ ...k, fund_id: k.mode === "cash" ? k.fund_id : null }));

export const partySchema = z.object({
  name: name("a name"),
  phone: z
    .string()
    .default("")
    .transform((s) => s.replace(/[\s().-]/g, ""))
    .refine(
      (s) => /^(\+?\d{10,15})?$/.test(s),
      "Enter a 10-digit mobile number, or a full number with country code.",
    ),
  notes: text(500),
});

export const fundSchema = z.object({ name: name("a name", 60), notes: text(500) });

export const loanSchema = z
  .object({
    direction: z.enum(["given", "taken"]),
    title: name("a name for the loan"),
    counterparty: name("who the loan is with"),
    party_type: z.enum(["person", "bank", "institution"]),
    principal: money,
    prior_principal_paid: money0.default(0),
    affects_cash: z.boolean(),
    interest_rate: opt(
      z.coerce.number().min(0, "The rate cannot be negative.").max(200, "Check the rate."),
    ),
    rate_period: z.enum(["yearly", "monthly"]),
    interest_type: z.enum(["none", "simple", "compound"]),
    interest_method: z.enum(["reducing", "flat"]),
    interest_frequency: z.enum(["monthly", "quarterly", "yearly", "custom"]),
    interest_custom_days: opt(z.coerce.number().int().min(1).max(3650)),
    repayment_frequency: z.enum([
      "flexible",
      "one_time",
      "weekly",
      "fortnightly",
      "monthly",
      "quarterly",
      "half_yearly",
      "yearly",
      "custom",
    ]),
    emi_amount: opt(money),
    start_date: pastDay,
    first_due_date: opt(day),
    end_date: opt(day),
    custom_schedule: z
      .array(z.object({ date: day, amount: money }))
      .max(120)
      .default([]),
    processing_fee: money0.default(0),
    additional_charges: money0.default(0),
    prepayment_charge_pct: opt(z.coerce.number().min(0).max(100)),
    late_fee: opt(money0),
    purpose: text(120),
    payment_method: method,
    scope,
    family_member_id: opt(uuid),
    notes: text(1000),
  })
  .superRefine((l, c) => {
    const bad = (path: string, message: string) =>
      c.addIssue({ code: "custom", path: [path], message });
    if (l.prior_principal_paid >= l.principal)
      bad("prior_principal_paid", "This must be less than the loan amount.");

    if (l.end_date && l.end_date < l.start_date)
      bad("end_date", "The final date is before the loan started.");

    if (l.first_due_date && l.first_due_date < l.start_date)
      bad("first_due_date", "The first instalment is before the loan started.");

    if (
      l.interest_frequency === "custom" &&
      l.interest_type === "compound" &&
      !l.interest_custom_days
    )
      bad("interest_custom_days", "Enter the number of days.");
  })
  .transform((l) => ({
    ...l,
    interest_rate: l.interest_type === "none" ? null : l.interest_rate,
    interest_method: l.interest_type === "simple" ? l.interest_method : ("reducing" as const),
    emi_amount: ["flexible", "one_time", "custom"].includes(l.repayment_frequency)
      ? null
      : l.emi_amount,
    custom_schedule: l.repayment_frequency === "custom" ? l.custom_schedule : [],
    processing_fee: l.direction === "taken" ? l.processing_fee : 0,
    additional_charges: l.direction === "taken" ? l.additional_charges : 0,
  }));

export const repaymentSchema = z.object({
  kind: z.enum(["regular", "prepayment"]),
  principal_component: money0,
  interest_component: money0,
  charges_component: money0,
  paid_on: pastDay,
  payment_method: method,
  notes: text(500),
});

export const memberSchema = z.object({
  name: name("a name", 60),
  relation: name("a relation", 30),
});

export const categorySchema = z.object({
  name: name("a name", 40),
  kind: z.enum(["income", "expense"]),
  icon: z
    .string()
    .max(40)
    .regex(/^[a-z0-9-]+$/),
  is_essential: z.boolean(),
});

export const budgetSchema = z.object({
  month: day.refine((d) => d.endsWith("-01")),
  scope: z.enum(["all", "personal", "family"]),
  category_id: opt(uuid),
  amount: money,
  repeats: z.boolean(),
});

export const goalSchema = z.object({
  name: name("a name", 60),
  kind: z.enum([
    "emergency_fund",
    "laptop",
    "vehicle",
    "home",
    "education",
    "loan_closure",
    "personal",
    "custom",
  ]),
  target_amount: money,
  initial_amount: money0.default(0),
  target_date: opt(day),
  monthly_contribution: money0.default(0),
  scope,
  description: text(500),
});

export const assetSchema = z.object({
  name: name("a name"),
  kind: z.enum(["bank_savings", "investment", "property", "vehicle", "gold", "other"]),
  value: money0,
  as_of: pastDay,
  notes: text(500),
});

export const liabilitySchema = z.object({
  name: name("a name"),
  kind: z.enum(["credit_card", "personal_loan", "bank_loan", "friends_family", "other"]),
  amount: money0,
  as_of: pastDay,
  notes: text(500),
});

export const scheduledSchema = z.object({
  title: name("a title"),
  amount: money,
  type: z.enum(["income", "expense"]),
  category_id: opt(uuid),
  payment_method: method,
  scope,
  family_member_id: opt(uuid),
  frequency: z.enum(["once", "weekly", "monthly", "quarterly", "yearly"]),
  next_date: day,
});

export const settingsSchema = z
  .object({
    opening_balance: z.coerce
      .number()
      .min(-MAX)
      .max(MAX)
      .refine(has2dp, "Use at most two decimal places."),
    financial_year_start: z.coerce.number().int().min(1).max(12),
    default_payment_method: method,
    default_scope: scope,
    emi_reminders: z.boolean(),
    emi_reminder_days: z.coerce
      .number()
      .int()
      .min(0, "Choose 0 to 30 days.")
      .max(30, "Choose 0 to 30 days."),
    budget_alerts: z.boolean(),
    savings_alerts: z.boolean(),
    scheduled_alerts: z.boolean(),
    health_alerts: z.boolean(),
    ai_consent: z.boolean(),
  })
  .partial();
