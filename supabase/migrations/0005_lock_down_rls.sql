-- Replace the "dev open access" policies with household-scoped ones. Run in the Supabase dashboard:
-- SQL Editor -> New query -> paste -> Run. Run after 0004_invites.sql.
--
-- After this, a signed-in user sees only their own household's rows, and signed-out (anon)
-- requests see nothing. Creating households, adding members and joining go through the
-- security-definer functions from 0003/0004, which check the caller themselves.
-- The SQL editor runs as the database owner and bypasses RLS, so supabase/dev scripts still work.

-- ---- helpers ----
-- security definer so they can read members without tripping members' own policies (no recursion).

create function public.is_member(h uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.members where household_id = h and user_id = auth.uid())
$$;

create function public.is_admin(h uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.members where household_id = h and user_id = auth.uid() and role = 'admin'
  )
$$;

-- True when every id is a member of household h (payers, split participants, payment senders).
create function public.all_members_of(h uuid, ids uuid[]) returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1 from unnest(ids) as x(id)
    where not exists (select 1 from public.members m where m.id = x.id and m.household_id = h)
  )
$$;

revoke execute on function public.is_member(uuid) from public, anon;
revoke execute on function public.is_admin(uuid) from public, anon;
revoke execute on function public.all_members_of(uuid, uuid[]) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.is_admin(uuid) to authenticated;
grant execute on function public.all_members_of(uuid, uuid[]) to authenticated;

-- ---- drop the dev policies ----

drop policy "dev open access" on households;
drop policy "dev open access" on members;
drop policy "dev open access" on expenses;
drop policy "dev open access" on exemptions;
drop policy "dev open access" on settlements;

-- Signed-out requests have no business with any table. RLS already blocks them (no anon policies);
-- revoking the grants too means a future policy mistake can't expose data to anon.
revoke all on households, members, expenses, exemptions, settlements, invites from anon;

-- ---- households ----
-- Insert only via create_household(). No delete yet (no UI for it).

create policy "members read their household" on households
  for select to authenticated using (public.is_member(id));

create policy "admins rename their household" on households
  for update to authenticated using (public.is_admin(id)) with check (public.is_admin(id));

-- ---- members ----
-- Insert via create_household() / add_member() / accept_invite(). No direct changes yet.

create policy "members read their household's members" on members
  for select to authenticated using (public.is_member(household_id));

-- ---- expenses ----
-- Anyone in the household can add; only the person who entered an expense can edit or delete it
-- (PRD 7.2). entered_by must be the caller's own member row, so nobody can log as someone else,
-- and the payer and split must belong to the same household.

create policy "members read their household's expenses" on expenses
  for select to authenticated using (public.is_member(household_id));

create policy "members add expenses as themselves" on expenses
  for insert to authenticated
  with check (
    entered_by = public.my_member_id(household_id)
    and public.all_members_of(household_id, array[payer_id] || coalesce(split_among, '{}'))
  );

create policy "enterer edits their expense" on expenses
  for update to authenticated
  using (entered_by = public.my_member_id(household_id))
  with check (
    entered_by = public.my_member_id(household_id)
    and public.all_members_of(household_id, array[payer_id] || coalesce(split_among, '{}'))
  );

create policy "enterer deletes their expense" on expenses
  for delete to authenticated using (entered_by = public.my_member_id(household_id));

-- ---- exemptions ----
-- No household column: scope through the exempt member's household. Admins manage them
-- (Story 10: the household specifies who can opt out).

create policy "members read their household's exemptions" on exemptions
  for select to authenticated
  using (exists (select 1 from members m where m.id = member_id and public.is_member(m.household_id)));

create policy "admins add exemptions" on exemptions
  for insert to authenticated
  with check (exists (select 1 from members m where m.id = member_id and public.is_admin(m.household_id)));

create policy "admins remove exemptions" on exemptions
  for delete to authenticated
  using (exists (select 1 from members m where m.id = member_id and public.is_admin(m.household_id)));

-- ---- settlements ----
-- Only the person who was paid records it. (The table's check constraint already forces
-- recorded_by = to_id; this makes recorded_by the caller.) Payments are a record: no edits.

create policy "members read their household's settlements" on settlements
  for select to authenticated using (public.is_member(household_id));

create policy "payee records a settlement" on settlements
  for insert to authenticated
  with check (
    recorded_by = public.my_member_id(household_id)
    and public.all_members_of(household_id, array[from_id])
  );
