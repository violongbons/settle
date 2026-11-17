-- Lets the sign-in page say "Sign in to join <household>" to someone who opened an invite link
-- while signed out. Run in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Run after 0005_lock_down_rls.sql.
--
-- Returns only the household's name, and only for a working (not expired, not turned off) link.
-- Anyone holding the link could see this after signing in anyway; nothing else is exposed.
-- Unknown, expired or turned-off links return null, so the page falls back to generic wording.

create function public.invite_household_name(t uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select h.name
  from public.invites i
  join public.households h on h.id = i.household_id
  where i.token = t and i.revoked_at is null and i.expires_at > now()
$$;

-- Signed-out visitors are the point of this one, so anon may call it.
revoke execute on function public.invite_household_name(uuid) from public;
grant execute on function public.invite_household_name(uuid) to anon, authenticated;
