-- Notes & documents: shared text notes and PDF uploads (Story 8 as rewritten, PRD 7.9).
-- Run in the Supabase dashboard: SQL Editor -> New query -> paste -> Run. Run after 0010_bills.sql.
-- Mirrors src/lib/docs/types.ts; the limits match src/lib/docs/rules.ts. See docs/decisions/0005.
-- Everyone in the household reads everything; the person who added a note or file, or an Admin, can change or delete it.

create table notes (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  title        text not null check (length(btrim(title)) between 1 and 80),
  body         text not null default '' check (length(body) <= 5000),
  created_by   uuid not null references members(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index notes_household_idx on notes (household_id, updated_at desc);

-- The file itself lives in the private "documents" storage bucket, at <household id>/<random id>.pdf.
create table documents (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  title        text not null check (length(btrim(title)) between 1 and 80),
  file_path    text not null unique check (file_path like household_id::text || '/%.pdf'),
  size_bytes   integer not null check (size_bytes between 1 and 10485760),
  uploaded_by  uuid not null references members(id),
  created_at   timestamptz not null default now()
);
create index documents_household_idx on documents (household_id, created_at desc);

create function public.notes_touch() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

create trigger notes_touch before update on notes
  for each row execute function public.notes_touch();

-- ---- row-level security ----

alter table notes     enable row level security;
alter table documents enable row level security;

revoke all on notes, documents from anon;

-- Only these columns can be written; ids, households and timestamps can't be changed after the fact.
revoke insert, update on notes, documents from authenticated;
grant insert (household_id, title, body, created_by) on notes to authenticated;
grant update (title, body) on notes to authenticated;
grant insert (household_id, title, file_path, size_bytes, uploaded_by) on documents to authenticated;

create policy "members read their household's notes" on notes
  for select to authenticated using (public.is_member(household_id));

create policy "members add notes as themselves" on notes
  for insert to authenticated
  with check (created_by = public.my_member_id(household_id));

create policy "author or admin edits a note" on notes
  for update to authenticated
  using (created_by = public.my_member_id(household_id) or public.is_admin(household_id))
  with check (created_by = public.my_member_id(household_id) or public.is_admin(household_id));

create policy "author or admin deletes a note" on notes
  for delete to authenticated
  using (created_by = public.my_member_id(household_id) or public.is_admin(household_id));

create policy "members read their household's documents" on documents
  for select to authenticated using (public.is_member(household_id));

create policy "members add documents as themselves" on documents
  for insert to authenticated
  with check (uploaded_by = public.my_member_id(household_id));

create policy "uploader or admin deletes a document" on documents
  for delete to authenticated
  using (uploaded_by = public.my_member_id(household_id) or public.is_admin(household_id));

-- ---- the files ----
-- A private bucket: PDFs only, 10 MB each. Files are reached through short-lived signed links.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

-- True when the caller is a member of the household whose folder holds this file. Text comparison,
-- so a malformed path is simply "no" rather than an error.
create function public.in_document_folder(object_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.user_id = auth.uid() and m.household_id::text = (storage.foldername(object_name))[1]
  )
$$;

-- A file can be removed by whoever may delete its documents row (uploader or Admin), or by anyone in the
-- household once that row is gone: the app deletes the row first, and cleans up after a failed upload.
create function public.can_delete_document_file(object_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.in_document_folder(object_name) and (
    not exists (select 1 from public.documents d where d.file_path = object_name)
    or exists (
      select 1 from public.documents d
      where d.file_path = object_name
        and (d.uploaded_by = public.my_member_id(d.household_id) or public.is_admin(d.household_id))
    )
  )
$$;

revoke execute on function public.in_document_folder(text) from public, anon;
revoke execute on function public.can_delete_document_file(text) from public, anon;
grant execute on function public.in_document_folder(text) to authenticated;
grant execute on function public.can_delete_document_file(text) to authenticated;

create policy "members upload to their household's documents" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents' and public.in_document_folder(name));

create policy "members read their household's document files" on storage.objects
  for select to authenticated
  using (bucket_id = 'documents' and public.in_document_folder(name));

create policy "uploader or admin deletes a document file" on storage.objects
  for delete to authenticated
  using (bucket_id = 'documents' and public.can_delete_document_file(name));
