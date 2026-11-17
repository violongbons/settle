-- DEV ONLY: check the row-level security from 0005_lock_down_rls.sql.
-- Run in the Supabase SQL editor. It acts as a real signed-in account (and as a signed-out visitor),
-- tries reads and writes that should and shouldn't work, then reports and undoes everything.
--
-- The result appears as an ERROR whose message starts with "RLS CHECK". That's on purpose:
-- raising an error is what rolls back the test writes. Read the lines: each should say PASS.
--
-- Needs at least one member linked to an account. More meaningful with a second household
-- (e.g. the sample one from seed.sql) and a second member in your own household.

do $$
declare
  me_user     uuid;
  me_member   uuid;
  my_house    uuid;
  other_house uuid;
  other_mem   uuid;  -- someone else in my household
  outsider    uuid;  -- a member of another household
  their_exp   uuid;  -- an expense someone else entered in my household
  n           int;
  total       int;
  report      text := '';
begin
  -- Pick the test account: the oldest member linked to a sign-in.
  select m.user_id, m.id, m.household_id into me_user, me_member, my_house
  from public.members m where m.user_id is not null order by m.created_at limit 1;
  if me_user is null then
    raise exception 'RLS CHECK: no member is linked to an account yet. Sign in and create or join a household first.';
  end if;
  select id into other_house from public.households where id <> my_house limit 1;
  select id into other_mem from public.members where household_id = my_house and id <> me_member limit 1;
  select id into outsider from public.members where household_id <> my_house limit 1;
  select id into their_exp from public.expenses where household_id = my_house and entered_by <> me_member limit 1;

  -- ---- become that user ----
  perform set_config('request.jwt.claims', json_build_object('sub', me_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- Reads: only my household.
  select count(*), count(*) filter (where id = my_house) into total, n from public.households;
  report := report || E'\n' || case when total = n and n = 1 then 'PASS' else 'FAIL' end
    || format(' households: sees %s, all mine: %s', total, total = n);

  select count(*) into n from public.members where household_id <> my_house;
  report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || format(' members of other households visible: %s', n);

  select count(*) into n from public.expenses where household_id <> my_house;
  report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || format(' expenses of other households visible: %s', n);

  select count(*) into n from public.settlements where household_id <> my_house;
  report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || format(' settlements of other households visible: %s', n);

  select count(*) into n from public.invites;
  report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || format(' invites readable directly: %s', n);

  -- Allowed: add an expense as myself.
  begin
    insert into public.expenses (household_id, title, date, category, payer_id, entered_by, amount_cents)
    values (my_house, 'RLS check', current_date, 'groceries', me_member, me_member, 100);
    report := report || E'\nPASS add an expense as myself';
  exception when others then
    report := report || E'\nFAIL add an expense as myself: ' || sqlerrm;
  end;

  -- Blocked: log an expense as someone else.
  if other_mem is not null then
    begin
      insert into public.expenses (household_id, title, date, category, payer_id, entered_by, amount_cents)
      values (my_house, 'RLS check', current_date, 'groceries', me_member, other_mem, 100);
      report := report || E'\nFAIL add an expense entered as someone else was allowed';
    exception when others then
      report := report || E'\nPASS add an expense entered as someone else is blocked';
    end;
  else
    report := report || E'\nSKIP add-as-someone-else (add a roommate to test)';
  end if;

  -- Blocked: payer from another household.
  if outsider is not null then
    begin
      insert into public.expenses (household_id, title, date, category, payer_id, entered_by, amount_cents)
      values (my_house, 'RLS check', current_date, 'groceries', outsider, me_member, 100);
      report := report || E'\nFAIL payer from another household was allowed';
    exception when others then
      report := report || E'\nPASS payer from another household is blocked';
    end;
  end if;

  -- Blocked: write into another household.
  if other_house is not null then
    begin
      insert into public.expenses (household_id, title, date, category, payer_id, entered_by, amount_cents)
      values (other_house, 'RLS check', current_date, 'groceries', me_member, me_member, 100);
      report := report || E'\nFAIL expense in another household was allowed';
    exception when others then
      report := report || E'\nPASS expense in another household is blocked';
    end;
  end if;

  -- Blocked (silently, 0 rows): edit or delete someone else's expense.
  if their_exp is not null then
    update public.expenses set amount_cents = amount_cents + 1 where id = their_exp;
    get diagnostics n = row_count;
    report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || format(' edit someone else''s expense: %s rows changed', n);
    delete from public.expenses where id = their_exp;
    get diagnostics n = row_count;
    report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || format(' delete someone else''s expense: %s rows deleted', n);
  else
    report := report || E'\nSKIP edit/delete someone else''s expense (none exist in your household)';
  end if;

  -- Blocked: record a payment on someone else's behalf.
  if other_mem is not null then
    begin
      insert into public.settlements (household_id, from_id, to_id, amount_cents, recorded_by)
      values (my_house, me_member, other_mem, 100, other_mem);
      report := report || E'\nFAIL recording a payment as the other person was allowed';
    exception when others then
      report := report || E'\nPASS recording a payment as the other person is blocked';
    end;
  end if;

  -- Blocked: create households or members directly (must go through the functions).
  begin
    insert into public.households (name) values ('RLS check');
    report := report || E'\nFAIL direct household insert was allowed';
  exception when others then
    report := report || E'\nPASS direct household insert is blocked';
  end;
  begin
    insert into public.members (household_id, name) values (my_house, 'RLS check');
    report := report || E'\nFAIL direct member insert was allowed';
  exception when others then
    report := report || E'\nPASS direct member insert is blocked';
  end;

  -- ---- become a signed-out visitor ----
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
  begin
    select count(*) into n from public.households;
    report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || format(' signed-out visitor sees %s households', n);
  exception when insufficient_privilege then
    report := report || E'\nPASS signed-out visitor is denied households';
  end;
  begin
    select count(*) into n from public.expenses;
    report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || format(' signed-out visitor sees %s expenses', n);
  exception when insufficient_privilege then
    report := report || E'\nPASS signed-out visitor is denied expenses';
  end;

  raise exception 'RLS CHECK (all test writes undone)%', report;
end
$$;
