-- DEV ONLY: check joining with a code and new device codes (0012_join_with_code.sql).
-- Run in the Supabase SQL editor. It makes two throwaway anonymous accounts, then acts as you (an
-- Admin with an email), as them, and as a signed-out visitor, and reports what was allowed.
--
-- The result appears as an ERROR whose message starts with "JOIN CHECK". That's on purpose: raising
-- an error rolls everything back, including the throwaway accounts and the new invite code, so your
-- current invite keeps working. Read the lines: each should say PASS.
--
-- Needs an Admin who signed in with an email (the person who created the household).

do $$
declare
  me_user   uuid;
  me_member uuid;
  my_house  uuid;
  anon_a    uuid := gen_random_uuid();
  anon_b    uuid := gen_random_uuid();
  a_member  uuid;
  inv_code  text;
  old_code  text;
  dev_code  text;
  dev_code2 text;
  got       uuid;
  j         jsonb;
  n         int;
  h         text;
  report    text := '';
begin
  select m.user_id, m.id, m.household_id into me_user, me_member, my_house
  from public.members m join auth.users u on u.id = m.user_id
  where m.role = 'admin' and not u.is_anonymous
  order by m.created_at limit 1;
  if me_user is null then
    raise exception 'JOIN CHECK: no Admin with an email found. Sign in with your email and create a household first.';
  end if;

  -- Two anonymous accounts, as Supabase would make them on "Join without an email".
  insert into auth.users (id, aud, role, is_anonymous) values
    (anon_a, 'authenticated', 'authenticated', true),
    (anon_b, 'authenticated', 'authenticated', true);

  -- ---- as me ----
  perform set_config('request.jwt.claims', json_build_object('sub', me_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  select code into old_code from public.create_invite(my_house);
  select code into inv_code from public.create_invite(my_house);
  report := report || E'\n' || case when inv_code ~ '^[0-9A-HJKMNP-TV-Z]{8}$' then 'PASS' else 'FAIL' end
    || format(' invite code looks right: %s', inv_code);
  report := report || E'\n' || case when public.invite_preview(old_code) ->> 'status' = 'revoked' then 'PASS' else 'FAIL' end
    || ' making a new code turns off the old one';

  begin
    perform public.create_device_code(me_member);
    report := report || E'\nFAIL a new device code for an email account was allowed';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    report := report || E'\n' || case when h = 'has_email' then 'PASS' else 'FAIL' end
      || format(' no new device code for an email account (%s)', coalesce(h, sqlerrm));
  end;

  -- ---- as anonymous account A ----
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', anon_a, 'role', 'authenticated', 'is_anonymous', true)::text, true);
  perform set_config('role', 'authenticated', true);

  begin
    perform public.create_household('Join check house', 'Join check');
    report := report || E'\nFAIL an anonymous account created a household';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    report := report || E'\n' || case when h = 'needs_email' then 'PASS' else 'FAIL' end
      || format(' anonymous accounts can''t create households (%s)', coalesce(h, sqlerrm));
  end;

  -- Typed loosely: lower case, a dash, O for 0 and so on all still match.
  j := public.invite_preview(lower(substr(inv_code, 1, 4) || '-' || substr(inv_code, 5)));
  report := report || E'\n' || case when j ->> 'status' = 'ok' then 'PASS' else 'FAIL' end
    || ' invite code typed in lower case with a dash still works';

  begin
    got := public.accept_invite(inv_code, null, 'Join check');
    report := report || E'\n' || case when got = my_house then 'PASS' else 'FAIL' end || ' anonymous account joins with the code';
  exception when others then
    report := report || E'\nFAIL anonymous account joins with the code: ' || sqlerrm;
  end;
  select id into a_member from public.members where user_id = anon_a;

  select count(*) into n from public.households;
  report := report || E'\n' || case when n = 1 then 'PASS' else 'FAIL' end
    || format(' anonymous member sees only their household (%s)', n);

  begin
    perform public.create_device_code(me_member);
    report := report || E'\nFAIL a member made a new device code for someone else';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    report := report || E'\n' || case when h = 'not_admin' then 'PASS' else 'FAIL' end
      || format(' members can''t make codes for someone else (%s)', coalesce(h, sqlerrm));
  end;

  begin
    select code into dev_code from public.create_device_code(a_member);
    report := report || E'\nPASS a member makes a new device code for themselves';
  exception when others then
    report := report || E'\nFAIL a member makes a new device code for themselves: ' || sqlerrm;
  end;

  -- ---- as me again: an Admin can make one for them too, which turns off theirs ----
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', me_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin
    select code into dev_code2 from public.create_device_code(a_member);
    report := report || E'\nPASS an Admin makes a new device code for an anonymous member';
  exception when others then
    report := report || E'\nFAIL an Admin makes a new device code for an anonymous member: ' || sqlerrm;
  end;
  report := report || E'\n' || case when public.device_code_preview(dev_code) ->> 'status' = 'expired' then 'PASS' else 'FAIL' end
    || ' the newer device code turns off the older one';

  -- ---- as anonymous account B (the new phone) ----
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', anon_b, 'role', 'authenticated', 'is_anonymous', true)::text, true);
  perform set_config('role', 'authenticated', true);

  begin
    got := public.redeem_device_code(dev_code2);
    report := report || E'\n' || case when got = my_house then 'PASS' else 'FAIL' end || ' new device code moves the member';
  exception when others then
    report := report || E'\nFAIL new device code moves the member: ' || sqlerrm;
  end;
  perform set_config('role', 'postgres', true);
  select count(*) into n from public.members where id = a_member and user_id = anon_b;
  report := report || E'\n' || case when n = 1 then 'PASS' else 'FAIL' end || ' the member now belongs to the new device';
  select count(*) into n from public.members where user_id = anon_a;
  report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || ' the old device is no longer in the household';
  perform set_config('role', 'authenticated', true);

  begin
    perform public.redeem_device_code(dev_code2);
    report := report || E'\nFAIL a new device code worked twice';
  exception when others then
    get stacked diagnostics h = pg_exception_hint;
    report := report || E'\n' || case when h = 'code_unavailable' then 'PASS' else 'FAIL' end
      || format(' a new device code works only once (%s)', coalesce(h, sqlerrm));
  end;

  -- ---- signed out ----
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);

  report := report || E'\n' || case when public.invite_preview(inv_code) ->> 'status' = 'ok' then 'PASS' else 'FAIL' end
    || ' signed-out visitors can preview an invite code';
  begin
    perform public.accept_invite(inv_code, null, 'Join check 2');
    report := report || E'\nFAIL signed-out visitor joined without a session';
  exception when others then
    report := report || E'\nPASS signed-out visitors can''t join without a session';
  end;
  begin
    perform public.create_device_code(a_member);
    report := report || E'\nFAIL signed-out visitor made a new device code';
  exception when others then
    report := report || E'\nPASS signed-out visitors can''t make new device codes';
  end;
  begin
    select count(*) into n from public.device_codes;
    report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end
      || format(' device codes readable while signed out: %s', n);
  exception when others then
    report := report || E'\nPASS device codes not readable while signed out';
  end;

  perform set_config('role', 'postgres', true);
  raise exception 'JOIN CHECK (everything above was rolled back):%', report;
end
$$;
