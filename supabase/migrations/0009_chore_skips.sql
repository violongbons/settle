-- Overdue chores: record how late a turn was, and let the creator or an Admin skip a stalled turn.
-- Run in the Supabase dashboard: SQL Editor -> New query -> paste -> Run. Run after 0008_chores.sql.
-- See docs/decisions/0003 and src/lib/chores/rotation.ts (skip, daysLate).

-- History rows now say when the turn was due, whether it was done or skipped, and who recorded it.
-- Rows from before this migration keep nulls for due_on/recorded_by; the app shows them without lateness.
alter table chore_completions
  add column kind        text not null default 'done' check (kind in ('done', 'skipped')),
  add column due_on      date,
  add column recorded_by uuid references members(id);

alter table notifications drop constraint notifications_kind_check;
alter table notifications
  add constraint notifications_kind_check check (kind in ('your_turn', 'chore_done', 'turn_skipped'));

-- Same as 0008, plus due_on and recorded_by on the history row.
create or replace function public.complete_chore(p_chore uuid, p_today date, p_note text default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  c          public.chores;
  me         uuid;
  next_index integer;
  clean_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using hint = 'signed_out';
  end if;
  select * into c from public.chores where id = p_chore for update;
  if not found or not public.is_member(c.household_id) then
    raise exception 'That chore no longer exists.' using hint = 'chore_gone';
  end if;
  me := public.my_member_id(c.household_id);
  if c.member_order[c.current_index + 1] is distinct from me then
    raise exception 'It''s not your turn.' using hint = 'not_your_turn';
  end if;
  -- The app sends its local date. Allow a day either side of the server's (UTC) date for time zones.
  if p_today is null or p_today not between current_date - 1 and current_date + 1 then
    raise exception 'Your device''s date looks wrong.' using hint = 'bad_date';
  end if;
  if c.kind = 'rotating' and p_today < c.due_date then
    raise exception 'Not due until %.', c.due_date using hint = 'not_due_yet';
  end if;
  if length(clean_note) > 500 then
    raise exception 'Note is too long.' using hint = 'note_too_long';
  end if;

  insert into public.chore_completions (chore_id, household_id, member_id, completed_on, note, kind, due_on, recorded_by)
  values (c.id, c.household_id, me, p_today, clean_note, 'done', c.due_date, me);

  -- Next due date: the first scheduled date after today, so a weekly Friday chore stays on Fridays.
  next_index := case when c.kind = 'rotating' then (c.current_index + 1) % cardinality(c.member_order) else c.current_index end;
  update public.chores
  set current_index = next_index,
      due_date = c.due_date + c.interval_days * greatest(1, ceil((p_today - c.due_date + 1)::numeric / c.interval_days)::integer)
  where id = c.id;
  -- (chores_notify_turn tells the next person.)

  -- Everyone else hears it moved on (AC4).
  if c.kind = 'rotating' then
    insert into public.notifications (household_id, member_id, kind, chore_id, body)
    select c.household_id, m.id, 'chore_done', c.id,
           format('%s finished %s; %s is up next.',
                  (select name from public.members where id = me), c.title,
                  (select name from public.members where id = c.member_order[next_index + 1]))
    from public.members m
    where m.household_id = c.household_id and m.id <> me and m.id <> c.member_order[next_index + 1];
  end if;
end
$$;

-- Skip the current turn of a rotating chore without it being done, so one person can't stall everyone
-- behind them. Creator or Admin only (the same people who can edit the chore). Not due yet: the next
-- person takes the same date. Overdue: the next scheduled date on or after today.
create function public.skip_turn(p_chore uuid, p_today date) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  c          public.chores;
  me         uuid;
  skipped    uuid;
  next_index integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using hint = 'signed_out';
  end if;
  select * into c from public.chores where id = p_chore for update;
  if not found or not public.is_member(c.household_id) then
    raise exception 'That chore no longer exists.' using hint = 'chore_gone';
  end if;
  me := public.my_member_id(c.household_id);
  if c.created_by is distinct from me and not public.is_admin(c.household_id) then
    raise exception 'Only the person who added this chore, or an Admin, can skip a turn.' using hint = 'not_allowed';
  end if;
  if c.kind <> 'rotating' then
    raise exception 'Fixed duties can''t be skipped.' using hint = 'not_rotating';
  end if;
  if p_today is null or p_today not between current_date - 1 and current_date + 1 then
    raise exception 'Your device''s date looks wrong.' using hint = 'bad_date';
  end if;

  skipped := c.member_order[c.current_index + 1];
  insert into public.chore_completions (chore_id, household_id, member_id, completed_on, kind, due_on, recorded_by)
  values (c.id, c.household_id, skipped, p_today, 'skipped', c.due_date, me);

  next_index := (c.current_index + 1) % cardinality(c.member_order);
  update public.chores
  set current_index = next_index,
      due_date = c.due_date + c.interval_days * greatest(0, ceil((p_today - c.due_date)::numeric / c.interval_days)::integer)
  where id = c.id;
  -- (chores_notify_turn tells the next person, unless that's the person skipping.)

  -- Tell the skipped person, unless they skipped themselves.
  if skipped is distinct from me then
    insert into public.notifications (household_id, member_id, kind, chore_id, body)
    values (
      c.household_id, skipped, 'turn_skipped', c.id,
      format('%s skipped your turn on %s; %s is up now.',
             (select name from public.members where id = me), c.title,
             (select name from public.members where id = c.member_order[next_index + 1]))
    );
  end if;
end
$$;

revoke execute on function public.skip_turn(uuid, date) from public, anon;
grant execute on function public.skip_turn(uuid, date) to authenticated;
