-- ============================================================================
-- Smart Family & Personal Finance Manager: complete database schema
-- Run once in Supabase: Dashboard > SQL Editor > New query > paste > Run.
-- Requires Postgres 15 or newer (every current Supabase project).
--
-- Core idea: `transactions` is a single cash ledger. Every rupee that enters or
-- leaves available cash is one row, and its `type` says whether it is real income
-- or expense, or only money changing form (a loan, a repayment, a savings transfer).
-- Ledger rows for loans and repayments are written by triggers, never by the app,
-- so a loan and its cash effect cannot disagree.
-- ============================================================================
begin;

create schema if not exists app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to authenticated, service_role;

create or replace function app_private.today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

create or replace function app_private.touch() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

-- ---------------------------------------------------------------- 1. profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z][a-z0-9_]{2,23}$'),
  display_name text not null default '' check (char_length(display_name) <= 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------- 2. user_settings
create table public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  opening_balance numeric(14,2) not null default 0,
  financial_year_start int not null default 4 check (financial_year_start between 1 and 12),
  default_payment_method text not null default 'UPI'
    check (default_payment_method in ('Cash','UPI','Bank Transfer','Credit Card','Debit Card','Other')),
  default_scope text not null default 'personal' check (default_scope in ('personal','family')),
  emi_reminders boolean not null default true,
  emi_reminder_days int not null default 5 check (emi_reminder_days between 0 and 30),
  budget_alerts boolean not null default true,
  savings_alerts boolean not null default true,
  scheduled_alerts boolean not null default true,
  health_alerts boolean not null default true,
  ai_consent boolean not null default false,
  ai_consent_at timestamptz,
  dismissed text[] not null default '{}',
  derived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -------------------------------------------------------------- 3. categories
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 40),
  kind text not null check (kind in ('income','expense')),
  icon text not null default 'circle',
  is_essential boolean not null default false,
  system_key text,             -- set on categories the ledger itself depends on
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, system_key)
);
create unique index categories_name_uq on public.categories (user_id, kind, lower(name));

-- ---------------------------------------------------------- 4. family_members
create table public.family_members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  relation text not null default 'Other' check (char_length(relation) <= 30),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create unique index family_members_name_uq on public.family_members (user_id, lower(name));

-- ----------------------------------------------------------- 5. family_access
create table public.family_access (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  member_user_id uuid not null references auth.users(id) on delete cascade,
  family_member_id uuid,
  role text not null default 'viewer' check (role in ('viewer','contributor')),
  status text not null default 'pending' check (status in ('pending','active')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, member_user_id),
  check (owner_id <> member_user_id),
  foreign key (family_member_id, owner_id) references public.family_members(id, user_id)
    on delete set null (family_member_id)
);
create index family_access_member_ix on public.family_access (member_user_id, status);

-- ------------------------------------------------------------------- 6. loans
create table public.loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  direction text not null check (direction in ('given','taken')),
  title text not null check (char_length(trim(title)) between 1 and 80),
  counterparty text not null check (char_length(trim(counterparty)) between 1 and 80),
  party_type text not null default 'person' check (party_type in ('person','bank','institution')),
  principal numeric(14,2) not null check (principal > 0),
  prior_principal_paid numeric(14,2) not null default 0 check (prior_principal_paid >= 0),
  affects_cash boolean not null default true,
  interest_rate numeric(8,4) check (interest_rate between 0 and 200),   -- null = not known
  rate_period text not null default 'yearly' check (rate_period in ('yearly','monthly')),
  interest_type text not null default 'none' check (interest_type in ('none','simple','compound')),
  interest_method text not null default 'reducing' check (interest_method in ('reducing','flat')),
  interest_frequency text not null default 'monthly'
    check (interest_frequency in ('monthly','quarterly','yearly','custom')),
  interest_custom_days int check (interest_custom_days between 1 and 3650),
  repayment_frequency text not null default 'flexible' check (repayment_frequency in
    ('flexible','one_time','weekly','fortnightly','monthly','quarterly','half_yearly','yearly','custom')),
  emi_amount numeric(14,2) check (emi_amount > 0),
  start_date date not null,
  first_due_date date,
  end_date date,
  custom_schedule jsonb not null default '[]',
  processing_fee numeric(14,2) not null default 0 check (processing_fee >= 0),
  additional_charges numeric(14,2) not null default 0 check (additional_charges >= 0),
  prepayment_charge_pct numeric(6,3) check (prepayment_charge_pct between 0 and 100),
  late_fee numeric(14,2) check (late_fee >= 0),
  purpose text not null default '' check (char_length(purpose) <= 120),
  payment_method text not null default 'Bank Transfer'
    check (payment_method in ('Cash','UPI','Bank Transfer','Credit Card','Debit Card','Other')),
  scope text not null default 'personal' check (scope in ('personal','family')),
  family_member_id uuid,
  notes text not null default '' check (char_length(notes) <= 1000),
  status text not null default 'active' check (status in ('active','partially_repaid','fully_repaid')),
  request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, request_id),
  check (prior_principal_paid <= principal),
  check (end_date is null or end_date >= start_date),
  check (first_due_date is null or first_due_date >= start_date),
  check (not (interest_type = 'compound' and interest_method = 'flat')),
  foreign key (family_member_id, user_id) references public.family_members(id, user_id)
    on delete set null (family_member_id)
);
create index loans_user_ix on public.loans (user_id, direction, status);

-- --------------------------------------------------------- 7. loan_repayments
create table public.loan_repayments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  loan_id uuid not null,
  kind text not null default 'regular' check (kind in ('regular','prepayment')),
  amount numeric(14,2) not null check (amount > 0),
  principal_component numeric(14,2) not null check (principal_component >= 0),
  interest_component numeric(14,2) not null default 0 check (interest_component >= 0),
  charges_component numeric(14,2) not null default 0 check (charges_component >= 0),
  paid_on date not null,
  payment_method text not null default 'UPI'
    check (payment_method in ('Cash','UPI','Bank Transfer','Credit Card','Debit Card','Other')),
  notes text not null default '' check (char_length(notes) <= 500),
  receipt_no bigint generated always as identity,
  request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, request_id),
  check (amount = principal_component + interest_component + charges_component),
  foreign key (loan_id, user_id) references public.loans(id, user_id) on delete cascade
);
create index loan_repayments_loan_ix on public.loan_repayments (loan_id, paid_on);
create index loan_repayments_user_ix on public.loan_repayments (user_id, paid_on);

-- ---------------------------------------------------------- 8. loan_schedules
create table public.loan_schedules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  loan_id uuid not null,
  installment_no int not null check (installment_no > 0),
  due_date date not null,
  amount_due numeric(14,2) not null check (amount_due >= 0),
  principal_due numeric(14,2) not null check (principal_due >= 0),
  interest_due numeric(14,2) not null check (interest_due >= 0),
  balance_after numeric(14,2) not null check (balance_after >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (loan_id, installment_no),
  foreign key (loan_id, user_id) references public.loans(id, user_id) on delete cascade
);
create index loan_schedules_user_ix on public.loan_schedules (user_id, due_date);

-- ---------------------------------------------------------- 9. loan_documents
create table public.loan_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  loan_id uuid not null,
  path text not null,
  name text not null check (char_length(name) between 1 and 200),
  mime text not null,
  size_bytes int not null check (size_bytes > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (loan_id, user_id) references public.loans(id, user_id) on delete cascade,
  check (path like user_id::text || '/%')
);
create index loan_documents_loan_ix on public.loan_documents (loan_id);

-- ---------------------------------------------------------- 10. savings_goals
create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  kind text not null default 'custom' check (kind in
    ('emergency_fund','laptop','vehicle','home','education','loan_closure','personal','custom')),
  target_amount numeric(14,2) not null check (target_amount > 0),
  initial_amount numeric(14,2) not null default 0 check (initial_amount >= 0),
  started_on date not null default app_private.today(),
  target_date date,
  monthly_contribution numeric(14,2) not null default 0 check (monthly_contribution >= 0),
  scope text not null default 'personal' check (scope in ('personal','family')),
  description text not null default '' check (char_length(description) <= 500),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index savings_goals_user_ix on public.savings_goals (user_id);

-- ----------------------------------------------------------------- 11. assets
create table public.assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  kind text not null default 'other'
    check (kind in ('bank_savings','investment','property','vehicle','gold','other')),
  value numeric(14,2) not null default 0 check (value >= 0),
  as_of date not null default app_private.today(),
  notes text not null default '' check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index assets_user_ix on public.assets (user_id);

-- ------------------------------------------------------------ 12. liabilities
create table public.liabilities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  kind text not null default 'other'
    check (kind in ('credit_card','personal_loan','bank_loan','friends_family','other')),
  amount numeric(14,2) not null default 0 check (amount >= 0),
  as_of date not null default app_private.today(),
  notes text not null default '' check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index liabilities_user_ix on public.liabilities (user_id);

-- ------------------------------------------------- 13. scheduled_transactions
create table public.scheduled_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 80),
  amount numeric(14,2) not null check (amount > 0),
  type text not null check (type in ('income','expense')),
  category_id uuid,
  payment_method text not null default 'UPI'
    check (payment_method in ('Cash','UPI','Bank Transfer','Credit Card','Debit Card','Other')),
  scope text not null default 'personal' check (scope in ('personal','family')),
  family_member_id uuid,
  frequency text not null default 'monthly'
    check (frequency in ('once','weekly','monthly','quarterly','yearly')),
  next_date date not null,
  anchor_day int not null check (anchor_day between 1 and 31),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (category_id, user_id) references public.categories(id, user_id)
    on delete set null (category_id),
  foreign key (family_member_id, user_id) references public.family_members(id, user_id)
    on delete set null (family_member_id)
);
create index scheduled_user_ix on public.scheduled_transactions (user_id, is_active, next_date);

-- ----------------------------------------------- 14. transactions (the ledger)
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,   -- whose books
  created_by uuid references auth.users(id) on delete set null,        -- who typed it
  title text not null check (char_length(trim(title)) between 1 and 120),
  amount numeric(14,2) not null check (amount > 0),
  type text not null check (type in (
    'income','expense',               -- real gains and spending
    'lend','borrow',                  -- principal going out / coming in
    'principal_in','principal_out',   -- principal returned to me / repaid by me
    'saving_in','saving_out',         -- cash <-> savings goal
    'asset_buy','asset_sell',         -- cash <-> tracked asset
    'liability_pay')),                -- cash used to clear a tracked liability
  cash_effect numeric(14,2) generated always as (
    case when type in ('income','borrow','principal_in','saving_out','asset_sell')
      then amount else -amount end) stored,
  category_id uuid,
  txn_date date not null,
  payment_method text not null default 'UPI'
    check (payment_method in ('Cash','UPI','Bank Transfer','Credit Card','Debit Card','Other')),
  scope text not null default 'personal' check (scope in ('personal','family')),
  family_member_id uuid,
  person text not null default '' check (char_length(person) <= 80),
  notes text not null default '' check (char_length(notes) <= 1000),
  is_private boolean not null default false,   -- hidden from everyone with family access
  attachment_path text,
  attachment_name text,
  loan_id uuid,
  repayment_id uuid,
  goal_id uuid,
  asset_id uuid,
  liability_id uuid,
  link_key text,                               -- identifies rows owned by the loan triggers
  request_id uuid,                             -- idempotency key from the form
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, link_key),
  unique (user_id, request_id),
  foreign key (category_id, user_id) references public.categories(id, user_id)
    on delete set null (category_id),
  foreign key (family_member_id, user_id) references public.family_members(id, user_id)
    on delete set null (family_member_id),
  foreign key (loan_id, user_id) references public.loans(id, user_id) on delete cascade,
  foreign key (repayment_id, user_id) references public.loan_repayments(id, user_id) on delete cascade,
  foreign key (goal_id, user_id) references public.savings_goals(id, user_id) on delete cascade,
  foreign key (asset_id, user_id) references public.assets(id, user_id) on delete set null (asset_id),
  foreign key (liability_id, user_id) references public.liabilities(id, user_id) on delete set null (liability_id),
  check (goal_id is null or type in ('saving_in','saving_out')),
  check (type not in ('saving_in','saving_out') or goal_id is not null),
  check (type not in ('lend','borrow','principal_in','principal_out') or loan_id is not null)
);
create index transactions_user_date_ix on public.transactions (user_id, txn_date desc, created_at desc);
create index transactions_user_cat_ix on public.transactions (user_id, category_id, txn_date);
create index transactions_user_type_ix on public.transactions (user_id, type, txn_date);
create index transactions_loan_ix on public.transactions (loan_id) where loan_id is not null;
create index transactions_goal_ix on public.transactions (goal_id) where goal_id is not null;
create index transactions_family_ix on public.transactions (user_id, txn_date) where scope = 'family' and not is_private;

-- ---------------------------------------------------------------- 15. budgets
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  scope text not null default 'all' check (scope in ('all','personal','family')),
  category_id uuid,                              -- null = overall budget
  amount numeric(14,2) not null check (amount > 0),
  repeats boolean not null default true,         -- carries into later months until replaced
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (user_id, month, scope, category_id),
  foreign key (category_id, user_id) references public.categories(id, user_id) on delete cascade
);

-- ---------------------------------------------------- 16/17. monthly snapshots
create table public.net_worth_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month date not null,
  total_assets numeric(16,2) not null,
  total_liabilities numeric(16,2) not null,
  net_worth numeric(16,2) not null,
  manual_assets numeric(16,2) not null default 0,
  manual_liabilities numeric(16,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, month)
);
create table public.financial_health_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month date not null,
  score int check (score between 0 and 100),
  breakdown jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, month)
);

-- ---------------------------------------------------------- 18. notifications
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('emi','loan','overdue','budget','savings','scheduled','health','family')),
  severity text not null default 'info' check (severity in ('info','success','warning','critical')),
  title text not null,
  body text not null default '',
  href text not null default '',
  dedupe_key text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_ix on public.notifications (user_id, is_read, created_at desc);

-- -------------------------------------------------------------- 19. audit_log
create table public.audit_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid,
  table_name text not null,
  record_id uuid not null,
  action text not null check (action in ('INSERT','UPDATE','DELETE')),
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_user_ix on public.audit_log (user_id, created_at desc);

-- ----------------------------------- 20/21. server-only tables (no RLS policies)
create table public.account_recovery (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code_hash text not null,
  updated_at timestamptz not null default now()
);
create table public.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits int not null default 1
);

-- ============================================================ updated_at triggers
do $$ declare t text; begin
  foreach t in array array['profiles','user_settings','categories','family_members','family_access','loans',
    'loan_repayments','loan_schedules','loan_documents','savings_goals','assets','liabilities',
    'scheduled_transactions','transactions','budgets','net_worth_snapshots','financial_health_snapshots','notifications']
  loop execute format('create trigger touch before update on public.%I for each row execute function app_private.touch()', t);
  end loop; end $$;

-- ================================================================= new accounts
create or replace function app_private.seed_categories(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.categories (user_id, name, kind, icon, is_essential, system_key, is_default)
  select p_user, v.name, v.kind, v.icon, v.ess, v.skey, true from (values
    ('Food & Groceries','expense','shopping-basket',true,null),
    ('Shopping','expense','shopping-bag',false,null),
    ('House Rent','expense','home',true,null),
    ('Electricity & Bills','expense','zap',true,null),
    ('Transportation','expense','bus',true,null),
    ('Fuel','expense','fuel',true,null),
    ('Medical','expense','heart-pulse',true,null),
    ('Education','expense','graduation-cap',true,null),
    ('Entertainment','expense','clapperboard',false,null),
    ('Travel','expense','plane',false,null),
    ('Mobile & Internet','expense','smartphone',true,null),
    ('EMI / Loans','expense','landmark',true,'emi_loans'),
    ('Personal Care','expense','sparkles',false,null),
    ('Online Subscriptions','expense','tv',false,null),
    ('Household Expenses','expense','sofa',true,null),
    ('Other','expense','circle',false,null),
    ('Salary','income','briefcase',false,null),
    ('Freelancing','income','laptop',false,null),
    ('Business','income','store',false,null),
    ('Investments','income','trending-up',false,null),
    ('Interest Received','income','percent',false,'interest_received'),
    ('Other Income','income','circle',false,null)
  ) v(name,kind,icon,ess,skey)
  on conflict do nothing
$$;

create or replace function app_private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text := lower(coalesce(new.raw_user_meta_data->>'username',''));
begin
  if v_name !~ '^[a-z][a-z0-9_]{2,23}$' then raise exception 'A valid username is required'; end if;
  insert into public.profiles (id, username, display_name) values (new.id, v_name, v_name);
  insert into public.user_settings (user_id) values (new.id);
  perform app_private.seed_categories(new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function app_private.handle_new_user();

-- ================================================================ access helper
create or replace function app_private.has_family_access(p_owner uuid, p_write boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.family_access a
    where a.owner_id = p_owner and a.member_user_id = (select auth.uid())
      and a.status = 'active' and (not p_write or a.role = 'contributor'))
$$;

-- ========================================================== transaction checks
create or replace function app_private.check_transaction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_kind text;
begin
  if new.txn_date > app_private.today() + 1 then
    raise exception 'The date cannot be in the future. Use Scheduled for upcoming payments.';
  end if;
  if new.category_id is not null then
    select kind into v_kind from public.categories where id = new.category_id;
    if new.type not in ('income','expense') then new.category_id := null;
    elsif v_kind is distinct from new.type then raise exception 'That category does not match the transaction type.';
    end if;
  end if;
  if new.scope = 'personal' then new.family_member_id := null; end if;
  if new.attachment_path is not null and new.attachment_path not like new.user_id::text || '/%' then
    raise exception 'Invalid attachment.';
  end if;
  return new;
end $$;
create trigger check_row before insert or update on public.transactions
  for each row execute function app_private.check_transaction();

-- Savings can never go negative; asset and liability values follow their transfers.
create or replace function app_private.apply_transfer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_goal uuid; v_left numeric;
begin
  foreach v_goal in array array[case when tg_op <> 'INSERT' then old.goal_id end, case when tg_op <> 'DELETE' then new.goal_id end] loop
    if v_goal is not null then
      perform 1 from public.savings_goals where id = v_goal for update;
      if found then
        select g.initial_amount + coalesce((select sum(-t.cash_effect) from public.transactions t where t.goal_id = g.id),0)
          into v_left from public.savings_goals g where g.id = v_goal;
        if v_left < 0 then raise exception 'That is more than this goal holds.'; end if;
      end if;
    end if;
  end loop;
  if tg_op <> 'INSERT' then
    if old.asset_id is not null and (tg_op = 'DELETE' or new.asset_id is not null) then
      update public.assets set value = value + old.cash_effect where id = old.asset_id; end if;
    if old.liability_id is not null and (tg_op = 'DELETE' or new.liability_id is not null) then
      update public.liabilities set amount = amount + old.amount where id = old.liability_id; end if;
  end if;
  if tg_op <> 'DELETE' then
    if new.asset_id is not null then
      update public.assets set value = value - new.cash_effect where id = new.asset_id; end if;
    if new.liability_id is not null then
      update public.liabilities set amount = amount - new.amount where id = new.liability_id; end if;
  end if;
  return null;
exception when check_violation then
  raise exception 'That is more than the recorded value.';
end $$;
create trigger apply_transfer after insert or update or delete on public.transactions
  for each row execute function app_private.apply_transfer();

-- ================================================================== loan ledger
create or replace function app_private.put_ledger(
  l public.loans, p_key text, p_type text, p_amount numeric, p_date date, p_title text,
  p_method text, p_category text, p_repayment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_cat uuid;
begin
  if coalesce(p_amount,0) <= 0 then
    delete from public.transactions where user_id = l.user_id and link_key = p_key; return;
  end if;
  if p_category is not null then
    select id into v_cat from public.categories where user_id = l.user_id and system_key = p_category;
  end if;
  insert into public.transactions (user_id, created_by, title, amount, type, category_id, txn_date, payment_method,
      scope, family_member_id, person, loan_id, repayment_id, link_key, is_private)
  values (l.user_id, l.user_id, p_title, p_amount, p_type, v_cat, p_date, p_method,
      l.scope, l.family_member_id, l.counterparty, l.id, p_repayment, p_key, true)
  on conflict (user_id, link_key) do update set title = excluded.title, amount = excluded.amount,
    type = excluded.type, category_id = excluded.category_id, txn_date = excluded.txn_date,
    payment_method = excluded.payment_method, scope = excluded.scope,
    family_member_id = excluded.family_member_id, person = excluded.person
  where (transactions.title, transactions.amount, transactions.type, transactions.category_id, transactions.txn_date,
         transactions.payment_method, transactions.scope, transactions.family_member_id, transactions.person)
    is distinct from (excluded.title, excluded.amount, excluded.type, excluded.category_id, excluded.txn_date,
         excluded.payment_method, excluded.scope, excluded.family_member_id, excluded.person);
end $$;

-- Rebuilds every ledger row and the status of one loan from the loan and its repayments.
create or replace function app_private.sync_loan(p_loan uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.loans; r public.loan_repayments; v_paid numeric; v_status text; v_given boolean;
begin
  select * into l from public.loans where id = p_loan for update;
  -- nothing to rebuild once the loan is gone, or while the whole account is being deleted
  if not found or not exists (select 1 from auth.users where id = l.user_id) then return; end if;
  v_given := l.direction = 'given';
  select coalesce(sum(principal_component),0) into v_paid from public.loan_repayments where loan_id = l.id;
  if v_paid + l.prior_principal_paid > l.principal then
    raise exception 'Principal repaid (₹%) would be more than the loan amount (₹%).', v_paid + l.prior_principal_paid, l.principal;
  end if;
  if exists (select 1 from public.loan_repayments where loan_id = l.id and paid_on < l.start_date) then
    raise exception 'A repayment cannot be dated before the loan started.';
  end if;

  perform app_private.put_ledger(l, 'loan:'||l.id||':principal', case when v_given then 'lend' else 'borrow' end,
    case when l.affects_cash then l.principal end, l.start_date,
    case when v_given then 'Lent: ' else 'Borrowed: ' end || l.title, l.payment_method, null, null);
  perform app_private.put_ledger(l, 'loan:'||l.id||':fees', 'expense',
    case when l.affects_cash and not v_given then l.processing_fee + l.additional_charges end, l.start_date,
    'Loan fees: ' || l.title, l.payment_method, 'emi_loans', null);

  for r in select * from public.loan_repayments where loan_id = l.id loop
    perform app_private.put_ledger(l, 'rep:'||r.id||':principal', case when v_given then 'principal_in' else 'principal_out' end,
      r.principal_component, r.paid_on, 'Principal: ' || l.title, r.payment_method, null, r.id);
    perform app_private.put_ledger(l, 'rep:'||r.id||':interest', case when v_given then 'income' else 'expense' end,
      r.interest_component, r.paid_on, 'Interest: ' || l.title, r.payment_method,
      case when v_given then 'interest_received' else 'emi_loans' end, r.id);
    perform app_private.put_ledger(l, 'rep:'||r.id||':charges', case when v_given then 'income' else 'expense' end,
      r.charges_component, r.paid_on, 'Loan charges: ' || l.title, r.payment_method,
      case when v_given then 'interest_received' else 'emi_loans' end, r.id);
  end loop;

  v_status := case when v_paid + l.prior_principal_paid >= l.principal then 'fully_repaid'
                   when v_paid + l.prior_principal_paid > 0 then 'partially_repaid' else 'active' end;
  if v_status <> l.status then update public.loans set status = v_status where id = l.id; end if;
end $$;

create or replace function app_private.on_loan_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.start_date > app_private.today() + 1 then raise exception 'The loan start date cannot be in the future.'; end if;
  perform app_private.sync_loan(new.id); return null;
end $$;
create trigger sync_ledger after insert or update of direction, title, counterparty, principal, prior_principal_paid,
  affects_cash, start_date, processing_fee, additional_charges, payment_method, scope, family_member_id
  on public.loans for each row execute function app_private.on_loan_change();

create or replace function app_private.on_repayment_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.loan_id <> new.loan_id then raise exception 'A repayment cannot be moved to another loan.'; end if;
  if tg_op = 'DELETE' then
    delete from public.transactions where repayment_id = old.id;
    perform app_private.sync_loan(old.loan_id);
  else perform app_private.sync_loan(new.loan_id); end if;
  return null;
end $$;
create trigger sync_ledger after insert or update or delete on public.loan_repayments
  for each row execute function app_private.on_repayment_change();

-- ======================================================================= audit
create or replace function app_private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
        v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
        v_user uuid := coalesce(v_new, v_old)->>'user_id';
begin
  if tg_op = 'UPDATE' and v_old - 'updated_at' = v_new - 'updated_at' then return null; end if;
  -- while an account is being deleted there is nobody left to keep history for
  if not exists (select 1 from auth.users where id = v_user) then return null; end if;
  insert into public.audit_log (user_id, actor_id, table_name, record_id, action, old_data, new_data)
  values (v_user, auth.uid(), tg_table_name, (coalesce(v_new, v_old)->>'id')::uuid, tg_op, v_old, v_new);
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['transactions','loans','loan_repayments','budgets','savings_goals','assets','liabilities']
  loop execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app_private.audit()', t);
  end loop; end $$;

-- =================================================== functions the app may call
-- All run as the signed-in user (RLS applies) unless marked "security definer".

create or replace function app_private.write_schedule(p_loan uuid, p_rows jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.loan_schedules where loan_id = p_loan and user_id = auth.uid();
  insert into public.loan_schedules (user_id, loan_id, installment_no, due_date, amount_due, principal_due, interest_due, balance_after)
  select auth.uid(), p_loan, (r->>'no')::int, (r->>'date')::date, (r->>'amount')::numeric, (r->>'principal')::numeric,
         (r->>'interest')::numeric, (r->>'balance')::numeric
  from jsonb_array_elements(coalesce(p_rows,'[]')) r;
end $$;

create or replace function public.save_loan(p_id uuid, p jsonb, p_schedule jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare n public.loans; v_id uuid;
begin
  n := jsonb_populate_record(null::public.loans, p);
  if p_id is null then
    insert into public.loans (user_id, direction, title, counterparty, party_type, principal, prior_principal_paid, affects_cash,
      interest_rate, rate_period, interest_type, interest_method, interest_frequency, interest_custom_days, repayment_frequency,
      emi_amount, start_date, first_due_date, end_date, custom_schedule, processing_fee, additional_charges, prepayment_charge_pct,
      late_fee, purpose, payment_method, scope, family_member_id, notes, request_id)
    values (auth.uid(), n.direction, n.title, n.counterparty, n.party_type, n.principal, n.prior_principal_paid, n.affects_cash,
      n.interest_rate, n.rate_period, n.interest_type, n.interest_method, n.interest_frequency, n.interest_custom_days, n.repayment_frequency,
      n.emi_amount, n.start_date, n.first_due_date, n.end_date, n.custom_schedule, n.processing_fee, n.additional_charges, n.prepayment_charge_pct,
      n.late_fee, n.purpose, n.payment_method, n.scope, n.family_member_id, n.notes, n.request_id)
    on conflict (user_id, request_id) do nothing returning id into v_id;
    if v_id is null then  -- the same form was submitted twice
      select id into v_id from public.loans where user_id = auth.uid() and request_id = n.request_id; return v_id;
    end if;
  else
    update public.loans set direction=n.direction, title=n.title, counterparty=n.counterparty, party_type=n.party_type,
      principal=n.principal, prior_principal_paid=n.prior_principal_paid, affects_cash=n.affects_cash, interest_rate=n.interest_rate,
      rate_period=n.rate_period, interest_type=n.interest_type, interest_method=n.interest_method, interest_frequency=n.interest_frequency,
      interest_custom_days=n.interest_custom_days, repayment_frequency=n.repayment_frequency, emi_amount=n.emi_amount,
      start_date=n.start_date, first_due_date=n.first_due_date, end_date=n.end_date, custom_schedule=n.custom_schedule,
      processing_fee=n.processing_fee, additional_charges=n.additional_charges, prepayment_charge_pct=n.prepayment_charge_pct,
      late_fee=n.late_fee, purpose=n.purpose, payment_method=n.payment_method, scope=n.scope, family_member_id=n.family_member_id, notes=n.notes
    where id = p_id and user_id = auth.uid() returning id into v_id;
    if v_id is null then raise exception 'Loan not found.'; end if;
  end if;
  perform app_private.write_schedule(v_id, p_schedule);
  return v_id;
end $$;

create or replace function public.save_repayment(p_loan uuid, p_id uuid, p jsonb, p_schedule jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare n public.loan_repayments; v_id uuid;
begin
  perform 1 from public.loans where id = p_loan and user_id = auth.uid() for update;
  if not found then raise exception 'Loan not found.'; end if;
  n := jsonb_populate_record(null::public.loan_repayments, p);
  if n.paid_on > app_private.today() + 1 then raise exception 'The repayment date cannot be in the future.'; end if;
  if p_id is null then
    insert into public.loan_repayments (user_id, loan_id, kind, amount, principal_component, interest_component, charges_component,
      paid_on, payment_method, notes, request_id)
    values (auth.uid(), p_loan, n.kind, n.amount, n.principal_component, n.interest_component, n.charges_component,
      n.paid_on, n.payment_method, n.notes, n.request_id)
    on conflict (user_id, request_id) do nothing returning id into v_id;
    if v_id is null then
      select id into v_id from public.loan_repayments where user_id = auth.uid() and request_id = n.request_id; return v_id;
    end if;
  else
    update public.loan_repayments set kind=n.kind, amount=n.amount, principal_component=n.principal_component,
      interest_component=n.interest_component, charges_component=n.charges_component, paid_on=n.paid_on,
      payment_method=n.payment_method, notes=n.notes
    where id = p_id and loan_id = p_loan and user_id = auth.uid() returning id into v_id;
    if v_id is null then raise exception 'Repayment not found.'; end if;
  end if;
  perform app_private.write_schedule(p_loan, p_schedule);
  return v_id;
end $$;

create or replace function public.delete_repayment(p_loan uuid, p_id uuid, p_schedule jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.loan_repayments where id = p_id and loan_id = p_loan and user_id = auth.uid();
  if not found then raise exception 'Repayment not found.'; end if;
  perform app_private.write_schedule(p_loan, p_schedule);
end $$;

-- Totals grouped by day or month. One JSON value, so no row limit applies.
create or replace function public.ledger_rollup(p_from date default null, p_to date default null, p_grain text default 'month')
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('d', d, 'type', type, 'cat', category_id, 'scope', scope,
      'member', family_member_id, 'loan', linked, 'total', total, 'n', n) order by d), '[]') from (
    select case when p_grain = 'day' then txn_date else date_trunc('month', txn_date)::date end d,
      type, category_id, scope, family_member_id, loan_id is not null linked, sum(amount) total, count(*) n
    from public.transactions
    where user_id = auth.uid() and (p_from is null or txn_date >= p_from) and (p_to is null or txn_date <= p_to)
    group by 1,2,3,4,5,6) x
$$;

-- Everything the calculations need, in one round trip and only for the signed-in user.
create or replace function public.finance_bundle() returns jsonb
language sql stable set search_path = '' as $$
  with me as (select auth.uid() id)
  select jsonb_build_object(
    'settings', (select to_jsonb(s) from public.user_settings s, me where s.user_id = me.id),
    'categories', (select coalesce(jsonb_agg(to_jsonb(c) order by c.kind, c.name), '[]') from public.categories c, me where c.user_id = me.id),
    'members', (select coalesce(jsonb_agg(to_jsonb(c) order by c.name), '[]') from public.family_members c, me where c.user_id = me.id),
    'loans', (select coalesce(jsonb_agg(to_jsonb(c) order by c.start_date desc, c.created_at desc), '[]') from public.loans c, me where c.user_id = me.id),
    'repayments', (select coalesce(jsonb_agg(to_jsonb(c) order by c.paid_on desc, c.receipt_no desc), '[]') from public.loan_repayments c, me where c.user_id = me.id),
    'goals', (select coalesce(jsonb_agg(to_jsonb(g) || jsonb_build_object('saved', g.initial_amount + coalesce(
        (select sum(-t.cash_effect) from public.transactions t where t.goal_id = g.id and t.user_id = g.user_id), 0)) order by g.created_at), '[]')
      from public.savings_goals g, me where g.user_id = me.id),
    'budgets', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.budgets c, me where c.user_id = me.id),
    'assets', (select coalesce(jsonb_agg(to_jsonb(c) order by c.value desc), '[]') from public.assets c, me where c.user_id = me.id),
    'liabilities', (select coalesce(jsonb_agg(to_jsonb(c) order by c.amount desc), '[]') from public.liabilities c, me where c.user_id = me.id),
    'scheduled', (select coalesce(jsonb_agg(to_jsonb(c) order by c.next_date), '[]') from public.scheduled_transactions c, me where c.user_id = me.id),
    'snapshots', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.net_worth_snapshots c, me where c.user_id = me.id),
    'rollup', public.ledger_rollup(null, null, 'month'))
$$;

-- Filtered transaction list with totals for the whole filter, not just the page.
create or replace function public.search_transactions(p jsonb, p_limit int default 25, p_offset int default 0) returns jsonb
language plpgsql stable set search_path = '' as $$
declare v jsonb; v_sort text := coalesce(p->>'sort','date'); v_desc boolean := coalesce(p->>'dir','desc') <> 'asc'; q text := lower(coalesce(p->>'q',''));
begin
  with hits as (
    select t.*, c.name category_name, c.icon category_icon, m.name member_name from public.transactions t
    left join public.categories c on c.id = t.category_id left join public.family_members m on m.id = t.family_member_id
    where t.user_id = auth.uid()
      and (p->>'from' is null or t.txn_date >= (p->>'from')::date) and (p->>'to' is null or t.txn_date <= (p->>'to')::date)
      and (p->>'type' is null or t.type = p->>'type' or (p->>'type' = 'transfer' and t.type not in ('income','expense')))
      and (p->>'category' is null or t.category_id = (p->>'category')::uuid)
      and (p->>'method' is null or t.payment_method = p->>'method') and (p->>'scope' is null or t.scope = p->>'scope')
      and (p->>'member' is null or t.family_member_id = (p->>'member')::uuid)
      and (p->>'min' is null or t.amount >= (p->>'min')::numeric) and (p->>'max' is null or t.amount <= (p->>'max')::numeric)
      and (q = '' or strpos(lower(t.title || ' ' || t.person || ' ' || t.notes || ' ' || coalesce(c.name,'')), q) > 0)
  ), page as (
    select * from hits order by
      case when v_sort = 'amount' and v_desc then amount end desc, case when v_sort = 'amount' and not v_desc then amount end asc,
      case when v_sort = 'title' and v_desc then lower(title) end desc, case when v_sort = 'title' and not v_desc then lower(title) end asc,
      case when v_sort = 'date' and not v_desc then txn_date end asc, txn_date desc, created_at desc, id
    limit p_limit offset p_offset
  )
  select jsonb_build_object('rows', (select coalesce(jsonb_agg(to_jsonb(page)), '[]') from page), 'count', (select count(*) from hits),
    'income', (select coalesce(sum(amount),0) from hits where type = 'income'), 'expense', (select coalesce(sum(amount),0) from hits where type = 'expense')) into v;
  return v;
end $$;

create or replace function public.delete_category(p_id uuid, p_move_to uuid default null) returns void
language plpgsql set search_path = '' as $$
declare c public.categories;
begin
  select * into c from public.categories where id = p_id and user_id = auth.uid();
  if not found then raise exception 'Category not found.'; end if;
  if c.system_key is not null then raise exception 'Loan entries use this category, so it can be renamed but not deleted.'; end if;
  if p_move_to is not null then
    if not exists (select 1 from public.categories where id = p_move_to and user_id = auth.uid() and kind = c.kind and id <> p_id)
      then raise exception 'Choose another category of the same kind.'; end if;
    update public.transactions set category_id = p_move_to where category_id = p_id and user_id = auth.uid();
    update public.scheduled_transactions set category_id = p_move_to where category_id = p_id and user_id = auth.uid();
  end if;
  delete from public.categories where id = p_id and user_id = auth.uid();
end $$;

-- A goal with history is closed (its money returns to cash); an unused one is removed.
create or replace function public.close_goal(p_id uuid) returns text
language plpgsql set search_path = '' as $$
declare v_left numeric; v_name text; v_scope text;
begin
  select g.name, g.scope, g.initial_amount + coalesce((select sum(-t.cash_effect) from public.transactions t where t.goal_id = g.id and t.user_id = g.user_id),0)
    into v_name, v_scope, v_left from public.savings_goals g where g.id = p_id and g.user_id = auth.uid() for update of g;
  if not found then raise exception 'Goal not found.'; end if;
  if not exists (select 1 from public.transactions where goal_id = p_id) then
    delete from public.savings_goals where id = p_id and user_id = auth.uid(); return 'deleted';
  end if;
  if v_left > 0 then
    insert into public.transactions (user_id, created_by, title, amount, type, txn_date, payment_method, goal_id, scope)
    values (auth.uid(), auth.uid(), 'Closed goal: ' || v_name, v_left, 'saving_out', app_private.today(), 'Bank Transfer', p_id, v_scope);
  end if;
  update public.savings_goals set is_archived = true where id = p_id and user_id = auth.uid();
  return 'closed';
end $$;

create or replace function app_private.advance(p date, p_freq text, p_anchor int) returns date
language plpgsql immutable set search_path = '' as $$
declare m date;
begin
  if p_freq = 'weekly' then return p + 7; end if;
  m := (date_trunc('month', p) + case p_freq when 'monthly' then interval '1 month' when 'quarterly' then interval '3 months'
        else interval '1 year' end)::date;
  return m + least(p_anchor, extract(day from (m + interval '1 month - 1 day'))::int) - 1;
end $$;

create or replace function public.post_scheduled(p_id uuid, p_expected date, p_amount numeric, p_date date) returns void
language plpgsql set search_path = '' as $$
declare s public.scheduled_transactions;
begin
  select * into s from public.scheduled_transactions where id = p_id and user_id = auth.uid() for update;
  if not found or not s.is_active then raise exception 'Scheduled item not found.'; end if;
  if s.next_date <> p_expected then raise exception 'This payment was already recorded.'; end if;
  insert into public.transactions (user_id, created_by, title, amount, type, category_id, txn_date, payment_method, scope, family_member_id, request_id)
  values (auth.uid(), auth.uid(), s.title, p_amount, s.type, s.category_id, p_date, s.payment_method, s.scope, s.family_member_id,
    md5(s.id::text || s.next_date::text)::uuid);
  if s.frequency = 'once' then update public.scheduled_transactions set is_active = false where id = s.id;
  else update public.scheduled_transactions set next_date = app_private.advance(s.next_date, s.frequency, s.anchor_day) where id = s.id; end if;
end $$;

create or replace function public.invite_family_access(p_username text, p_role text, p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_target uuid; v_me text;
begin
  if auth.uid() is null then raise exception 'Not signed in.'; end if;
  select id into v_target from public.profiles where username = lower(trim(p_username));
  if v_target is null then raise exception 'No account has that username.'; end if;
  if v_target = auth.uid() then raise exception 'That is your own username.'; end if;
  if p_member is not null and not exists (select 1 from public.family_members where id = p_member and user_id = auth.uid())
    then raise exception 'Family member not found.'; end if;
  insert into public.family_access (owner_id, member_user_id, role, family_member_id) values (auth.uid(), v_target, p_role, p_member);
  select username into v_me from public.profiles where id = auth.uid();
  insert into public.notifications (user_id, kind, title, body, href, dedupe_key)
  values (v_target, 'family', v_me || ' invited you to their family finances', 'Open Family to accept or decline.', '/family',
    'invite:' || auth.uid() || ':' || now()::text);
exception when unique_violation then raise exception 'That person already has access or a pending invitation.';
end $$;

create or replace function public.accept_family_access(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.family_access set status = 'active' where id = p_id and member_user_id = auth.uid() and status = 'pending';
  if not found then raise exception 'Invitation not found.'; end if;
end $$;

create or replace function public.list_my_sessions() returns table (id uuid, created_at timestamptz, last_seen timestamptz, user_agent text, is_current boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, s.created_at, greatest(s.updated_at, s.refreshed_at at time zone 'utc'), s.user_agent, s.id::text = auth.jwt()->>'session_id'
  from auth.sessions s where s.user_id = auth.uid() order by 3 desc
$$;
create or replace function public.revoke_my_session(p_id uuid) returns void
language sql security definer set search_path = '' as $$ delete from auth.sessions where id = p_id and user_id = auth.uid() $$;

-- p_keep = null signs the person out everywhere
create or replace function public.revoke_sessions(p_user uuid, p_keep uuid) returns void
language sql security definer set search_path = '' as $$
  delete from auth.sessions where user_id = p_user and (p_keep is null or id <> p_keep) $$;

create or replace function public.hit_rate_limit(p_key text, p_max int, p_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  insert into public.rate_limits as r (key) values (p_key)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_seconds) then now() else r.window_start end
  returning hits into v;
  if random() < 0.01 then delete from public.rate_limits where window_start < now() - interval '2 days'; end if;
  return v <= p_max;
end $$;

-- =========================================================== privileges and RLS
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;
revoke all on all functions in schema public from public, anon;
revoke all on all functions in schema app_private from public;
grant usage on schema public to authenticated, service_role;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

grant execute on function app_private.today(), app_private.has_family_access(uuid, boolean),
  app_private.write_schedule(uuid, jsonb), app_private.advance(date, text, int) to authenticated, service_role;
grant execute on function public.save_loan(uuid, jsonb, jsonb), public.save_repayment(uuid, uuid, jsonb, jsonb),
  public.delete_repayment(uuid, uuid, jsonb), public.ledger_rollup(date, date, text), public.finance_bundle(),
  public.search_transactions(jsonb, int, int), public.delete_category(uuid, uuid),
  public.close_goal(uuid), public.post_scheduled(uuid, date, numeric, date), public.invite_family_access(text, text, uuid),
  public.accept_family_access(uuid), public.list_my_sessions(), public.revoke_my_session(uuid) to authenticated, service_role;
revoke all on function public.hit_rate_limit(text, int, int), public.revoke_sessions(uuid, uuid) from authenticated;
grant execute on function public.hit_rate_limit(text, int, int), public.revoke_sessions(uuid, uuid) to service_role;

grant select, insert, update, delete on public.transactions, public.categories, public.family_members, public.loans,
  public.loan_repayments, public.loan_schedules, public.loan_documents, public.budgets, public.savings_goals, public.assets,
  public.liabilities, public.scheduled_transactions, public.notifications, public.net_worth_snapshots,
  public.financial_health_snapshots to authenticated;
grant select on public.profiles, public.user_settings, public.audit_log to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant update on public.user_settings to authenticated;
grant select, delete on public.family_access to authenticated;
grant update (role, family_member_id) on public.family_access to authenticated;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t); end loop;
  -- plain "only my rows" tables
  foreach t in array array['loans','loan_repayments','loan_schedules','loan_documents','budgets','savings_goals','assets',
    'liabilities','scheduled_transactions','notifications','net_worth_snapshots','financial_health_snapshots','user_settings']
  loop execute format('create policy own_rows on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop; end $$;

create policy read_own on public.audit_log for select to authenticated using (user_id = (select auth.uid()));

create policy read_self_or_family on public.profiles for select to authenticated using (
  id = (select auth.uid()) or exists (select 1 from public.family_access a
    where (a.owner_id = profiles.id and a.member_user_id = (select auth.uid()))
       or (a.member_user_id = profiles.id and a.owner_id = (select auth.uid()))));
create policy update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy see_access on public.family_access for select to authenticated
  using (owner_id = (select auth.uid()) or member_user_id = (select auth.uid()));
create policy owner_updates on public.family_access for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy either_side_removes on public.family_access for delete to authenticated
  using (owner_id = (select auth.uid()) or member_user_id = (select auth.uid()));

do $$ declare t text; begin
  foreach t in array array['categories','family_members'] loop
    execute format('create policy read_own_or_shared on public.%I for select to authenticated using (user_id = (select auth.uid()) or app_private.has_family_access(user_id))', t);
    execute format('create policy insert_own on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy update_own on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop; end $$;
create policy delete_own on public.family_members for delete to authenticated using (user_id = (select auth.uid()));
create policy delete_own on public.categories for delete to authenticated using (user_id = (select auth.uid()) and system_key is null);

-- Ledger: owners see everything of theirs; family sees only shared family income and expenses.
create policy read_ledger on public.transactions for select to authenticated using (
  user_id = (select auth.uid())
  or (scope = 'family' and not is_private and loan_id is null and type in ('income','expense') and app_private.has_family_access(user_id)));
create policy insert_ledger on public.transactions for insert to authenticated with check (
  created_by = (select auth.uid()) and loan_id is null and repayment_id is null and link_key is null
  and ((user_id = (select auth.uid()) and type not in ('lend','borrow','principal_in','principal_out'))
    or (type in ('income','expense') and scope = 'family' and not is_private and attachment_path is null
        and app_private.has_family_access(user_id, true))));
create policy update_ledger on public.transactions for update to authenticated using (
  loan_id is null and type in ('income','expense','saving_in','saving_out')
  and (user_id = (select auth.uid())
    or (created_by = (select auth.uid()) and scope = 'family' and not is_private and app_private.has_family_access(user_id, true))))
  with check (
  loan_id is null and repayment_id is null and link_key is null and type in ('income','expense','saving_in','saving_out')
  and asset_id is null and liability_id is null
  and (user_id = (select auth.uid())
    or (created_by = (select auth.uid()) and type in ('income','expense') and scope = 'family' and not is_private
        and app_private.has_family_access(user_id, true))));
create policy delete_ledger on public.transactions for delete to authenticated using (
  loan_id is null and (user_id = (select auth.uid())
    or (created_by = (select auth.uid()) and scope = 'family' and not is_private and app_private.has_family_access(user_id, true))));

-- ============================================================= private file storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents','documents', false, 4194304, array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy "finance documents: own folder" on storage.objects for all to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
