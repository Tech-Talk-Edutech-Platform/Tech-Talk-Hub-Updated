-- Recurring availability, class records (held / cancelled / rescheduled) and
-- an end to classes that stay "live" after they finish.
--
-- 1. create_tutor_availability_series(): a tutor opens many one-hour slots in
--    one go (several times a day, repeating on chosen weekdays until a date).
--    Each slot follows the same rules as create_tutor_availability(): in the
--    future, and a 15-minute break around every other session. Slots that
--    break a rule are skipped and reported, never half-created. They share an
--    availability_series_id, so the open ones can be removed together
--    (delete_tutor_availability_series()).
-- 2. class_change_log: every reschedule, cancellation and tutor change of a
--    booked class. Cancelling a trial turns its slot back into a "Free Slot",
--    so before this the history was lost.
-- 3. class_records(): one list of booked classes for a date range with a
--    status (upcoming, live, held, not held, cancelled) and whether they were
--    rescheduled. The schedule's "Class records" filters read it.
-- 4. close_stale_classes(): a class the tutor left without pressing End class
--    stayed "live" for ever. Old schedule-only classes ("ongoing" with no
--    classroom) are closed here; classroom rooms are closed by the API server,
--    which first checks nobody is still in the call (notificationEngine.ts).

-- PART 1 ── recurring availability --------------------------------------------

alter table public.calendar_events
  add column if not exists availability_series_id uuid;

create index if not exists calendar_events_series_idx
  on public.calendar_events (availability_series_id)
  where availability_series_id is not null;

create or replace function public.create_tutor_availability_series(
  p_starts timestamptz[],
  p_tutor_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tutor uuid := coalesce(p_tutor_id, auth.uid());
  v_series uuid := gen_random_uuid();
  v_starts timestamptz[];
  v_start timestamptz;
  v_end timestamptz;
  v_created integer := 0;
  v_first timestamptz;
  v_last timestamptz;
  v_skipped jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then
    raise exception 'Sign in to open availability.' using errcode = '42501';
  end if;
  if v_tutor is distinct from auth.uid() and not public.classroom_is_admin() then
    raise exception 'Only admins can open slots for another tutor.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.users
    where id = v_tutor and role = 'tutor' and is_active is not false
  ) then
    raise exception 'Only active tutors can open availability.';
  end if;

  select array_agg(distinct s order by s) into v_starts
  from unnest(p_starts) as s
  where s is not null;
  if v_starts is null then
    raise exception 'Pick at least one day and time.';
  end if;
  if cardinality(v_starts) > 300 then
    raise exception 'That would open % slots. Pick a shorter date range or fewer times (300 at most).',
      cardinality(v_starts);
  end if;

  -- One writer per tutor, as in create_tutor_availability().
  perform pg_advisory_xact_lock(hashtext(v_tutor::text));

  foreach v_start in array v_starts loop
    v_end := v_start + interval '60 minutes';
    if v_start <= now() then
      v_skipped := v_skipped || jsonb_build_object('start', v_start, 'reason', 'past');
      continue;
    end if;
    if v_start > now() + interval '366 days' then
      v_skipped := v_skipped || jsonb_build_object('start', v_start, 'reason', 'too_far');
      continue;
    end if;
    if exists (
      select 1 from public.calendar_events e
      where e.tutor_id = v_tutor
        and e.booking_status <> 'cancelled'
        and v_start < e.end_time + interval '15 minutes'
        and v_end + interval '15 minutes' > e.start_time
    ) then
      v_skipped := v_skipped || jsonb_build_object('start', v_start, 'reason', 'conflict');
      continue;
    end if;

    insert into public.calendar_events (
      title, start_time, end_time, tutor_id, class_type,
      booking_status, session_status, availability_series_id
    ) values (
      'Free Slot', v_start, v_end, v_tutor, 'regular',
      'confirmed', 'scheduled', v_series
    );
    v_created := v_created + 1;
    v_first := least(coalesce(v_first, v_start), v_start);
    v_last := greatest(coalesce(v_last, v_start), v_start);
  end loop;

  return jsonb_build_object(
    'series_id', case when v_created > 0 then v_series end,
    'created', v_created,
    'first_start', v_first,
    'last_start', v_last,
    'skipped', v_skipped
  );
end;
$$;

revoke all on function public.create_tutor_availability_series(timestamptz[], uuid) from public, anon;
grant execute on function public.create_tutor_availability_series(timestamptz[], uuid) to authenticated;

-- Removes the series' slots that are still open (not booked, not started),
-- from p_from on. Booked ones stay: cancel those through their booking.
create or replace function public.delete_tutor_availability_series(
  p_series_id uuid,
  p_from timestamptz default null
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tutor uuid;
  v_count integer;
begin
  select tutor_id into v_tutor
  from public.calendar_events
  where availability_series_id = p_series_id
  limit 1;
  if v_tutor is null then
    raise exception 'That set of slots no longer exists.';
  end if;
  if v_tutor is distinct from auth.uid() and not public.classroom_is_admin() then
    raise exception 'Only the tutor or an admin can remove these slots.' using errcode = '42501';
  end if;

  -- A slot that once held a (since removed or cancelled) trial keeps its row
  -- for that history and is only switched off, as delete_calendar_event()
  -- does; the rest are deleted.
  with open_slots as (
    select e.id,
      exists (select 1 from public.trial_bookings b where b.calendar_event_id = e.id) as has_history
    from public.calendar_events e
    where e.availability_series_id = p_series_id
      and e.title = 'Free Slot'
      and e.class_id is null
      and e.booking_status is distinct from 'cancelled'
      and e.start_time > greatest(now(), coalesce(p_from, now()) - interval '1 second')
      and public.calendar_event_student_reason(e.id) is null
      and not exists (
        select 1 from public.trial_bookings b
        where b.calendar_event_id = e.id and b.removed_at is null and b.status <> 'cancelled'
      )
      and not exists (
        select 1 from public.class_booking_requests r
        where r.calendar_event_id = e.id and r.status in ('pending', 'accepted')
      )
  ),
  hidden as (
    update public.calendar_events e
    set booking_status = 'cancelled'
    where e.id in (select id from open_slots where has_history)
    returning 1
  ),
  gone as (
    delete from public.calendar_events e
    where e.id in (select id from open_slots where not has_history)
    returning 1
  )
  select (select count(*) from hidden) + (select count(*) from gone) into v_count;
  return v_count;
end;
$$;

revoke all on function public.delete_tutor_availability_series(uuid, timestamptz) from public, anon;
grant execute on function public.delete_tutor_availability_series(uuid, timestamptz) to authenticated;


-- PART 2 ── class change log ---------------------------------------------------

create table if not exists public.class_change_log (
  id uuid primary key default gen_random_uuid(),
  calendar_event_id uuid references public.calendar_events(id) on delete set null,
  trial_booking_id uuid references public.trial_bookings(id) on delete set null,
  classroom_session_id uuid references public.classroom_sessions(id) on delete set null,
  change text not null check (change in ('rescheduled', 'cancelled', 'tutor_changed', 'restored')),
  class_type text,
  title text,
  student_name text,
  -- The tutor after the change (before it, for a cancellation).
  tutor_id uuid references public.users(id) on delete set null,
  previous_tutor_id uuid references public.users(id) on delete set null,
  old_start timestamptz,
  new_start timestamptz,
  old_end timestamptz,
  new_end timestamptz,
  reason text,
  changed_by uuid references public.users(id) on delete set null default auth.uid(),
  changed_at timestamptz not null default now()
);

create index if not exists class_change_log_event_idx on public.class_change_log (calendar_event_id);
create index if not exists class_change_log_booking_idx on public.class_change_log (trial_booking_id);
create index if not exists class_change_log_session_idx on public.class_change_log (classroom_session_id);
create index if not exists class_change_log_when_idx on public.class_change_log (coalesce(old_start, changed_at));

alter table public.class_change_log enable row level security;
revoke all on public.class_change_log from public, anon;
grant select on public.class_change_log to authenticated;

drop policy if exists "class changes: admins and the tutor read" on public.class_change_log;
create policy "class changes: admins and the tutor read"
  on public.class_change_log for select to authenticated
  using (
    public.classroom_is_admin()
    or tutor_id = auth.uid()
    or previous_tutor_id = auth.uid()
  );

-- Booked classes only: open slots move about freely.
create or replace function public.calendar_events_log_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_student text;
  v_booking uuid;
begin
  if old.title = 'Free Slot' or new.title = 'Free Slot' then
    return null;
  end if;

  select b.id, b.student_name into v_booking, v_student
  from public.trial_bookings b
  where b.calendar_event_id = new.id and b.removed_at is null
  order by b.created_at desc
  limit 1;

  if new.booking_status = 'cancelled' and old.booking_status is distinct from 'cancelled' then
    insert into public.class_change_log (
      calendar_event_id, trial_booking_id, change, class_type, title, student_name,
      tutor_id, old_start, old_end
    ) values (
      new.id, v_booking, 'cancelled', new.class_type::text, new.title, v_student,
      old.tutor_id, old.start_time, old.end_time
    );
    return null;
  end if;

  if new.start_time is distinct from old.start_time then
    insert into public.class_change_log (
      calendar_event_id, trial_booking_id, change, class_type, title, student_name,
      tutor_id, previous_tutor_id, old_start, new_start, old_end, new_end
    ) values (
      new.id, v_booking, 'rescheduled', new.class_type::text, new.title, v_student,
      new.tutor_id, nullif(old.tutor_id, new.tutor_id), old.start_time, new.start_time,
      old.end_time, new.end_time
    );
  end if;

  if new.tutor_id is distinct from old.tutor_id then
    insert into public.class_change_log (
      calendar_event_id, trial_booking_id, change, class_type, title, student_name,
      tutor_id, previous_tutor_id, old_start, new_start
    ) values (
      new.id, v_booking, 'tutor_changed', new.class_type::text, new.title, v_student,
      new.tutor_id, old.tutor_id, old.start_time, new.start_time
    );
  end if;
  return null;
end;
$$;

drop trigger if exists calendar_events_log_change on public.calendar_events;
create trigger calendar_events_log_change
  after update of start_time, end_time, tutor_id, booking_status on public.calendar_events
  for each row
  execute function public.calendar_events_log_change();

-- A cancelled or removed trial: logged before its slot is released.
create or replace function public.trial_bookings_log_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event public.calendar_events;
  v_cancelled boolean :=
    (new.status = 'cancelled' and old.status is distinct from 'cancelled')
    or (new.removed_at is not null and old.removed_at is null);
  v_restored boolean := new.removed_at is null and old.removed_at is not null;
begin
  if not (v_cancelled or v_restored) then
    return null;
  end if;
  select * into v_event from public.calendar_events where id = new.calendar_event_id;
  insert into public.class_change_log (
    calendar_event_id, trial_booking_id, change, class_type, title, student_name,
    tutor_id, old_start, old_end, reason
  ) values (
    new.calendar_event_id, new.id,
    case when v_restored then 'restored' else 'cancelled' end,
    'trial', 'Trial: ' || new.student_name, new.student_name,
    new.mentor_id, v_event.start_time, v_event.end_time,
    case
      when v_restored then null
      when new.removed_at is not null then
        coalesce(nullif(btrim(concat_ws(' · ', new.removal_reason, new.removal_note)), ''), 'Booking removed')
      else 'Trial cancelled'
    end
  );
  return null;
end;
$$;

drop trigger if exists trial_bookings_log_change on public.trial_bookings;
create trigger trial_bookings_log_change
  after update of status, removed_at on public.trial_bookings
  for each row
  execute function public.trial_bookings_log_change();

-- Classroom classes that aren't on the schedule (group classes and the like).
create or replace function public.classroom_sessions_log_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.calendar_event_id is not null or new.trial_booking_id is not null then
    return null;
  end if;
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    insert into public.class_change_log (
      classroom_session_id, change, class_type, title, tutor_id, old_start
    ) values (
      new.id, 'cancelled', new.class_type::text, new.title, new.tutor_id, old.scheduled_at
    );
  elsif new.scheduled_at is distinct from old.scheduled_at
     and old.scheduled_at is not null
     and new.status = 'scheduled' then
    insert into public.class_change_log (
      classroom_session_id, change, class_type, title, tutor_id, old_start, new_start
    ) values (
      new.id, 'rescheduled', new.class_type::text, new.title, new.tutor_id,
      old.scheduled_at, new.scheduled_at
    );
  end if;
  return null;
end;
$$;

drop trigger if exists classroom_sessions_log_change on public.classroom_sessions;
create trigger classroom_sessions_log_change
  after update of scheduled_at, status on public.classroom_sessions
  for each row
  execute function public.classroom_sessions_log_change();


-- PART 3 ── class records --------------------------------------------------------

-- Status of a booked class, given what the schedule, its classroom and its
-- trial booking say. 'not_held': the time passed with no sign the class ran
-- (nobody opened the room and nobody marked it); it is never used to mark a
-- student absent.
create or replace function public.class_record_status(
  p_booking_status text,
  p_session_status text,
  p_event_started timestamptz,
  p_room_status text,
  p_room_started timestamptz,
  p_trial_status text,
  p_start timestamptz,
  p_end timestamptz
)
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select case
    when p_booking_status = 'cancelled' or p_room_status = 'cancelled' then 'cancelled'
    when p_session_status = 'completed' or p_room_status = 'completed'
      or p_trial_status in ('attended', 'converted', 'lost') then 'held'
    when p_room_status = 'not_completed' or p_trial_status = 'no_show' then 'not_held'
    when (p_session_status = 'ongoing' or p_room_status = 'live')
      and now() < p_end + interval '2 hours' then 'live'
    when now() < p_end then 'upcoming'
    when p_event_started is not null or p_room_started is not null then 'held'
    else 'not_held'
  end
$$;

create or replace function public.class_records(p_from timestamptz, p_to timestamptz)
returns table (
  record_key text,
  source text,
  calendar_event_id uuid,
  trial_booking_id uuid,
  classroom_session_id uuid,
  title text,
  class_type text,
  tutor_id uuid,
  tutor_name text,
  student_name text,
  start_time timestamptz,
  end_time timestamptz,
  status text,
  reschedule_count integer,
  first_start timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  outcome text,
  room_code text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin boolean := public.classroom_is_admin();
  v_marketer boolean := public.is_marketer();
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if p_to <= p_from or p_to - p_from > interval '400 days' then
    raise exception 'Pick a date range of up to a year.';
  end if;

  return query
  -- Booked classes on the schedule (trials, regular and make-up classes).
  select
    'event:' || e.id::text,
    'schedule'::text,
    e.id,
    b.id,
    cs.id,
    e.title,
    coalesce(e.class_type::text, 'regular'),
    e.tutor_id,
    tu.full_name,
    coalesce(b.student_name, att.names),
    e.start_time,
    e.end_time,
    public.class_record_status(e.booking_status, e.session_status, e.started_at,
      cs.status, cs.started_at, b.status, e.start_time, e.end_time),
    coalesce(lg.moves, 0)::integer,
    lg.first_start,
    lg.cancelled_at,
    lg.cancel_reason,
    b.status,
    cs.room_code
  from public.calendar_events e
  left join lateral (
    select tb.* from public.trial_bookings tb
    where tb.calendar_event_id = e.id and tb.removed_at is null and tb.status <> 'cancelled'
    order by tb.created_at desc limit 1
  ) b on true
  left join lateral (
    select s.id, s.status, s.started_at, s.room_code from public.classroom_sessions s
    where s.calendar_event_id = e.id or (b.id is not null and s.trial_booking_id = b.id)
    order by (s.status = 'cancelled'), s.created_at desc limit 1
  ) cs on true
  left join lateral (
    select string_agg(u.full_name, ', ' order by u.full_name) as names
    from public.event_attendance a join public.users u on u.id = a.student_id
    where a.event_id = e.id
  ) att on true
  left join lateral (
    select
      count(*) filter (where l.change = 'rescheduled') as moves,
      min(l.old_start) filter (where l.change = 'rescheduled') as first_start,
      max(l.changed_at) filter (where l.change = 'cancelled') as cancelled_at,
      max(l.reason) filter (where l.change = 'cancelled') as cancel_reason
    from public.class_change_log l
    where l.calendar_event_id = e.id
      and (b.id is null or l.trial_booking_id is null or l.trial_booking_id = b.id)
  ) lg on true
  left join public.users tu on tu.id = e.tutor_id
  where e.title <> 'Free Slot'
    and e.start_time >= p_from and e.start_time < p_to
    and (v_admin or e.tutor_id = v_me or (v_marketer and e.class_type = 'trial'))

  union all

  -- Trials that were cancelled or removed: their slot went back to open.
  select
    'trial:' || b.id::text,
    'trial'::text,
    b.calendar_event_id,
    b.id,
    null::uuid,
    'Trial: ' || b.student_name,
    'trial'::text,
    b.mentor_id,
    tu.full_name,
    b.student_name,
    coalesce(lg.old_start, e.start_time),
    coalesce(lg.old_end, e.end_time),
    'cancelled'::text,
    0,
    null::timestamptz,
    coalesce(b.removed_at, lg.changed_at, b.updated_at),
    coalesce(lg.reason, case when b.removed_at is not null then 'Booking removed' else 'Trial cancelled' end),
    b.status,
    null::text
  from public.trial_bookings b
  left join lateral (
    select l.old_start, l.old_end, l.changed_at, l.reason from public.class_change_log l
    where l.trial_booking_id = b.id and l.change = 'cancelled'
    order by l.changed_at desc limit 1
  ) lg on true
  left join public.calendar_events e on e.id = b.calendar_event_id
  left join public.users tu on tu.id = b.mentor_id
  where (b.status = 'cancelled' or b.removed_at is not null)
    and coalesce(lg.old_start, e.start_time) >= p_from
    and coalesce(lg.old_start, e.start_time) < p_to
    and (v_admin or b.mentor_id = v_me or (v_marketer and public.sales_can_work(b.marketer_id)))

  union all

  -- Classroom classes that aren't on the schedule.
  select
    'room:' || s.id::text,
    'classroom'::text,
    null::uuid,
    null::uuid,
    s.id,
    s.title,
    s.class_type::text,
    s.tutor_id,
    tu.full_name,
    ros.names,
    s.scheduled_at,
    s.scheduled_at + make_interval(mins => coalesce(s.duration_minutes, 60)),
    public.class_record_status(null, null, null, s.status, s.started_at, null,
      s.scheduled_at, s.scheduled_at + make_interval(mins => coalesce(s.duration_minutes, 60))),
    coalesce(lg.moves, 0)::integer,
    lg.first_start,
    lg.cancelled_at,
    null::text,
    null::text,
    s.room_code
  from public.classroom_sessions s
  left join lateral (
    select string_agg(r.display_name, ', ' order by r.position) as names
    from public.classroom_session_students r where r.session_id = s.id
  ) ros on true
  left join lateral (
    select
      count(*) filter (where l.change = 'rescheduled') as moves,
      min(l.old_start) filter (where l.change = 'rescheduled') as first_start,
      max(l.changed_at) filter (where l.change = 'cancelled') as cancelled_at
    from public.class_change_log l where l.classroom_session_id = s.id
  ) lg on true
  left join public.users tu on tu.id = s.tutor_id
  where s.calendar_event_id is null
    and s.trial_booking_id is null
    and s.scheduled_at is not null
    and s.scheduled_at >= p_from and s.scheduled_at < p_to
    and (v_admin or s.tutor_id = v_me)

  order by 11;
end;
$$;

revoke all on function public.class_records(timestamptz, timestamptz) from public, anon;
grant execute on function public.class_records(timestamptz, timestamptz) to authenticated;


-- PART 4 ── classes left "live" ----------------------------------------------------

-- Schedule-only classes marked "ongoing" and never ended: closed two hours
-- after their end time. (Classroom rooms are closed by the API server.)
create or replace function public.close_stale_classes()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  with closed as (
    update public.calendar_events
    set session_status = 'completed',
        ended_at = coalesce(ended_at, end_time)
    where session_status = 'ongoing'
      and end_time + interval '2 hours' < now()
    returning class_id
  ), classes_closed as (
    update public.classes c
    set status = 'completed', ended_at = coalesce(c.ended_at, now())
    from closed
    where c.id = closed.class_id and c.status = 'ongoing'
    returning 1
  )
  select count(*) into v_count from closed;
  return v_count;
end;
$$;

revoke all on function public.close_stale_classes() from public, anon, authenticated;
grant execute on function public.close_stale_classes() to service_role;
