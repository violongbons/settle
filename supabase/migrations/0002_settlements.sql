-- Settled payments: "Sam paid Alex $40", confirmed by Alex. Run in the Supabase dashboard:
-- SQL Editor -> New query -> paste -> Run. Run after 0001_init.sql.
-- Mirrors Payment in src/lib/settlement/types.ts. Money is integer cents.

create table settlements (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  from_id      uuid not null references members(id),
  to_id        uuid not null references members(id),
  amount_cents integer not null check (amount_cents > 0),
  -- Only the person who was paid can say it was paid. Enforced here as well as in the app.
  recorded_by  uuid not null references members(id),
  created_at   timestamptz not null default now(),
  check (from_id <> to_id),
  check (recorded_by = to_id)
);
create index settlements_household_idx on settlements (household_id, created_at);

alter table settlements enable row level security;

-- TEMPORARY, DEV ONLY, same as 0001: with no auth anyone holding the anon key can read and write.
-- Before real users: reads limited to household members; inserts only where recorded_by is the
-- caller's own member (members.user_id = auth.uid()).
create policy "dev open access" on settlements for all to anon, authenticated using (true) with check (true);
