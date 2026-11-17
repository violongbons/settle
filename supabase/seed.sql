-- Optional dev data so /settlement has something to show. Run after 0001_init.sql.
-- A small slice of the fixture household (src/lib/settlement/fixtures.ts), not the full 5 months.
-- Members are placeholders (no account linked). To use this household while signed in, run
-- supabase/dev/claim-seed-member.sql after 0003_membership.sql.

with h as (
  insert into households (name) values ('Maple Street House') returning id
), m as (
  insert into members (household_id, name, role)
  select h.id, v.name, v.role from h, (values
    ('Alex', 'admin'), ('Priya', 'member'), ('Devon', 'member'), ('Sam', 'member')
  ) as v(name, role)
  returning id, household_id, name
), ex as (
  insert into exemptions (member_id, category)
  select m.id, v.category from m join (values
    ('Devon', 'groceries'), ('Alex', 'streaming'), ('Sam', 'internet')
  ) as v(name, category) on v.name = m.name
  returning 1
)
insert into expenses (household_id, title, date, category, payer_id, entered_by, amount_cents)
select m.household_id, v.title, v.date::date, v.category, m.id, m.id, v.cents
from m join (values
  ('Alex',  'Rent (09/01)',      '2026-09-01', 'rent',      240000),
  ('Priya', 'Internet (09/05)',  '2026-09-05', 'internet',    6400),
  ('Sam',   'Utilities (09/10)', '2026-09-10', 'utilities',  13310),
  ('Priya', 'Groceries (09/18)', '2026-09-18', 'groceries',  22190)
) as v(name, title, date, category, cents) on v.name = m.name;
