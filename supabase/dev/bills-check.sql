-- DEV ONLY: check the bill rules from 0010_bills.sql against Story 6's acceptance criteria. Run in the
-- Supabase SQL editor after 0010. Like chores-check.sql, it acts as a real signed-in account (and as a
-- signed-out visitor), then reports as an ERROR starting with "BILLS CHECK" so every test write is
-- rolled back. Each line should say PASS.
--
-- Needs a member linked to an account and a second member in the same household (a placeholder is fine).

do $$
declare
  me_user   uuid;
  me_member uuid;
  my_house  uuid;
  other_mem uuid;  -- someone else in my household
  b_id      uuid;
  others_b  uuid;  -- a bill someone else pays
  once_b    uuid;
  exp_id    uuid;
  b         public.bills;
  e         public.expenses;
  n         int;
  h         text;
  report    text := '';
begin
  select m.user_id, m.id, m.household_id into me_user, me_member, my_house
  from public.members m where m.user_id is not null order by m.created_at limit 1;
  if me_user is null then
    raise exception 'BILLS CHECK: no member is linked to an account yet. Sign in and create or join a household first.';
  end if;
  select id into other_mem from public.members where household_id = my_house and id <> me_member order by created_at limit 1;
  if other_mem is null then
    raise exception 'BILLS CHECK: add a second member to your household first (Add a roommate on the home page).';
  end if;

  -- Month ends: a bill due on the 31st goes to the last day of a short month, then back to the 31st.
  report := report || E'\n' || case when public.bill_next_due('2026-01-31', 1, 31) = '2026-02-28'
    and public.bill_next_due('2026-02-28', 1, 31) = '2026-03-31' and public.bill_next_due('2026-11-15', 3, 15) = '2027-02-15'
    then 'PASS' else 'FAIL' end || ' next due date keeps the day of the month';
  report := report || E'\n' || case when public.usd(6400) = '$64' and public.usd(240050) = '$2,400.50' then 'PASS' else 'FAIL' end || ' money reads like the app';

  -- As the database owner: a bill someone else pays.
  insert into public.bills (household_id, title, category, amount_cents, repeat_months, due_date, due_day, owner_id, created_by)
  values (my_house, 'Check: theirs', 'utilities', 5000, 1, current_date, extract(day from current_date)::int, other_mem, other_mem)
  returning id into others_b;

  -- ---- become that user ----
  perform set_config('request.jwt.claims', json_build_object('sub', me_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- AC1: any member can add a recurring bill, assign who pays, and split it.
  insert into public.bills (household_id, title, category, amount_cents, repeat_months, due_date, due_day, owner_id, split_among, remind_days, created_by)
  values (my_house, 'Check: internet', 'internet', 6400, 1, current_date + 4, extract(day from current_date + 4)::int, me_member,
          array[me_member, other_mem], '{7,1}', me_member)
  returning id into b_id;
  report := report || E'\nPASS member can add a recurring bill';

  -- AC2: reminder choices are saved; only the allowed ones.
  select * into b from public.bills where id = b_id;
  report := report || E'\n' || case when b.remind_days = '{7,1}' then 'PASS' else 'FAIL' end || ' reminder times are saved';
  begin
    update public.bills set remind_days = '{5}' where id = b_id;
    report := report || E'\nFAIL a reminder time that isn''t offered was saved';
  exception when others then
    report := report || E'\nPASS only the offered reminder times can be saved';
  end;

  -- AC4: the person who pays it can snooze; nobody else can, and it can't be set directly.
  perform public.snooze_bill(b_id, current_date + 3);
  select * into b from public.bills where id = b_id;
  report := report || E'\n' || case when b.snoozed_until = current_date + 3 then 'PASS' else 'FAIL' end || ' the person who pays it can snooze the reminder';
  begin
    perform public.snooze_bill(others_b, current_date + 1);
    report := report || E'\nFAIL snoozed someone else''s bill';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    report := report || E'\n' || case when h = 'not_owner' then 'PASS' else 'FAIL' end || format(' snoozing someone else''s bill is blocked (%s)', h);
  end;
  begin
    update public.bills set snoozed_until = null where id = b_id;
    report := report || E'\nFAIL snoozed_until was written directly';
  exception when others then
    report := report || E'\nPASS snoozed_until (and paid_on) can''t be written directly';
  end;

  -- Paying: only the person who pays it.
  begin
    perform public.pay_bill(others_b, current_date, 5000);
    report := report || E'\nFAIL paid a bill someone else pays';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    report := report || E'\n' || case when h = 'not_owner' then 'PASS' else 'FAIL' end || format(' paying someone else''s bill is blocked (%s)', h);
  end;
  begin
    perform public.pay_bill(b_id, current_date + 5, 6400);
    report := report || E'\nFAIL a date far from today was accepted';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    report := report || E'\n' || case when h = 'bad_date' then 'PASS' else 'FAIL' end || format(' a date 5 days from today is rejected (%s)', h);
  end;

  -- Paying early logs the expense (with the amount it came to), records the payment, and moves on a month.
  exp_id := public.pay_bill(b_id, current_date, 7150);
  select * into e from public.expenses where id = exp_id;
  report := report || E'\n' || case when e.payer_id = me_member and e.entered_by = me_member and e.amount_cents = 7150
    and e.category = 'internet' and e.date = current_date and e.split_among = array[me_member, other_mem]
    then 'PASS' else 'FAIL' end || ' paying adds an expense paid by me, split like the bill';
  select count(*) into n from public.bill_payments where bill_id = b_id and expense_id = exp_id and due_on = current_date + 4 and paid_on = current_date;
  report := report || E'\n' || case when n = 1 then 'PASS' else 'FAIL' end || ' the payment is in the history with its due date';
  select * into b from public.bills where id = b_id;
  report := report || E'\n' || case when b.due_date = public.bill_next_due(current_date + 4, 1, b.due_day) and b.snoozed_until is null and b.paid_on is null
    then 'PASS' else 'FAIL' end || format(' recurring bill moves to next month and the snooze clears (%s)', b.due_date);

  -- AC5: a one-time bill is paid once and then done.
  insert into public.bills (household_id, title, category, amount_cents, repeat_months, due_date, due_day, owner_id, remind_days, created_by)
  values (my_house, 'Check: couch', 'rent', 34000, null, current_date - 2, extract(day from current_date - 2)::int, me_member, '{}', me_member)
  returning id into once_b;
  perform public.pay_bill(once_b, current_date, 34000);
  select * into b from public.bills where id = once_b;
  report := report || E'\n' || case when b.paid_on = current_date and b.due_date = current_date - 2 then 'PASS' else 'FAIL' end || ' one-time bill is marked paid and keeps its date';
  begin
    perform public.pay_bill(once_b, current_date, 34000);
    report := report || E'\nFAIL paid a one-time bill twice';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    report := report || E'\n' || case when h = 'already_paid' then 'PASS' else 'FAIL' end || format(' a one-time bill can''t be paid twice (%s)', h);
  end;

  -- Bad data is refused.
  begin
    insert into public.bills (household_id, title, category, amount_cents, due_date, due_day, owner_id, created_by)
    values (my_house, 'Check: as someone else', 'rent', 100, current_date, extract(day from current_date)::int, me_member, other_mem);
    report := report || E'\nFAIL adding a bill as someone else was allowed';
  exception when others then
    report := report || E'\nPASS adding a bill as someone else is blocked';
  end;
  begin
    insert into public.bill_payments (household_id, title, paid_by, amount_cents, due_on, paid_on)
    values (my_house, 'spoof', me_member, 100, current_date, current_date);
    report := report || E'\nFAIL direct payment insert was allowed';
  exception when others then
    report := report || E'\nPASS direct payment insert is blocked';
  end;

  -- ---- back to the owner: did the right people get told? ----
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.notifications where bill_id = b_id and member_id = other_mem and kind = 'bill_paid';
  report := report || E'\n' || case when n = 1 then 'PASS' else 'FAIL' end || ' the rest of the household hears it was paid';
  select count(*) into n from public.notifications where bill_id = others_b and member_id = other_mem and kind = 'bill_assigned';
  report := report || E'\n' || case when n = 1 then 'PASS' else 'FAIL' end || ' the person who pays a new bill is told';
  select count(*) into n from public.notifications where bill_id in (b_id, once_b) and member_id = me_member;
  report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || ' nobody is told about a bill they gave themselves or paid';

  -- ---- become a signed-out visitor ----
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
  begin
    select count(*) into n from public.bills;
    report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || format(' signed-out visitor sees %s bills', n);
  exception when insufficient_privilege then
    report := report || E'\nPASS signed-out visitor is denied bills';
  end;
  begin
    perform public.pay_bill(b_id, current_date, 100);
    report := report || E'\nFAIL signed-out visitor paid a bill';
  exception when others then
    report := report || E'\nPASS signed-out visitor can''t pay bills';
  end;

  raise exception 'BILLS CHECK (all test writes undone)%', report;
end
$$;
