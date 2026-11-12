-- Settle initial schema. Run in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Mirrors the Ledger type in src/lib/settlement/types.ts. Money is integer cents.

create table households (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  created_at timestamptz not null default now()
);

create table members (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  name         text not null,
  role         text not null default 'member' check (role in ('admin', 'member')),
  -- Null until auth exists; later, link a member to their sign-in.
  user_id      uuid unique references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index members_household_idx on members (household_id);

create table expenses (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  title        text not null check (length(btrim(title)) > 0),
  date         date not null,
  category     text not null check (category in ('rent', 'utilities', 'groceries', 'internet', 'streaming')),
  payer_id     uuid not null references members(id),
  -- Only this member may edit/delete (PRD 7.1). Enforced in RLS once auth exists.
  entered_by   uuid not null references members(id),
  amount_cents integer not null check (amount_cents > 0),
  -- Null = everyone not exempt from the category. Otherwise explicit member ids.
  split_among  uuid[] check (split_among is null or cardinality(split_among) > 0),
  created_at   timestamptz not null default now()
);
create index expenses_household_date_idx on expenses (household_id, date);

create table exemptions (
  member_id uuid not null references members(id) on delete cascade,
  category  text not null check (category in ('rent', 'utilities', 'groceries', 'internet', 'streaming')),
  primary key (member_id, category)
);

alter table households enable row level security;
alter table members    enable row level security;
alter table expenses   enable row level security;
alter table exemptions enable row level security;

-- TEMPORARY, DEV ONLY. With no auth yet, these let anyone holding the (public) anon key
-- read and write everything. Replace them before real users or real data:
--   read:   user is a member of the row's household (members.user_id = auth.uid())
--   expenses update/delete: entered_by belongs to auth.uid()
create policy "dev open access" on households for all to anon, authenticated using (true) with check (true);
create policy "dev open access" on members    for all to anon, authenticated using (true) with check (true);
create policy "dev open access" on expenses   for all to anon, authenticated using (true) with check (true);
create policy "dev open access" on exemptions for all to anon, authenticated using (true) with check (true);
