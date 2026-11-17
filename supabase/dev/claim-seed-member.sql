-- DEV ONLY: link your sign-in to a member of the sample household from seed.sql, so you can use
-- the sample data while signed in. Seed members are placeholders (no account linked).
--
-- 1. Sign in to the app once, so your account exists.
-- 2. Change the email (and the member name, if you want to be someone else) below.
-- 3. Run this in the Supabase SQL editor, then reload the app.
--
-- If you already created your own household in the app, the app keeps showing that one
-- (it shows your oldest membership). Delete it first if you'd rather see the sample:
--   delete from households where id = (select household_id from members m join auth.users u on u.id = m.user_id
--                                       where u.email = 'you@example.com' order by m.created_at limit 1);

update public.members m
set user_id = u.id
from auth.users u, public.households h
where u.email = 'you@example.com'   -- your sign-in email
  and m.name = 'Alex'               -- who you want to be: Alex (admin), Priya, Devon or Sam
  and h.name = 'Maple Street House'
  and m.household_id = h.id
  and m.user_id is null
returning m.name as claimed_member, h.name as household;
