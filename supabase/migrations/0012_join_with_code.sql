-- Join with a code, no email needed. Run in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Run after 0011_notes_documents.sql. Also turn on Authentication -> Sign In / Providers ->
-- "Allow anonymous sign-ins", or joining fails with a message saying so. See docs/decisions/0006.
--
-- The person who creates a household still signs in by email. Everyone they invite joins with the
-- household's invite code (or its link, which carries the same code) and gets a Supabase anonymous
-- account: signed in, but with no email. That account lives only in the browser where they joined,
-- so a "new device" code moves a member onto another phone or browser.
--
-- Codes are 8 characters from Crockford's base32 (no I, L, O or U), shown as ABCD-EFGH. Typing O
-- for 0 or I/L for 1 still works. 40 random bits: guessing a live code isn't practical.
--
-- Invite links from before this migration (/join/<uuid>) stop working; the admin sees a new link.

-- ---- helpers ----

-- True when the caller signed in anonymously (no email).
create function public.is_anonymous() returns boolean
language sql stable set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
$$;

-- A fresh 8-character code. The randomness comes from gen_random_uuid(); bytes 6 and 8 carry the
-- uuid's fixed version/variant bits, so they're skipped. 256 is a multiple of 32, so no bias.
create function public.new_code() returns text
language plpgsql volatile set search_path = ''
as $$
declare
  alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  b bytea := uuid_send(gen_random_uuid());
  result text := '';
  i int;
begin
  foreach i in array array[0, 1, 2, 3, 4, 5, 7, 9] loop
    result := result || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return result;
end
$$;

-- What someone typed, as stored: no dashes or spaces, upper case, O read as 0 and I/L as 1.
-- Same rules as normalizeCode() in src/lib/settlement/codes.ts.
create function public.normalize_code(t text) returns text
language sql immutable set search_path = ''
as $$
  select translate(upper(regexp_replace(coalesce(t, ''), '[^0-9A-Za-z]', '', 'g')), 'OIL', '011')
$$;

-- ---- only email accounts create households ----
-- An anonymous account can't sign back in anywhere else, so it shouldn't own a household; and
-- anyone can make one, so this also stops strangers filling the database with households.

create or replace function public.create_household(household_name text, your_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using hint = 'signed_out';
  end if;
  if public.is_anonymous() then
    raise exception 'Sign in with your email to create a household.' using hint = 'needs_email';
  end if;
  if length(btrim(coalesce(household_name, ''))) not between 1 and 60 then
    raise exception 'Household name must be 1 to 60 characters.' using hint = 'invalid_household_name';
  end if;
  if length(btrim(coalesce(your_name, ''))) not between 1 and 40 then
    raise exception 'Your name must be 1 to 40 characters.' using hint = 'invalid_name';
  end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then
    raise exception 'You''re already in a household.' using hint = 'already_in_household';
  end if;

  insert into public.households (name) values (btrim(household_name)) returning id into new_id;
  insert into public.members (household_id, name, role, user_id)
  values (new_id, btrim(your_name), 'admin', auth.uid());
  return new_id;
end
$$;

-- ---- invites: a short code instead of a uuid token ----

drop function public.invite_household_name(uuid);
drop function public.invite_preview(uuid);
drop function public.accept_invite(uuid, uuid, text);
drop function public.active_invite(uuid);
drop function public.create_invite(uuid);

alter table invites add column code text;
update invites set code = public.new_code();
alter table invites alter column code set not null;
alter table invites alter column code set default public.new_code();
alter table invites add constraint invites_code_key unique (code);
alter table invites drop column token;

create function public.active_invite(h uuid) returns table (code text, expires_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.require_admin(h);
  return query
    select i.code, i.expires_at from public.invites i
    where i.household_id = h and i.revoked_at is null and i.expires_at > now()
    order by i.created_at desc limit 1;
end
$$;

-- A fresh code. Turns off any older one, so "New code" also cuts off one that was shared too widely.
create function public.create_invite(h uuid) returns table (code text, expires_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  inv public.invites;
begin
  perform public.require_admin(h);
  update public.invites set revoked_at = now() where household_id = h and revoked_at is null;
  -- A clash with an existing code is about one in a trillion; try again rather than fail.
  for attempt in 1..5 loop
    begin
      insert into public.invites (household_id, created_by) values (h, public.my_member_id(h))
      returning * into inv;
      return query select inv.code, inv.expires_at;
      return;
    exception when unique_violation then
      null;
    end;
  end loop;
  raise exception 'Couldn''t make a new code. Try again.';
end
$$;

-- What the join page shows. Anyone holding the code sees the household's name and the names not yet
-- claimed, signed in or not (the join page is shown before anyone has an account). Nothing else.
-- status: ok | invalid | expired | revoked.
create function public.invite_preview(c text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  inv public.invites;
begin
  select * into inv from public.invites where code = public.normalize_code(c);
  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;
  if inv.revoked_at is not null then
    return jsonb_build_object('status', 'revoked');
  end if;
  if inv.expires_at <= now() then
    return jsonb_build_object('status', 'expired');
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'household_name', (select name from public.households where id = inv.household_id),
    'already_member', exists (
      select 1 from public.members where household_id = inv.household_id and user_id = auth.uid()
    ),
    'in_other_household', exists (
      select 1 from public.members where household_id <> inv.household_id and user_id = auth.uid()
    ),
    'placeholders', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name) order by m.created_at)
      from public.members m where m.household_id = inv.household_id and m.user_id is null
    ), '[]'::jsonb)
  );
end
$$;

-- Join: claim placeholder `claim_member`, or (when it's null) join as a new member named `new_name`.
-- The caller must be signed in, by email or anonymously (the app signs them in anonymously first).
-- Returns the household id. Joining a household you're already in is a no-op.
create function public.accept_invite(c text, claim_member uuid, new_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  inv public.invites;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using hint = 'signed_out';
  end if;
  select * into inv from public.invites where code = public.normalize_code(c);
  if not found or inv.revoked_at is not null or inv.expires_at <= now() then
    raise exception 'This invite code no longer works.' using hint = 'invite_unavailable';
  end if;
  if exists (select 1 from public.members where household_id = inv.household_id and user_id = auth.uid()) then
    return inv.household_id;
  end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then
    raise exception 'You''re already in another household.' using hint = 'already_in_household';
  end if;

  if claim_member is not null then
    update public.members set user_id = auth.uid()
    where id = claim_member and household_id = inv.household_id and user_id is null;
    if not found then
      raise exception 'Someone already claimed that name.' using hint = 'name_taken';
    end if;
  else
    if length(btrim(coalesce(new_name, ''))) not between 1 and 40 then
      raise exception 'Name must be 1 to 40 characters.' using hint = 'invalid_name';
    end if;
    begin
      insert into public.members (household_id, name, role, user_id)
      values (inv.household_id, btrim(new_name), 'member', auth.uid());
    exception
      when unique_violation then
        raise exception 'Someone in this household already has that name.' using hint = 'duplicate_name';
    end;
  end if;
  return inv.household_id;
end
$$;

-- ---- new device codes ----
-- An anonymous account can't sign in again on another device. A new device code, made by the member
-- (on the device they still have) or by an Admin (when they've lost it), moves their member onto
-- whatever account redeems it: usually a fresh anonymous one on the new device. Single use, 24 hours.
-- The old device is left signed in to an account with no household.

create table device_codes (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references members(id) on delete cascade,
  code       text not null unique default public.new_code(),
  created_by uuid references members(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '1 day',
  used_at    timestamptz
);
create index device_codes_member_idx on device_codes (member_id, created_at);

-- Like invites: RLS on with no policies, reachable only through the functions below. Supabase grants
-- new tables to anon and authenticated by default; take that away too, so a direct query is refused.
alter table device_codes enable row level security;
revoke all on table device_codes from anon, authenticated;

create function public.create_device_code(m uuid) returns table (code text, expires_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  target public.members;
  dc public.device_codes;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using hint = 'signed_out';
  end if;
  select * into target from public.members where id = m;
  -- "Not found" and "not allowed" look the same, so ids from other households reveal nothing.
  if not found or (target.user_id is distinct from auth.uid() and not public.is_admin(target.household_id)) then
    raise exception 'Only an admin can make a code for someone else.' using hint = 'not_admin';
  end if;
  if target.user_id is null then
    raise exception 'They haven''t joined yet.' using hint = 'not_joined';
  end if;
  if not exists (select 1 from auth.users u where u.id = target.user_id and u.is_anonymous) then
    raise exception 'They sign in with their email.' using hint = 'has_email';
  end if;

  -- One working code per member: a new one turns off the last.
  update public.device_codes set expires_at = now()
  where member_id = m and used_at is null and device_codes.expires_at > now();
  for attempt in 1..5 loop
    begin
      insert into public.device_codes (member_id, created_by)
      values (m, public.my_member_id(target.household_id))
      returning * into dc;
      return query select dc.code, dc.expires_at;
      return;
    exception when unique_violation then
      null;
    end;
  end loop;
  raise exception 'Couldn''t make a new code. Try again.';
end
$$;

-- What the join page shows for a new device code. status: ok | invalid | expired | used.
-- caller_in_household: the device opening it is already signed in to a household.
create function public.device_code_preview(c text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  dc public.device_codes;
begin
  select * into dc from public.device_codes where code = public.normalize_code(c);
  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;
  if dc.used_at is not null then
    return jsonb_build_object('status', 'used');
  end if;
  if dc.expires_at <= now() then
    return jsonb_build_object('status', 'expired');
  end if;
  return jsonb_build_object(
    'status', 'ok',
    'member_name', (select name from public.members where id = dc.member_id),
    'household_name', (
      select h.name from public.households h join public.members mm on mm.household_id = h.id
      where mm.id = dc.member_id
    ),
    'caller_in_household', exists (select 1 from public.members where user_id = auth.uid())
  );
end
$$;

-- Move the code's member onto the caller's account. Returns the household id.
create function public.redeem_device_code(c text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  dc public.device_codes;
  h uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using hint = 'signed_out';
  end if;
  -- Locked so the same code can't be redeemed twice at once.
  select * into dc from public.device_codes where code = public.normalize_code(c) for update;
  if not found or dc.used_at is not null or dc.expires_at <= now() then
    raise exception 'This code no longer works.' using hint = 'code_unavailable';
  end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then
    raise exception 'This device is already signed in to a household.' using hint = 'already_in_household';
  end if;

  update public.members set user_id = auth.uid() where id = dc.member_id returning household_id into h;
  update public.device_codes set used_at = now() where id = dc.id;
  return h;
end
$$;

-- ---- grants ----
-- Supabase grants new functions to anon by default. The previews are for signed-out visitors too;
-- everything else needs a session (an anonymous one counts).
revoke execute on function public.is_anonymous() from public, anon;
revoke execute on function public.new_code() from public, anon, authenticated;
revoke execute on function public.normalize_code(text) from public, anon, authenticated;
revoke execute on function public.active_invite(uuid) from public, anon;
revoke execute on function public.create_invite(uuid) from public, anon;
revoke execute on function public.invite_preview(text) from public;
revoke execute on function public.accept_invite(text, uuid, text) from public, anon;
revoke execute on function public.create_device_code(uuid) from public, anon;
revoke execute on function public.device_code_preview(text) from public;
revoke execute on function public.redeem_device_code(text) from public, anon;
grant execute on function public.is_anonymous() to authenticated;
grant execute on function public.active_invite(uuid) to authenticated;
grant execute on function public.create_invite(uuid) to authenticated;
grant execute on function public.invite_preview(text) to anon, authenticated;
grant execute on function public.accept_invite(text, uuid, text) to authenticated;
grant execute on function public.create_device_code(uuid) to authenticated;
grant execute on function public.device_code_preview(text) to anon, authenticated;
grant execute on function public.redeem_device_code(text) to authenticated;
