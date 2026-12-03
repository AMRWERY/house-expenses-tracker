-- Per-month category budgets: what a person sets aside for each category in ONE budget month (see shared/utils/period.ts).
-- Run once in the Supabase dashboard (SQL Editor), AFTER 20261116000000_households.sql.
--
-- `cat` is what expenses.cat holds (a default's key or a custom category's id). `m` is 0-based, like month_amounts.
-- The "savings" category is also seeded by the server; nothing to do here for it.

create table if not exists public.month_budgets (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid references auth.users(id) on delete set null,
  y            smallint not null check (y between 2000 and 2100),
  m            smallint not null check (m between 0 and 11),
  cat          text not null check (char_length(cat) between 1 and 64),
  amount       numeric(12,2) not null check (amount > 0 and amount <= 1000000000),
  updated_at   timestamptz not null default now(),
  primary key (household_id, y, m, cat)
);

alter table public.month_budgets enable row level security;
revoke all on public.month_budgets from anon, authenticated;

-- The new default category "savings" (حصالة) must be allowed as a default key.
-- Every old check on the key list is dropped whatever its name, then one check with the new list is added.
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.categories'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%groceries%'
  loop
    execute format('alter table public.categories drop constraint %I', c);
  end loop;
end $$;

alter table public.categories add constraint categories_key_check
  check (key is null or key in ('groceries','bills','transport','health','education','fun','other','savings'));
