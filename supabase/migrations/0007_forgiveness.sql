-- Save forgiven balances. Run in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Run after 0006_invite_name_for_sign_in.sql.
--
-- A forgiven balance is a settlements row with kind = 'forgiven': it clears the debt exactly like a
-- payment does, but no money changed hands. The existing rules still apply: only the person owed
-- records it (recorded_by = to_id, enforced by 0002's check and 0005's policy), and nobody edits it.

alter table settlements
  add column kind text not null default 'paid' check (kind in ('paid', 'forgiven'));

-- PRD 7.4: only small balances can be forgiven. Keep in sync with FORGIVE_THRESHOLD_CENTS in
-- src/lib/settlement/calculate.ts.
alter table settlements
  add constraint settlements_forgive_limit check (kind = 'paid' or amount_cents <= 500);
