-- ============================================================================
-- Khata Book, people, funds and smart filters.
-- Run AFTER 0001_schema.sql, once: Supabase > SQL Editor > New query > paste > Run.
-- Existing records are kept. People already named on transactions and loans are added for you.
-- ============================================================================
begin;

-- ----------------------------------------------------------------- 22. parties
create table public.parties (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  phone text not null default '' check (phone ~ '^(\+?[0-9]{10,15})?$'),
  notes text not null default '' check (char_length(notes) <= 500),
  in_khata boolean not null default false,       -- listed in the Khata Book
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create unique index parties_name_uq on public.parties (user_id, lower(name));

-- ------------------------------------------------------------------- 23. funds
-- Money kept apart by where it came from. It is still part of available cash.
create table public.funds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  notes text not null default '' check (char_length(notes) <= 500),
  is_closed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create unique index funds_name_uq on public.funds (user_id, lower(name));

-- ----------------------------------------------------------- 24. khata_entries
create table public.khata_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  party_id uuid not null,
  direction text not null check (direction in ('gave','got')),
  amount numeric(14,2) not null check (amount > 0),
  -- cash:    money changed hands
  -- credit:  goods or a service on credit. Counted as income or spending, and no cash moves
  -- opening: an old balance from before this app. Changes only what is owed
  mode text not null default 'cash' check (mode in ('cash','credit','opening')),
  category_id uuid,
  payment_method text not null default 'UPI'
    check (payment_method in ('Cash','UPI','Bank Transfer','Credit Card','Debit Card','Other')),
  entry_date date not null,
  entry_time time,
  due_date date,
  notes text not null default '' check (char_length(notes) <= 1000),
  attachment_path text,
  attachment_name text,
  fund_id uuid,
  request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, request_id),
  check (due_date is null or due_date >= entry_date),
  check (mode = 'cash' or fund_id is null),
  check (attachment_path is null or attachment_path like user_id::text || '/%'),
  foreign key (party_id, user_id) references public.parties(id, user_id) on delete cascade,
  foreign key (category_id, user_id) references public.categories(id, user_id) on delete set null (category_id),
  foreign key (fund_id, user_id) references public.funds(id, user_id) on delete set null (fund_id)
);
create index khata_party_ix on public.khata_entries (party_id, entry_date);
create index khata_user_ix on public.khata_entries (user_id, entry_date);

-- ------------------------------------------------- new columns on existing tables
alter table public.loans add column party_id uuid,
  add foreign key (party_id, user_id) references public.parties(id, user_id) on delete set null (party_id);
alter table public.transactions add column party_id uuid, add column txn_time time, add column fund_id uuid, add column khata_id uuid,
  add foreign key (party_id, user_id) references public.parties(id, user_id) on delete set null (party_id),
  add foreign key (fund_id, user_id) references public.funds(id, user_id) on delete set null (fund_id),
  add foreign key (khata_id, user_id) references public.khata_entries(id, user_id) on delete cascade;
create index transactions_party_ix on public.transactions (party_id) where party_id is not null;
create index transactions_fund_ix on public.transactions (fund_id) where fund_id is not null;
create index transactions_khata_ix on public.transactions (khata_id) where khata_id is not null;

-- Two new ledger types: money given to and got from people.
alter table public.transactions drop column cash_effect;
do $$ declare c text; begin
  select conname into c from pg_constraint where conrelid = 'public.transactions'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%liability_pay%' limit 1;
  execute format('alter table public.transactions drop constraint %I', c);
end $$;
alter table public.transactions
  add constraint transactions_type_check check (type in ('income','expense','lend','borrow','principal_in','principal_out',
    'saving_in','saving_out','asset_buy','asset_sell','liability_pay','khata_in','khata_out')),
  add constraint transactions_khata_check check (type not in ('khata_in','khata_out') or khata_id is not null),
  add constraint transactions_fund_check check (fund_id is null or type in ('income','expense','khata_in','khata_out')),
  add column cash_effect numeric(14,2) generated always as (
    case when type in ('income','borrow','principal_in','saving_out','asset_sell','khata_in') then amount else -amount end) stored;

-- ============================================================ people by name
-- The name typed on an entry decides the person, so a client can never link someone else's record.
create or replace function app_private.party_for(p_user uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid; n text := trim(coalesce(p_name,''));
begin
  if n = '' then return null; end if;
  select id into v from public.parties where user_id = p_user and lower(name) = lower(n);
  if v is null then
    insert into public.parties (user_id, name) values (p_user, n) on conflict do nothing returning id into v;
    if v is null then select id into v from public.parties where user_id = p_user and lower(name) = lower(n); end if;
  end if;
  return v;
end $$;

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
  if tg_op = 'INSERT' or new.person is distinct from old.person or (new.party_id is not null and new.party_id is distinct from old.party_id) then
    new.party_id := app_private.party_for(new.user_id, new.person);
    new.person := coalesce((select name from public.parties where id = new.party_id), '');  -- the saved spelling
  end if;
  return new;
end $$;

create or replace function app_private.loan_party() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.party_id := app_private.party_for(new.user_id, new.counterparty);
  new.counterparty := (select name from public.parties where id = new.party_id);
  return new;
end $$;
create trigger a_party before insert or update of counterparty, party_id on public.loans
  for each row execute function app_private.loan_party();

-- Renaming a person renames them everywhere. People with history cannot be deleted.
create or replace function app_private.party_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.name is distinct from old.name then
      update public.loans set counterparty = new.name where party_id = new.id;
      update public.transactions set person = new.name where party_id = new.id;
      update public.khata_entries set party_id = party_id where party_id = new.id;  -- refreshes entry titles
    end if;
    return null;
  end if;
  if exists (select 1 from auth.users where id = old.user_id) and (
       exists (select 1 from public.khata_entries where party_id = old.id) or exists (select 1 from public.loans where party_id = old.id)
       or exists (select 1 from public.transactions where party_id = old.id)) then
    raise exception '% has entries, so their history is kept. You can edit the name or phone instead.', old.name;
  end if;
  return old;
end $$;
create trigger keep_names after update of name on public.parties for each row execute function app_private.party_change();
create trigger keep_history before delete on public.parties for each row execute function app_private.party_change();

-- =============================================================== khata ledger
create or replace function app_private.check_khata() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_kind text;
begin
  if new.entry_date > app_private.today() + 1 then raise exception 'The date cannot be in the future.'; end if;
  if tg_op = 'UPDATE' and new.party_id <> old.party_id then raise exception 'An entry cannot be moved to another person.'; end if;
  if new.mode = 'opening' then new.category_id := null; end if;
  if new.mode = 'credit' then
    select kind into v_kind from public.categories where id = new.category_id;
    if v_kind is distinct from (case new.direction when 'gave' then 'income' else 'expense' end) then
      raise exception 'Choose % category for goods or services on credit.', case new.direction when 'gave' then 'an income' else 'an expense' end;
    end if;
  end if;
  return new;
end $$;
create trigger check_row before insert or update on public.khata_entries for each row execute function app_private.check_khata();

create or replace function app_private.sync_khata() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p public.parties; k text := 'khata:' || new.id; g boolean := new.direction = 'gave';
begin
  select * into p from public.parties where id = new.party_id;
  if not p.in_khata then update public.parties set in_khata = true where id = p.id; end if;
  if new.mode = 'opening' then delete from public.transactions where khata_id = new.id; return null; end if;
  if new.mode <> 'credit' then delete from public.transactions where user_id = new.user_id and link_key = k || ':value'; end if;
  insert into public.transactions (user_id, created_by, title, amount, type, txn_date, txn_time, payment_method, person, notes, khata_id, fund_id, link_key, is_private)
  values (new.user_id, new.user_id, (case when g then 'Gave to ' else 'Got from ' end) || p.name, new.amount, case when g then 'khata_out' else 'khata_in' end,
    new.entry_date, new.entry_time, new.payment_method, p.name, new.notes, new.id, new.fund_id, k || ':flow', true)
  on conflict (user_id, link_key) do update set title = excluded.title, person = excluded.person, amount = excluded.amount, type = excluded.type, txn_date = excluded.txn_date,
    txn_time = excluded.txn_time, payment_method = excluded.payment_method, notes = excluded.notes, fund_id = excluded.fund_id;
  if new.mode = 'credit' then   -- the matching income or expense, so cash nets to zero
    insert into public.transactions (user_id, created_by, title, amount, type, category_id, txn_date, txn_time, payment_method, person, notes, khata_id, link_key, is_private)
    values (new.user_id, new.user_id, (case when g then 'On credit to ' else 'On credit from ' end) || p.name, new.amount, case when g then 'income' else 'expense' end,
      new.category_id, new.entry_date, new.entry_time, new.payment_method, p.name, new.notes, new.id, k || ':value', true)
    on conflict (user_id, link_key) do update set title = excluded.title, person = excluded.person, amount = excluded.amount, type = excluded.type, category_id = excluded.category_id,
      txn_date = excluded.txn_date, txn_time = excluded.txn_time, payment_method = excluded.payment_method, notes = excluded.notes;
  end if;
  return null;
end $$;
create trigger sync_ledger after insert or update on public.khata_entries for each row execute function app_private.sync_khata();

-- A fund can never pay out more than it received.
create or replace function app_private.check_fund() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v uuid; v_left numeric; v_name text;
begin
  foreach v in array array[case when tg_op <> 'INSERT' then old.fund_id end, case when tg_op <> 'DELETE' then new.fund_id end] loop
    if v is not null then
      select name into v_name from public.funds where id = v for update;
      if found then
        select coalesce(sum(cash_effect),0) into v_left from public.transactions where fund_id = v;
        if v_left < 0 then raise exception '% would be short by ₹%. Use another fund or a smaller amount.', v_name, -v_left; end if;
      end if;
    end if;
  end loop;
  return null;
end $$;
create trigger check_fund after insert or update or delete on public.transactions for each row execute function app_private.check_fund();

create trigger touch before update on public.parties for each row execute function app_private.touch();
create trigger touch before update on public.funds for each row execute function app_private.touch();
create trigger touch before update on public.khata_entries for each row execute function app_private.touch();
create trigger audit after insert or update or delete on public.khata_entries for each row execute function app_private.audit();
create trigger audit after insert or update or delete on public.funds for each row execute function app_private.audit();

-- ================================================================== functions
create or replace function public.finance_bundle() returns jsonb
language sql stable set search_path = '' as $$
  with me as (select auth.uid() id)
  select jsonb_build_object(
    'settings', (select to_jsonb(s) from public.user_settings s, me where s.user_id = me.id),
    'categories', (select coalesce(jsonb_agg(to_jsonb(c) order by c.kind, c.name), '[]') from public.categories c, me where c.user_id = me.id),
    'members', (select coalesce(jsonb_agg(to_jsonb(c) order by c.name), '[]') from public.family_members c, me where c.user_id = me.id),
    'parties', (select coalesce(jsonb_agg(to_jsonb(c) order by lower(c.name)), '[]') from public.parties c, me where c.user_id = me.id),
    'khata', (select coalesce(jsonb_agg(to_jsonb(c) order by c.entry_date, c.entry_time nulls first, c.created_at), '[]') from public.khata_entries c, me where c.user_id = me.id),
    'funds', (select coalesce(jsonb_agg(to_jsonb(g) || (select jsonb_build_object('received', coalesce(sum(t.cash_effect) filter (where t.cash_effect > 0),0),
        'spent', coalesce(-sum(t.cash_effect) filter (where t.cash_effect < 0),0), 'entries', count(*)) from public.transactions t where t.fund_id = g.id and t.user_id = g.user_id)
        order by g.is_closed, g.created_at desc), '[]') from public.funds g, me where g.user_id = me.id),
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

-- One definition of "matches the filter", shared by the list and the charts.
-- `person` matches the name on the entry or the family member, so one choice finds both.
create or replace function app_private.matching(p jsonb) returns setof public.transactions
language sql stable set search_path = '' as $$
  select t.* from public.transactions t
  left join public.categories c on c.id = t.category_id left join public.family_members m on m.id = t.family_member_id
  where t.user_id = auth.uid()
    and (p->>'from' is null or t.txn_date >= (p->>'from')::date) and (p->>'to' is null or t.txn_date <= (p->>'to')::date)
    and (p->>'type' is null or t.type = p->>'type' or (p->>'type' = 'transfer' and t.type not in ('income','expense')))
    and (p->>'category' is null or t.category_id = (p->>'category')::uuid)
    and (p->>'method' is null or t.payment_method = p->>'method') and (p->>'scope' is null or t.scope = p->>'scope')
    and (p->>'member' is null or t.family_member_id = (p->>'member')::uuid) and (p->>'fund' is null or t.fund_id = (p->>'fund')::uuid)
    and (p->>'person' is null or lower(t.person) = lower(p->>'person') or lower(m.name) = lower(p->>'person'))
    and (p->>'min' is null or t.amount >= (p->>'min')::numeric) and (p->>'max' is null or t.amount <= (p->>'max')::numeric)
    and (coalesce(p->>'q','') = '' or strpos(lower(t.title || ' ' || t.person || ' ' || t.notes || ' ' || coalesce(c.name,'') || ' ' || coalesce(m.name,'')), lower(p->>'q')) > 0)
$$;

create or replace function public.search_transactions(p jsonb, p_limit int default 25, p_offset int default 0) returns jsonb
language plpgsql stable set search_path = '' as $$
declare v jsonb; v_sort text := coalesce(p->>'sort','date'); v_desc boolean := coalesce(p->>'dir','desc') <> 'asc';
begin
  with hits as materialized (select * from app_private.matching(p)), page as (
    -- the position is fixed here, because the joins below do not keep any order
    select h.*, row_number() over (order by
      case when v_sort = 'amount' and v_desc then amount end desc, case when v_sort = 'amount' and not v_desc then amount end asc,
      case when v_sort = 'title' and v_desc then lower(title) end desc, case when v_sort = 'title' and not v_desc then lower(title) end asc,
      case when v_sort = 'date' and not v_desc then txn_date end asc, case when v_sort = 'date' and not v_desc then txn_time end asc,
      txn_date desc, txn_time desc nulls last, created_at desc, id) rn
    from hits h order by rn limit p_limit offset p_offset
  ), named as (
    select x.*, c.name category_name, c.icon category_icon, m.name member_name, f.name fund_name from page x
    left join public.categories c on c.id = x.category_id left join public.family_members m on m.id = x.family_member_id left join public.funds f on f.id = x.fund_id
  )
  select jsonb_build_object('rows', (select coalesce(jsonb_agg(to_jsonb(named) - 'rn' order by rn), '[]') from named), 'count', (select count(*) from hits),
    'income', (select coalesce(sum(amount),0) from hits where type = 'income'), 'expense', (select coalesce(sum(amount),0) from hits where type = 'expense'),
    'money_in', (select coalesce(sum(cash_effect),0) from hits where cash_effect > 0), 'money_out', (select coalesce(-sum(cash_effect),0) from hits where cash_effect < 0)) into v;
  return v;
end $$;

create or replace function public.filtered_rollup(p jsonb, p_grain text default 'month') returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('d', d, 'type', type, 'cat', category_id, 'scope', scope, 'member', family_member_id, 'loan', linked, 'total', total, 'n', n) order by d), '[]') from (
    select case when p_grain = 'day' then txn_date else date_trunc('month', txn_date)::date end d, type, category_id, scope, family_member_id,
      loan_id is not null linked, sum(amount) total, count(*) n
    from app_private.matching(p) group by 1,2,3,4,5,6) x
$$;

-- =========================================================== privileges and RLS
revoke all on public.parties, public.funds, public.khata_entries from anon, authenticated;
grant select, insert, update, delete on public.parties, public.funds, public.khata_entries to authenticated;
grant all on public.parties, public.funds, public.khata_entries to service_role;
revoke all on function app_private.party_for(uuid, text), app_private.loan_party(), app_private.party_change(), app_private.check_khata(),
  app_private.sync_khata(), app_private.check_fund(), app_private.matching(jsonb), public.filtered_rollup(jsonb, text) from public, anon;
grant execute on function app_private.matching(jsonb), public.filtered_rollup(jsonb, text) to authenticated, service_role;

do $$ declare t text; begin
  foreach t in array array['parties','funds','khata_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy own_rows on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop; end $$;

-- Khata rows in the ledger belong to the triggers, like loan rows. Family never sees them, and cannot use your funds.
drop policy read_ledger on public.transactions; drop policy insert_ledger on public.transactions;
drop policy update_ledger on public.transactions; drop policy delete_ledger on public.transactions;
create policy read_ledger on public.transactions for select to authenticated using (
  user_id = (select auth.uid())
  or (scope = 'family' and not is_private and loan_id is null and khata_id is null and type in ('income','expense') and app_private.has_family_access(user_id)));
create policy insert_ledger on public.transactions for insert to authenticated with check (
  created_by = (select auth.uid()) and loan_id is null and repayment_id is null and link_key is null and khata_id is null
  and ((user_id = (select auth.uid()) and type not in ('lend','borrow','principal_in','principal_out','khata_in','khata_out'))
    or (type in ('income','expense') and scope = 'family' and not is_private and attachment_path is null and fund_id is null
        and app_private.has_family_access(user_id, true))));
create policy update_ledger on public.transactions for update to authenticated using (
  loan_id is null and khata_id is null and type in ('income','expense','saving_in','saving_out')
  and (user_id = (select auth.uid())
    or (created_by = (select auth.uid()) and scope = 'family' and not is_private and app_private.has_family_access(user_id, true))))
  with check (
  loan_id is null and khata_id is null and repayment_id is null and link_key is null and type in ('income','expense','saving_in','saving_out')
  and asset_id is null and liability_id is null
  and (user_id = (select auth.uid())
    or (created_by = (select auth.uid()) and type in ('income','expense') and scope = 'family' and not is_private and fund_id is null
        and app_private.has_family_access(user_id, true))));
create policy delete_ledger on public.transactions for delete to authenticated using (
  loan_id is null and khata_id is null and (user_id = (select auth.uid())
    or (created_by = (select auth.uid()) and scope = 'family' and not is_private and app_private.has_family_access(user_id, true))));

-- ==================================================== link names already in use
update public.loans set party_id = null;
update public.transactions set party_id = app_private.party_for(user_id, person) where person <> '' and party_id is null;
update public.parties p set in_khata = true where exists (select 1 from public.loans l where l.party_id = p.id and l.party_type = 'person');

commit;
notify pgrst, 'reload schema';
