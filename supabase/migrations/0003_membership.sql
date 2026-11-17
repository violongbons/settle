-- Link sign-in accounts to household members. Run in the Supabase dashboard:
-- SQL Editor -> New query -> paste -> Run. Run after 0002_settlements.sql.
--
-- A member with user_id = null is a placeholder: someone an admin added by name who hasn't
-- signed in yet. Expenses can be logged for them; they claim the row when they join (invites, next).

-- One row per person per household. (0001 allowed only one household per account ever;
-- the app shows one household for now, but trips etc. may need more later.)
alter table members drop constraint members_user_id_key;
alter table members add constraint members_household_user_key unique (household_id, user_id);

-- Two "Alex"es in one household would make every split ambiguous.
create unique index members_household_name_key on members (household_id, lower(btrim(name)));
alter table members add constraint members_name_length check (length(btrim(name)) between 1 and 40);
alter table households add constraint households_name_length check (length(btrim(name)) between 1 and 60);

-- The signed-in user's member id in a household, or null. Used by the app now and by RLS policies later.
-- security definer so policies on members can call it without recursing into themselves.
create function public.my_member_id(h uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select id from public.members where household_id = h and user_id = auth.uid()
$$;

-- Create a household with the caller as its Admin, in one step. One function rather than two inserts
-- so that, once RLS is locked down, nobody has to be a member before the household exists.
-- Errors carry a machine-readable `hint` the app maps to friendly messages.
create function public.create_household(household_name text, your_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using hint = 'signed_out';
  end if;
  if length(btrim(coalesce(household_name, ''))) not between 1 and 60 then
    raise exception 'Household name must be 1 to 60 characters.' using hint = 'invalid_household_name';
  end if;
  if length(btrim(coalesce(your_name, ''))) not between 1 and 40 then
    raise exception 'Your name must be 1 to 40 characters.' using hint = 'invalid_name';
  end if;
  -- One household per person in the app for now (the schema allows more).
  if exists (select 1 from public.members where user_id = auth.uid()) then
    raise exception 'You''re already in a household.' using hint = 'already_in_household';
  end if;

  insert into public.households (name) values (btrim(household_name)) returning id into new_id;
  insert into public.members (household_id, name, role, user_id)
  values (new_id, btrim(your_name), 'admin', auth.uid());
  return new_id;
end
$$;

-- Admins add roommates by name before they sign up, so the household is usable from day one.
create function public.add_member(h uuid, member_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  new_id uuid;
begin
  if not exists (
    select 1 from public.members where household_id = h and user_id = auth.uid() and role = 'admin'
  ) then
    raise exception 'Only an admin can add people to this household.' using hint = 'not_admin';
  end if;
  if length(btrim(coalesce(member_name, ''))) not between 1 and 40 then
    raise exception 'Name must be 1 to 40 characters.' using hint = 'invalid_name';
  end if;

  insert into public.members (household_id, name, role) values (h, btrim(member_name), 'member')
  returning id into new_id;
  return new_id;
exception
  when unique_violation then
    raise exception 'Someone in this household already has that name.' using hint = 'duplicate_name';
end
$$;

-- Supabase grants new functions to anon by default; these are for signed-in users only.
revoke execute on function public.my_member_id(uuid) from public, anon;
revoke execute on function public.create_household(text, text) from public, anon;
revoke execute on function public.add_member(uuid, text) from public, anon;
grant execute on function public.my_member_id(uuid) to authenticated;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.add_member(uuid, text) to authenticated;
