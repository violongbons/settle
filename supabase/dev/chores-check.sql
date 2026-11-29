-- DEV ONLY: check the chore rules from 0008_chores.sql against Story 7's acceptance criteria.
-- Run in the Supabase SQL editor after 0008. Like rls-check.sql, it acts as a real signed-in account
-- (and as a signed-out visitor), then reports as an ERROR starting with "CHORES CHECK" so every test
-- write is rolled back. Each line should say PASS (SKIP means the data needed for it isn't there).
--
-- Needs a member linked to an account and a second member in the same household (a placeholder is fine).

do $$
declare
  me_user   uuid;
  me_member uuid;
  my_house  uuid;
  other_mem uuid;  -- someone else in my household
  outsider  uuid;  -- a member of another household
  ch        uuid;
  c         public.chores;
  n         int;
  h         text;
  report    text := '';
begin
  select m.user_id, m.id, m.household_id into me_user, me_member, my_house
  from public.members m where m.user_id is not null order by m.created_at limit 1;
  if me_user is null then
    raise exception 'CHORES CHECK: no member is linked to an account yet. Sign in and create or join a household first.';
  end if;
  select id into other_mem from public.members where household_id = my_house and id <> me_member order by created_at limit 1;
  select id into outsider from public.members where household_id <> my_house limit 1;
  if other_mem is null then
    raise exception 'CHORES CHECK: add a second member to your household first (Add a roommate on the home page).';
  end if;

  -- As the database owner: give me a notification to mark read later.
  insert into public.notifications (household_id, member_id, kind, body)
  values (my_house, me_member, 'your_turn', 'chores-check');

  -- ---- become that user ----
  perform set_config('request.jwt.claims', json_build_object('sub', me_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  -- AC1 groundwork: any member can add a rotating chore.
  insert into public.chores (household_id, title, kind, interval_days, member_order, current_index, due_date, created_by)
  values (my_house, 'Check: other is up', 'rotating', 7, array[other_mem, me_member], 0, current_date, me_member)
  returning id into ch;
  report := report || E'\nPASS member can add a rotating chore';

  -- Only the person who's up can complete it.
  begin
    perform public.complete_chore(ch, current_date, null);
    report := report || E'\nFAIL completed a turn that was someone else''s';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    report := report || E'\n' || case when h = 'not_your_turn' then 'PASS' else 'FAIL' end || format(' completing someone else''s turn is blocked (%s)', h);
  end;

  -- AC3: not before the due date.
  insert into public.chores (household_id, title, kind, interval_days, member_order, current_index, due_date, created_by)
  values (my_house, 'Check: me, not due', 'rotating', 7, array[me_member, other_mem], 0, current_date + 3, me_member)
  returning id into ch;
  begin
    perform public.complete_chore(ch, current_date, null);
    report := report || E'\nFAIL completed a turn before its due date';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    report := report || E'\n' || case when h = 'not_due_yet' then 'PASS' else 'FAIL' end || format(' completing before the due date is blocked (%s)', h);
  end;

  -- A made-up date doesn't get around it.
  begin
    perform public.complete_chore(ch, current_date + 3, null);
    report := report || E'\nFAIL a date far from today was accepted';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    report := report || E'\n' || case when h = 'bad_date' then 'PASS' else 'FAIL' end || format(' a date 3 days from today is rejected (%s)', h);
  end;

  -- AC4 + AC5: on the due date it completes, advances to the next person, moves the date on a week,
  -- keeps the note, and tells the next person.
  update public.chores set due_date = current_date where id = ch;
  perform public.complete_chore(ch, current_date, '  swapped with Devon  ');
  select * into c from public.chores where id = ch;
  report := report || E'\n' || case when c.member_order[c.current_index + 1] = other_mem then 'PASS' else 'FAIL' end || ' completing advances to the next person';
  report := report || E'\n' || case when c.due_date = current_date + 7 then 'PASS' else 'FAIL' end || format(' next due date is a week later (%s)', c.due_date);
  select count(*) into n from public.chore_completions where chore_id = ch and member_id = me_member and note = 'swapped with Devon';
  report := report || E'\n' || case when n = 1 then 'PASS' else 'FAIL' end || ' completion is in the history with its note';

  -- Two taps don't advance twice: it's no longer my turn.
  begin
    perform public.complete_chore(ch, current_date, null);
    report := report || E'\nFAIL completed the same turn twice';
  exception when others then
    report := report || E'\nPASS a second tap doesn''t advance again';
  end;

  -- AC6: a fixed duty records the completion (even early) but stays with the same person.
  insert into public.chores (household_id, title, kind, interval_days, member_order, current_index, due_date, created_by)
  values (my_house, 'Check: fixed', 'fixed', 7, array[me_member], 0, current_date + 2, me_member)
  returning id into ch;
  perform public.complete_chore(ch, current_date, null);
  select * into c from public.chores where id = ch;
  report := report || E'\n' || case when c.member_order[c.current_index + 1] = me_member then 'PASS' else 'FAIL' end || ' fixed duty stays with the same person';
  select count(*) into n from public.chore_completions where chore_id = ch;
  report := report || E'\n' || case when n = 1 then 'PASS' else 'FAIL' end || ' fixed duty completion is tracked';

  -- Bad rotations are refused.
  begin
    insert into public.chores (household_id, title, kind, member_order, due_date, created_by)
    values (my_house, 'Check: dupes', 'rotating', array[me_member, me_member], current_date, me_member);
    report := report || E'\nFAIL a rotation with the same person twice was allowed';
  exception when others then
    report := report || E'\nPASS a rotation with the same person twice is refused';
  end;
  if outsider is not null then
    begin
      insert into public.chores (household_id, title, kind, member_order, due_date, created_by)
      values (my_house, 'Check: outsider', 'rotating', array[me_member, outsider], current_date, me_member);
      report := report || E'\nFAIL a rotation with someone from another household was allowed';
    exception when others then
      report := report || E'\nPASS a rotation with someone from another household is refused';
    end;
  else
    report := report || E'\nSKIP rotation with an outsider (no other household exists)';
  end if;
  begin
    insert into public.chores (household_id, title, kind, member_order, due_date, created_by)
    values (my_house, 'Check: as someone else', 'fixed', array[me_member], current_date, other_mem);
    report := report || E'\nFAIL adding a chore as someone else was allowed';
  exception when others then
    report := report || E'\nPASS adding a chore as someone else is blocked';
  end;

  -- History and notifications can't be written directly.
  begin
    insert into public.chore_completions (chore_id, household_id, member_id, completed_on)
    values (ch, my_house, me_member, current_date);
    report := report || E'\nFAIL direct completion insert was allowed';
  exception when others then
    report := report || E'\nPASS direct completion insert is blocked';
  end;
  begin
    insert into public.notifications (household_id, member_id, kind, body) values (my_house, other_mem, 'your_turn', 'spoof');
    report := report || E'\nFAIL direct notification insert was allowed';
  exception when others then
    report := report || E'\nPASS direct notification insert is blocked';
  end;

  -- Notifications: mine only, and only read_at changes.
  select count(*) into n from public.notifications where member_id <> me_member;
  report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || format(' I see %s of other people''s notifications', n);
  update public.notifications set read_at = now() where body = 'chores-check';
  get diagnostics n = row_count;
  report := report || E'\n' || case when n = 1 then 'PASS' else 'FAIL' end || ' I can mark my notification read';
  begin
    update public.notifications set body = 'edited' where body = 'chores-check';
    report := report || E'\nFAIL editing a notification''s text was allowed';
  exception when others then
    report := report || E'\nPASS editing a notification''s text is blocked';
  end;

  -- ---- back to the owner: did the right people get told? ----
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.notifications n2 join public.chores c2 on c2.id = n2.chore_id
  where c2.title = 'Check: me, not due' and n2.member_id = other_mem and n2.kind = 'your_turn';
  report := report || E'\n' || case when n = 1 then 'PASS' else 'FAIL' end || ' next person got "It''s your turn"';
  select count(*) into n from public.notifications n2 join public.chores c2 on c2.id = n2.chore_id
  where c2.title = 'Check: other is up' and n2.member_id = other_mem and n2.kind = 'your_turn';
  report := report || E'\n' || case when n = 1 then 'PASS' else 'FAIL' end || ' first person up got "It''s your turn" when the chore was added';
  select count(*) into n from public.notifications n2 join public.chores c2 on c2.id = n2.chore_id
  where c2.household_id = my_house and c2.title like 'Check:%' and n2.member_id = me_member;
  report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || ' nobody is notified about a turn they gave themselves';

  -- ---- become a signed-out visitor ----
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
  begin
    select count(*) into n from public.chores;
    report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || format(' signed-out visitor sees %s chores', n);
  exception when insufficient_privilege then
    report := report || E'\nPASS signed-out visitor is denied chores';
  end;
  begin
    perform public.complete_chore(ch, current_date, null);
    report := report || E'\nFAIL signed-out visitor completed a chore';
  exception when others then
    report := report || E'\nPASS signed-out visitor can''t complete chores';
  end;

  raise exception 'CHORES CHECK (all test writes undone)%', report;
end
$$;
