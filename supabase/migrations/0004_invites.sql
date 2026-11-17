-- Invite links. Run in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Run after 0003_membership.sql.
--
-- One shareable link per household (paste it in the group chat). Anyone signed in who has it can
-- join until it expires (7 days) or an admin turns it off. Joining either claims a placeholder
-- member (added by name, user_id null) or adds a new member.

create table invites (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  -- The secret in the link. A random uuid: 122 random bits, unguessable.
  token        uuid not null unique default gen_random_uuid(),
  created_by   uuid references members(id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '7 days',
  revoked_at   timestamptz
);
create index invites_household_idx on invites (household_id, created_at);

-- RLS on with no policies: the table is only reachable through the functions below, which check
-- who's asking. (Unlike the other tables, this one never had "dev open access".)
alter table invites enable row level security;

-- Caller must be an admin of household h.
create function public.require_admin(h uuid) returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.members where household_id = h and user_id = auth.uid() and role = 'admin'
  ) then
    raise exception 'Only an admin can manage invites.' using hint = 'not_admin';
  end if;
end
$$;

-- The household's working link, or no rows.
create function public.active_invite(h uuid) returns table (token uuid, expires_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.require_admin(h);
  return query
    select i.token, i.expires_at from public.invites i
    where i.household_id = h and i.revoked_at is null and i.expires_at > now()
    order by i.created_at desc limit 1;
end
$$;

-- A fresh link. Turns off any older one, so "New link" also cuts off a link that was shared too widely.
create function public.create_invite(h uuid) returns table (token uuid, expires_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.require_admin(h);
  update public.invites set revoked_at = now() where household_id = h and revoked_at is null;
  return query
    with ins as (
      insert into public.invites (household_id, created_by)
      values (h, public.my_member_id(h))
      returning public.invites.token, public.invites.expires_at
    )
    select ins.token, ins.expires_at from ins;
end
$$;

create function public.revoke_invites(h uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.require_admin(h);
  update public.invites set revoked_at = now() where household_id = h and revoked_at is null;
end
$$;

-- What the join page shows. Anyone signed in with the token sees the household's name and the
-- names not yet claimed; nothing else. status: ok | invalid | expired | revoked.
create function public.invite_preview(t uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  inv public.invites;
begin
  select * into inv from public.invites where token = t;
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
-- Returns the household id. Joining a household you're already in is a no-op.
create function public.accept_invite(t uuid, claim_member uuid, new_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  inv public.invites;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using hint = 'signed_out';
  end if;
  select * into inv from public.invites where token = t;
  if not found or inv.revoked_at is not null or inv.expires_at <= now() then
    raise exception 'This invite link no longer works.' using hint = 'invite_unavailable';
  end if;
  if exists (select 1 from public.members where household_id = inv.household_id and user_id = auth.uid()) then
    return inv.household_id;
  end if;
  -- One household per person in the app for now, same rule as create_household.
  if exists (select 1 from public.members where user_id = auth.uid()) then
    raise exception 'You''re already in another household.' using hint = 'already_in_household';
  end if;

  if claim_member is not null then
    -- "and user_id is null" makes two people claiming the same name at once safe: only one update wins.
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

-- Signed-in users only (Supabase grants new functions to anon by default).
revoke execute on function public.require_admin(uuid) from public, anon, authenticated;
revoke execute on function public.active_invite(uuid) from public, anon;
revoke execute on function public.create_invite(uuid) from public, anon;
revoke execute on function public.revoke_invites(uuid) from public, anon;
revoke execute on function public.invite_preview(uuid) from public, anon;
revoke execute on function public.accept_invite(uuid, uuid, text) from public, anon;
grant execute on function public.active_invite(uuid) to authenticated;
grant execute on function public.create_invite(uuid) to authenticated;
grant execute on function public.revoke_invites(uuid) to authenticated;
grant execute on function public.invite_preview(uuid) to authenticated;
grant execute on function public.accept_invite(uuid, uuid, text) to authenticated;
