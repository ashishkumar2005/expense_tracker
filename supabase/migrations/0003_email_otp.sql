-- Email codes for sign-up, password reset and changing an address.
-- Run once, after 0001_schema.sql and 0002_khata_funds.sql. Existing accounts keep working without an email.
begin;

create table public.account_emails (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique check (email = lower(btrim(email)) and length(email) between 5 and 254),
  verified_at timestamptz not null default now()
);
-- One live code per address and purpose. Only a keyed hash is stored.
create table public.email_codes (
  email text not null,
  purpose text not null check (purpose in ('signup','reset','change')),
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  primary key (email, purpose)
);

/** Counts the attempt, then checks it. The row lock means parallel guesses are still counted one by one. A right code works once. */
create function public.use_email_code(p_email text, p_purpose text, p_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  update public.email_codes set attempts = attempts + 1
   where email = p_email and purpose = p_purpose and expires_at > now() and attempts < 5
  returning code_hash into v;
  if v is null or v <> p_hash then return false; end if;
  delete from public.email_codes where email = p_email and purpose = p_purpose;
  return true;
end $$;

alter table public.account_emails enable row level security;
alter table public.email_codes enable row level security;
revoke all on public.account_emails, public.email_codes from public, anon, authenticated;
revoke all on function public.use_email_code(text, text, text) from public, anon, authenticated;
grant select, insert, update, delete on public.account_emails, public.email_codes to service_role;
grant execute on function public.use_email_code(text, text, text) to service_role;
-- People can read their own address. Family members and everyone else cannot.
grant select on public.account_emails to authenticated;
create policy own_email on public.account_emails for select to authenticated using (user_id = (select auth.uid()));

commit;
notify pgrst, 'reload schema';
