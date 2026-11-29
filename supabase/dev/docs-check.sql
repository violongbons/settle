-- DEV ONLY: check the notes and documents rules from 0011_notes_documents.sql. Run in the Supabase SQL
-- editor after 0011. Like chores-check.sql, it acts as a real signed-in account (and as a signed-out
-- visitor), then reports as an ERROR starting with "DOCS CHECK" so every test write is rolled back.
-- Each line should say PASS (SKIP means the data needed for it isn't there). It checks the tables and the
-- storage access rules' helper functions; uploading a real file is easiest to try in the app.
--
-- Needs a member linked to an account and a second member in the same household (a placeholder is fine).

do $$
declare
  me_user   uuid;
  me_member uuid;
  my_house  uuid;
  other_mem uuid;
  other_hh  uuid;  -- another household, if there is one
  am_admin  boolean;
  mine      uuid;
  theirs    uuid;  -- a note someone else wrote
  doc_path  text;
  n         int;
  report    text := '';
begin
  select m.user_id, m.id, m.household_id into me_user, me_member, my_house
  from public.members m where m.user_id is not null order by m.created_at limit 1;
  if me_user is null then
    raise exception 'DOCS CHECK: no member is linked to an account yet. Sign in and create or join a household first.';
  end if;
  select id into other_mem from public.members where household_id = my_house and id <> me_member order by created_at limit 1;
  if other_mem is null then
    raise exception 'DOCS CHECK: add a second member to your household first (Add a roommate on the home page).';
  end if;
  select id into other_hh from public.households where id <> my_house limit 1;
  select role = 'admin' into am_admin from public.members where id = me_member;
  report := report || E'\n' || case when exists (select 1 from storage.buckets where id = 'documents' and not public) then 'PASS' else 'FAIL' end
    || ' the documents bucket exists and is private';

  -- As the database owner: a note someone else wrote, and a document row (no file needed for these checks).
  insert into public.notes (household_id, title, body, created_by) values (my_house, 'Check: theirs', 'x', other_mem) returning id into theirs;
  doc_path := my_house::text || '/' || gen_random_uuid()::text || '.pdf';
  insert into public.documents (household_id, title, file_path, size_bytes, uploaded_by) values (my_house, 'Check: their PDF', doc_path, 100, other_mem);

  -- ---- become that user ----
  perform set_config('request.jwt.claims', json_build_object('sub', me_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);

  insert into public.notes (household_id, title, body, created_by) values (my_house, 'Check: mine', 'Lease ends Jul 31.', me_member) returning id into mine;
  report := report || E'\nPASS member can write a note';
  update public.notes set body = 'Lease ends Aug 1.' where id = mine;
  get diagnostics n = row_count;
  report := report || E'\n' || case when n = 1 then 'PASS' else 'FAIL' end || ' author can edit their note';
  select count(*) into n from public.notes where id = theirs;
  report := report || E'\n' || case when n = 1 then 'PASS' else 'FAIL' end || ' members can read each other''s notes';

  update public.notes set body = 'edited' where id = theirs;
  get diagnostics n = row_count;
  if am_admin then
    report := report || E'\n' || case when n = 1 then 'PASS' else 'FAIL' end || ' an Admin can edit someone else''s note';
  else
    report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || ' a non-Admin can''t edit someone else''s note';
  end if;
  begin
    update public.notes set created_by = me_member where id = mine;
    report := report || E'\nFAIL a note''s author was changed';
  exception when others then
    report := report || E'\nPASS a note''s author can''t be changed';
  end;
  begin
    insert into public.notes (household_id, title, created_by) values (my_house, 'Check: as someone else', other_mem);
    report := report || E'\nFAIL writing a note as someone else was allowed';
  exception when others then
    report := report || E'\nPASS writing a note as someone else is blocked';
  end;

  -- Documents: the path must be in my household's folder, and I can only add them as myself.
  begin
    insert into public.documents (household_id, title, file_path, size_bytes, uploaded_by)
    values (my_house, 'Check: elsewhere', gen_random_uuid()::text || '/x.pdf', 100, me_member);
    report := report || E'\nFAIL a document outside the household''s folder was saved';
  exception when others then
    report := report || E'\nPASS a document must be in its household''s folder';
  end;
  begin
    insert into public.documents (household_id, title, file_path, size_bytes, uploaded_by)
    values (my_house, 'Check: huge', my_house::text || '/huge.pdf', 20000000, me_member);
    report := report || E'\nFAIL a document over 10 MB was saved';
  exception when others then
    report := report || E'\nPASS documents are limited to 10 MB';
  end;
  report := report || E'\n' || case when public.in_document_folder(doc_path) then 'PASS' else 'FAIL' end || ' I can reach files in my household''s folder';
  if other_hh is not null then
    report := report || E'\n' || case when not public.in_document_folder(other_hh::text || '/x.pdf') then 'PASS' else 'FAIL' end
      || ' I can''t reach another household''s files';
  else
    report := report || E'\nSKIP another household''s files (no other household exists)';
  end if;
  report := report || E'\n' || case when not public.in_document_folder('not-a-folder.pdf') then 'PASS' else 'FAIL' end || ' a malformed path is refused, not an error';
  report := report || E'\n' || case when public.can_delete_document_file(doc_path) = am_admin then 'PASS' else 'FAIL' end
    || ' only the uploader or an Admin can delete someone''s file';

  delete from public.documents where file_path = doc_path;
  get diagnostics n = row_count;
  report := report || E'\n' || case when (n = 1) = am_admin then 'PASS' else 'FAIL' end || ' only the uploader or an Admin can delete a document';

  -- ---- become a signed-out visitor ----
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
  begin
    select count(*) into n from public.notes;
    report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || format(' signed-out visitor sees %s notes', n);
  exception when insufficient_privilege then
    report := report || E'\nPASS signed-out visitor is denied notes';
  end;
  begin
    select count(*) into n from public.documents;
    report := report || E'\n' || case when n = 0 then 'PASS' else 'FAIL' end || format(' signed-out visitor sees %s documents', n);
  exception when insufficient_privilege then
    report := report || E'\nPASS signed-out visitor is denied documents';
  end;

  raise exception 'DOCS CHECK (all test writes undone)%', report;
end
$$;
