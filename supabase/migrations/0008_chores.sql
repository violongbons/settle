-- Chores: rotating and fixed duties, completion history, in-app notifications (Story 7, PRD 7.5).
-- Run in the Supabase dashboard: SQL Editor -> New query -> paste -> Run. Run after 0007_forgiveness.sql.
-- Mirrors src/lib/chores/types.ts; the rotation rules match src/lib/chores/rotation.ts.

create table chores (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  title         text not null check (length(btrim(title)) between 1 and 60),
  kind          text not null check (kind in ('rotating', 'fixed')),
  interval_days integer not null default 7 check (interval_days between 1 and 90),
  -- Member ids in turn order. No FK on array elements; the validate trigger checks the household.
  member_order  uuid[] not null,
  -- 0-based index into member_order of whoever is up now (Postgres arrays are 1-based: member_order[current_index + 1]).
  current_index integer not null default 0,
  due_date      date not null,
  created_by    uuid not null references members(id),
  created_at    timestamptz not null default now(),
  check (current_index >= 0 and current_index < cardinality(member_order)),
  check ((kind = 'rotating' and cardinality(member_order) >= 2) or (kind = 'fixed' and cardinality(member_order) = 1))
);
create index chores_household_idx on chores (household_id);

-- Append-only: only complete_chore() writes here.
create table chore_completions (
  id           uuid primary key default gen_random_uuid(),
  chore_id     uuid not null references chores(id) on delete cascade,
  household_id uuid not null references households(id) on delete cascade,
  member_id    uuid not null references members(id),
  completed_on date not null,
  note         text check (note is null or length(note) <= 500),
  created_at   timestamptz not null default now()
);
create index chore_completions_chore_idx on chore_completions (chore_id, created_at desc);

-- In-app only for now; email delivery comes later. Written only by the functions below.
create table notifications (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  member_id    uuid not null references members(id) on delete cascade,
  kind         text not null check (kind in ('your_turn', 'chore_done')),
  -- Kept (as null) when the chore is deleted, so the message still reads right.
  chore_id     uuid references chores(id) on delete set null,
  body         text not null,
  read_at      timestamptz,
  created_at   timestamptz not null default now()
);
create index notifications_member_idx on notifications (member_id, created_at desc);

-- ---- keep member_order honest ----

create function public.chores_validate() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(distinct x) from unnest(new.member_order) as x) <> cardinality(new.member_order) then
    raise exception 'Each person can only be in the rotation once.' using hint = 'duplicate_in_rotation';
  end if;
  if not public.all_members_of(new.household_id, new.member_order || new.created_by) then
    raise exception 'Everyone in the rotation must be in this household.' using hint = 'not_in_household';
  end if;
  return new;
end
$$;

create trigger chores_validate before insert or update on chores
  for each row execute function public.chores_validate();

-- ---- "It's your turn" (AC2) ----
-- Whenever a chore lands on someone new (created, edited, or advanced by complete_chore), tell them.
-- Not when you hand it to yourself.

create function public.chores_notify_turn() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  up uuid := new.member_order[new.current_index + 1];
begin
  if tg_op = 'UPDATE' and up is not distinct from old.member_order[old.current_index + 1] then
    return null;
  end if;
  if exists (select 1 from public.members where id = up and user_id = auth.uid()) then
    return null;
  end if;
  insert into public.notifications (household_id, member_id, kind, chore_id, body)
  values (
    new.household_id, up, 'your_turn', new.id,
    case when new.kind = 'rotating'
      then format('It''s your turn: %s, due %s.', new.title, to_char(new.due_date, 'Dy, Mon FMDD'))
      else format('%s is assigned to you.', new.title)
    end
  );
  return null;
end
$$;

create trigger chores_notify_turn after insert or update on chores
  for each row execute function public.chores_notify_turn();

-- ---- completing a turn (AC3, AC4, AC5, AC6) ----
-- One function so the check, the history row and the advance happen together, and the row lock stops
-- two taps from advancing twice. Errors carry a `hint` the app maps to friendly messages.

create function public.complete_chore(p_chore uuid, p_today date, p_note text default null) returns void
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

  insert into public.chore_completions (chore_id, household_id, member_id, completed_on, note)
  values (c.id, c.household_id, me, p_today, clean_note);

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

revoke execute on function public.complete_chore(uuid, date, text) from public, anon;
grant execute on function public.complete_chore(uuid, date, text) to authenticated;

-- ---- row-level security ----

alter table chores            enable row level security;
alter table chore_completions enable row level security;
alter table notifications     enable row level security;

revoke all on chores, chore_completions, notifications from anon;

-- Chores: anyone in the household can add one (PRD 7.2: logging a chore needs no setup); the person
-- who added it, or an Admin, can edit or delete it. Completing goes through complete_chore().
create policy "members read their household's chores" on chores
  for select to authenticated using (public.is_member(household_id));

create policy "members add chores as themselves" on chores
  for insert to authenticated
  with check (created_by = public.my_member_id(household_id));

create policy "creator or admin edits a chore" on chores
  for update to authenticated
  using (created_by = public.my_member_id(household_id) or public.is_admin(household_id))
  with check (created_by = public.my_member_id(household_id) or public.is_admin(household_id));

create policy "creator or admin deletes a chore" on chores
  for delete to authenticated
  using (created_by = public.my_member_id(household_id) or public.is_admin(household_id));

-- History: read-only to everyone in the household.
revoke insert, update, delete on chore_completions from authenticated;
create policy "members read their household's chore history" on chore_completions
  for select to authenticated using (public.is_member(household_id));

-- Notifications: your own only, and the only change you can make is marking them read.
revoke insert, update, delete on notifications from authenticated;
grant update (read_at) on notifications to authenticated;
create policy "members read their own notifications" on notifications
  for select to authenticated using (member_id = public.my_member_id(household_id));
create policy "members mark their own notifications read" on notifications
  for update to authenticated
  using (member_id = public.my_member_id(household_id))
  with check (member_id = public.my_member_id(household_id));
