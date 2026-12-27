import type { ISODate } from "./dates";

export type Scope = "personal" | "family";

export type PaymentMethod =
  "Cash" | "UPI" | "Bank Transfer" | "Credit Card" | "Debit Card" | "Other";

export const PAYMENT_METHODS: PaymentMethod[] = [
  "Cash",
  "UPI",
  "Bank Transfer",
  "Credit Card",
  "Debit Card",
  "Other",
];

export type TxnType =
  | "income"
  | "expense"
  | "lend"
  | "borrow"
  | "principal_in"
  | "principal_out"
  | "saving_in"
  | "saving_out"
  | "asset_buy"
  | "asset_sell"
  | "liability_pay"
  | "khata_in"
  | "khata_out";

export interface Category {
  id: string;
  name: string;
  kind: "income" | "expense";
  icon: string;
  is_essential: boolean;
  system_key: string | null;
  is_default: boolean;
}

export interface Member {
  id: string;
  name: string;
  relation: string;
}

export interface Party {
  id: string;
  name: string;
  phone: string;
  notes: string;
  in_khata: boolean;
}

// gave: money or goods went to them, got: came from them
export interface KhataEntry {
  id: string;
  party_id: string;
  direction: "gave" | "got";
  amount: number;
  mode: "cash" | "credit" | "opening";
  category_id: string | null;
  payment_method: PaymentMethod;
  entry_date: ISODate;
  entry_time: string | null;
  due_date: ISODate | null;
  notes: string;
  attachment_path: string | null;
  attachment_name: string | null;
  fund_id: string | null;
  created_at: string;
}

export interface Fund {
  id: string;
  name: string;
  notes: string;
  is_closed: boolean;
  received: number;
  spent: number;
  entries: number;
  created_at: string;
}

export interface Txn {
  id: string;
  user_id: string;
  created_by: string | null;
  title: string;
  amount: number;
  type: TxnType;
  cash_effect: number;
  category_id: string | null;
  txn_date: ISODate;
  payment_method: PaymentMethod;
  scope: Scope;
  family_member_id: string | null;
  person: string;
  notes: string;
  is_private: boolean;
  attachment_path: string | null;
  attachment_name: string | null;
  loan_id: string | null;
  repayment_id: string | null;
  goal_id: string | null;
  asset_id: string | null;
  liability_id: string | null;
  txn_time: string | null;
  party_id: string | null;
  fund_id: string | null;
  khata_id: string | null;
  created_at: string;
}

export type RepaymentFrequency =
  | "flexible"
  | "one_time"
  | "weekly"
  | "fortnightly"
  | "monthly"
  | "quarterly"
  | "half_yearly"
  | "yearly"
  | "custom";

export interface LoanTerms {
  principal: number;
  prior_principal_paid: number;
  interest_rate: number | null;
  rate_period: "yearly" | "monthly";
  interest_type: "none" | "simple" | "compound";
  interest_method: "reducing" | "flat";
  interest_frequency: "monthly" | "quarterly" | "yearly" | "custom";
  interest_custom_days: number | null;
  repayment_frequency: RepaymentFrequency;
  emi_amount: number | null;
  start_date: ISODate;
  first_due_date: ISODate | null;
  end_date: ISODate | null;
  custom_schedule: { date: ISODate; amount: number }[];
  created_at?: string;
}

export interface Loan extends LoanTerms {
  id: string;
  direction: "given" | "taken";
  title: string;
  counterparty: string;
  party_type: "person" | "bank" | "institution";
  affects_cash: boolean;
  processing_fee: number;
  additional_charges: number;
  prepayment_charge_pct: number | null;
  late_fee: number | null;
  purpose: string;
  payment_method: PaymentMethod;
  scope: Scope;
  family_member_id: string | null;
  notes: string;
  status: "active" | "partially_repaid" | "fully_repaid";
  created_at: string;
}

export interface Repayment {
  id: string;
  loan_id: string;
  kind: "regular" | "prepayment";
  amount: number;
  principal_component: number;
  interest_component: number;
  charges_component: number;
  paid_on: ISODate;
  payment_method: PaymentMethod;
  notes: string;
  receipt_no: number;
  created_at: string;
}

export interface ScheduleRow {
  no: number;
  date: ISODate;
  amount: number;
  principal: number;
  interest: number;
  balance: number;
}

export interface Goal {
  id: string;
  name: string;
  kind: string;
  target_amount: number;
  initial_amount: number;
  started_on: ISODate;
  target_date: ISODate | null;
  monthly_contribution: number;
  scope: Scope;
  description: string;
  is_archived: boolean;
}

export interface Budget {
  id: string;
  month: ISODate;
  scope: "all" | Scope;
  category_id: string | null;
  amount: number;
  repeats: boolean;
}

export interface Asset {
  id: string;
  name: string;
  kind: string;
  value: number;
  as_of: ISODate;
  notes: string;
}

export interface Liability {
  id: string;
  name: string;
  kind: string;
  amount: number;
  as_of: ISODate;
  notes: string;
}

export interface Scheduled {
  id: string;
  title: string;
  amount: number;
  type: "income" | "expense";
  category_id: string | null;
  payment_method: PaymentMethod;
  scope: Scope;
  family_member_id: string | null;
  frequency: string;
  next_date: ISODate;
  is_active: boolean;
}

export interface NetWorthSnapshot {
  month: ISODate;
  manual_assets: number;
  manual_liabilities: number;
}

export interface Settings {
  opening_balance: number;
  financial_year_start: number;
  default_payment_method: PaymentMethod;
  default_scope: Scope;
  emi_reminders: boolean;
  emi_reminder_days: number;
  budget_alerts: boolean;
  savings_alerts: boolean;
  scheduled_alerts: boolean;
  health_alerts: boolean;
  ai_consent: boolean;
  dismissed: string[];
  derived_at: string | null;
}

export interface RollupRow {
  d: ISODate;
  type: TxnType;
  cat: string | null;
  scope: Scope;
  member: string | null;
  loan: boolean;
  total: number;
  n: number;
}

export interface Finance {
  today: ISODate;
  settings: Settings;
  categories: Category[];
  members: Member[];
  loans: Loan[];
  repayments: Repayment[];
  parties: Party[];
  khata: KhataEntry[];
  funds: Fund[];
  goals: (Goal & { saved: number })[];
  budgets: Budget[];
  assets: Asset[];
  liabilities: Liability[];
  scheduled: Scheduled[];
  snapshots: NetWorthSnapshot[];
  rollup: RollupRow[];
}
