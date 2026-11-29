-- Bills & subscriptions: recurring and one-time bills, payment history, in-app reminders (Story 6, PRD 7.6).
-- Run in the Supabase dashboard: SQL Editor -> New query -> paste -> Run. Run after 0009_chore_skips.sql.
-- Mirrors src/lib/bills/types.ts; the schedule rules match src/lib/bills/schedule.ts. See docs/decisions/0004.

create table bills (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  title         text not null check (length(btrim(title)) between 1 and 60),
  category      text not null check (category in ('rent', 'utilities', 'groceries', 'internet', 'streaming')),
  -- The usual amount. Whoever pays enters what it actually came to (utilities vary).
  amount_cents  integer not null check (amount_cents > 0),
  -- Months between due dates: 1, 3 or 12. Null = one-time.
  repeat_months integer check (repeat_months in (1, 3, 12)),
  -- When the next (or only) payment is due.
  due_date      date not null,
  -- The day of the month it's due, so a bill due on the 31st comes back to the 31st after a short month.
  due_day       integer not null check (due_day between 1 and 31),
  -- Who pays it, and gets the reminders.
  owner_id      uuid not null references members(id),
  -- Null = everyone not exempt from the category, as for expenses.
  split_among   uuid[] check (split_among is null or cardinality(split_among) > 0),
  -- Days before the due date the reminder starts: any of 7, 3, 1, 0. Empty = no reminders.
  remind_days   integer[] not null default '{7,1}' check (remind_days <@ array[0, 1, 3, 7]),
  -- The owner snoozed the reminder until this day. Cleared when it's paid.
  snoozed_until date,
  -- One-time bills only: when it was paid. Recurring bills move due_date on instead.
  paid_on       date,
  created_by    uuid not null references members(id),
  created_at    timestamptz not null default now(),
  check (due_day >= extract(day from due_date)),
  check (paid_on is null or repeat_months is null)
);
create index bills_household_idx on bills (household_id, due_date);

-- Append-only: only pay_bill() writes here. Title is copied so the history still reads right after a bill is deleted.
create table bill_payments (
  id           uuid primary key default gen_random_uuid(),
  bill_id      uuid references bills(id) on delete set null,
  household_id uuid not null references households(id) on delete cascade,
  title        text not null,
  -- The expense pay_bill() logged. Null if that expense was later deleted.
  expense_id   uuid references expenses(id) on delete set null,
  paid_by      uuid not null references members(id),
  amount_cents integer not null check (amount_cents > 0),
  due_on       date not null,
  paid_on      date not null,
  created_at   timestamptz not null default now()
);
create index bill_payments_household_idx on bill_payments (household_id, created_at desc);

-- Bill messages share the chores notifications table.
alter table notifications add column bill_id uuid references bills(id) on delete set null;
alter table notifications drop constraint notifications_kind_check;
alter table notifications
  add constraint notifications_kind_check
  check (kind in ('your_turn', 'chore_done', 'turn_skipped', 'bill_assigned', 'bill_paid'));

-- ---- helpers ----

-- "$64" or "$64.50", like formatUSD in src/lib/settlement/format.ts.
create function public.usd(cents integer) returns text
language sql immutable set search_path = ''
as $$
  select case when cents % 100 = 0
    then '$' || to_char(cents / 100, 'FM999,999,999')
    else '$' || to_char(cents / 100.0, 'FM999,999,990.00')
  end
$$;

-- The due date `months` later, on `day` or the month's last day if it's shorter. Matches nextDue() in schedule.ts.
create function public.bill_next_due(p_date date, p_months integer, p_day integer) returns date
language sql immutable set search_path = ''
as $$
  select make_date(
    extract(year from m)::integer,
    extract(month from m)::integer,
    least(p_day, extract(day from m + interval '1 month - 1 day')::integer)
  )
  from (select date_trunc('month', p_date::timestamp) + make_interval(months => p_months) as m) s
$$;

-- ---- keep the people on a bill honest ----

create function public.bills_validate() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.all_members_of(new.household_id, array[new.owner_id, new.created_by] || coalesce(new.split_among, '{}')) then
    raise exception 'Everyone on this bill must be in this household.' using hint = 'not_in_household';
  end if;
  return new;
end
$$;

create trigger bills_validate before insert or update on bills
  for each row execute function public.bills_validate();

-- ---- "You're paying X" ----
-- Whenever a bill lands on someone new (added or edited), tell them. Not when you give it to yourself.

create function public.bills_notify_owner() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.owner_id is not distinct from old.owner_id then
    return null;
  end if;
  if exists (select 1 from public.members where id = new.owner_id and user_id = auth.uid()) then
    return null;
  end if;
  insert into public.notifications (household_id, member_id, kind, bill_id, body)
  values (
    new.household_id, new.owner_id, 'bill_assigned', new.id,
    format('You''re paying %s (%s), due %s.', new.title, public.usd(new.amount_cents), to_char(new.due_date, 'Dy, Mon FMDD'))
  );
  return null;
end
$$;

create trigger bills_notify_owner after insert or update on bills
  for each row execute function public.bills_notify_owner();

-- ---- paying a bill (AC1, AC5) ----
-- One locked step: log the expense (so balances include it), record the payment, and move a recurring
-- bill to its next due date (a one-time bill is marked paid). Paying early is fine; each payment covers
-- one due date. Errors carry a `hint` the app maps to friendly messages. Returns the new expense's id.

create function public.pay_bill(p_bill uuid, p_today date, p_amount_cents integer) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  b      public.bills;
  me     uuid;
  exp_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using hint = 'signed_out';
  end if;
  select * into b from public.bills where id = p_bill for update;
  if not found or not public.is_member(b.household_id) then
    raise exception 'That bill no longer exists.' using hint = 'bill_gone';
  end if;
  me := public.my_member_id(b.household_id);
  if b.owner_id is distinct from me then
    raise exception 'Only the person who pays this bill can mark it paid.' using hint = 'not_owner';
  end if;
  -- The app sends its local date. Allow a day either side of the server's (UTC) date for time zones.
  if p_today is null or p_today not between current_date - 1 and current_date + 1 then
    raise exception 'Your device''s date looks wrong.' using hint = 'bad_date';
  end if;
  if b.repeat_months is null and b.paid_on is not null then
    raise exception 'Already paid.' using hint = 'already_paid';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'Enter an amount above $0.' using hint = 'bad_amount';
  end if;

  insert into public.expenses (household_id, title, date, category, payer_id, entered_by, amount_cents, split_among)
  values (b.household_id, b.title, p_today, b.category, me, me, p_amount_cents, b.split_among)
  returning id into exp_id;

  insert into public.bill_payments (bill_id, household_id, title, expense_id, paid_by, amount_cents, due_on, paid_on)
  values (b.id, b.household_id, b.title, exp_id, me, p_amount_cents, b.due_date, p_today);

  update public.bills
  set due_date = case when b.repeat_months is null then b.due_date else public.bill_next_due(b.due_date, b.repeat_months, b.due_day) end,
      paid_on = case when b.repeat_months is null then p_today end,
      snoozed_until = null
  where id = b.id;

  insert into public.notifications (household_id, member_id, kind, bill_id, body)
  select b.household_id, m.id, 'bill_paid', b.id,
         format('%s paid %s (%s); it''s in expenses now.', (select name from public.members where id = me), b.title, public.usd(p_amount_cents))
  from public.members m
  where m.household_id = b.household_id and m.id <> me;

  return exp_id;
end
$$;

revoke execute on function public.pay_bill(uuid, date, integer) from public, anon;
grant execute on function public.pay_bill(uuid, date, integer) to authenticated;

-- ---- snoozing a reminder (AC4) ----
-- Only the person who pays it gets the reminder, so only they can snooze it.

create function public.snooze_bill(p_bill uuid, p_until date) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  b public.bills;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using hint = 'signed_out';
  end if;
  select * into b from public.bills where id = p_bill for update;
  if not found or not public.is_member(b.household_id) then
    raise exception 'That bill no longer exists.' using hint = 'bill_gone';
  end if;
  if b.owner_id is distinct from public.my_member_id(b.household_id) then
    raise exception 'Only the person who pays this bill can snooze its reminder.' using hint = 'not_owner';
  end if;
  if p_until is null or p_until not between current_date and current_date + 366 then
    raise exception 'Pick a day to snooze until.' using hint = 'bad_date';
  end if;
  update public.bills set snoozed_until = p_until where id = b.id;
end
$$;

revoke execute on function public.snooze_bill(uuid, date) from public, anon;
grant execute on function public.snooze_bill(uuid, date) to authenticated;

-- ---- row-level security ----

alter table bills         enable row level security;
alter table bill_payments enable row level security;

revoke all on bills, bill_payments from anon;

-- Bills: anyone in the household can add one (PRD 7.2: no setup needed); the person who added it, or an
-- Admin, can edit or delete it. Paying and snoozing go through the functions above, so paid_on and
-- snoozed_until aren't writable directly.
revoke insert, update on bills from authenticated;
grant insert (household_id, title, category, amount_cents, repeat_months, due_date, due_day, owner_id, split_among, remind_days, created_by)
  on bills to authenticated;
grant update (title, category, amount_cents, repeat_months, due_date, due_day, owner_id, split_among, remind_days)
  on bills to authenticated;

create policy "members read their household's bills" on bills
  for select to authenticated using (public.is_member(household_id));

create policy "members add bills as themselves" on bills
  for insert to authenticated
  with check (created_by = public.my_member_id(household_id));

create policy "creator or admin edits a bill" on bills
  for update to authenticated
  using (created_by = public.my_member_id(household_id) or public.is_admin(household_id))
  with check (created_by = public.my_member_id(household_id) or public.is_admin(household_id));

create policy "creator or admin deletes a bill" on bills
  for delete to authenticated
  using (created_by = public.my_member_id(household_id) or public.is_admin(household_id));

-- Payment history: read-only to everyone in the household.
revoke insert, update, delete on bill_payments from authenticated;
create policy "members read their household's bill payments" on bill_payments
  for select to authenticated using (public.is_member(household_id));
