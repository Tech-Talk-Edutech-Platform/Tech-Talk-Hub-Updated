-- Tutors say when they can't teach, and hear about every booking.
--
-- On 27 Nov a trial was booked with a tutor at 9 AM, an hour he had never
-- opened, because the booking screens counted "nothing on the calendar" as
-- free. And the tutor's "New trial booked with you" notification was never
-- shown: no screen read the notifications table.
--
-- 1. Status, like Slack. A tutor marks themselves unavailable (for an hour,
--    the rest of the day, chosen dates, or until they turn it back on). While
--    they are, nobody can book them: not sales, not an admin, not the website,
--    not a student request. Their open slots are paused, not deleted, and are
--    bookable again once they're available.
-- 2. Notifications. Tutors can read their own notifications (the dashboard's
--    bell, live through Realtime), and every way a booking reaches a tutor
--    leaves one. The tutor's booking email no longer depends on the family
--    having an email address (trial_bookings.tutor_email_sent_at).

-- PART 1 ── unavailable periods ------------------------------------------------

create table if not exists public.tutor_unavailability (
  id uuid primary key default gen_random_uuid(),
  tutor_id uuid not null references public.users (id) on delete cascade,
  starts_at timestamptz not null default now(),
  -- Null: until they turn it back on.
  ends_at timestamptz,
  -- Their status text, e.g. "At a workshop". Staff see it when booking.
  note text check (note is null or char_length(note) <= 100),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  constraint tutor_unavailability_order check (ends_at is null or ends_at > starts_at)
);

comment on table public.tutor_unavailability is
  'Times a tutor said they can''t teach. Nobody can book them then; their open slots are paused.';

create index if not exists tutor_unavailability_tutor_idx
  on public.tutor_unavailability (tutor_id, starts_at);

alter table public.tutor_unavailability enable row level security;

-- Read: the tutor, admins and the sales team. Changes go through the
-- functions below.
drop policy if exists tutor_unavailability_read on public.tutor_unavailability;
create policy tutor_unavailability_read on public.tutor_unavailability
  for select to authenticated
  using (
    tutor_id = auth.uid()
    or public.classroom_is_admin()
    or public.is_marketer()
  );

revoke all on public.tutor_unavailability from anon;
revoke insert, update, delete on public.tutor_unavailability from authenticated;
grant select on public.tutor_unavailability to authenticated;

-- Whether the tutor said they're unavailable at any moment of [start, end).
create or replace function public.tutor_is_unavailable(
  p_tutor uuid,
  p_start timestamptz,
  p_end timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.tutor_unavailability t
    where t.tutor_id = p_tutor
      and t.starts_at < p_end
      and (t.ends_at is null or t.ends_at > p_start)
  );
$$;

revoke all on function public.tutor_is_unavailable(uuid, timestamptz, timestamptz)
  from public, anon, authenticated;

-- "Tutor Justin"
create or replace function public.tutor_display_name(p_tutor uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select nullif(btrim(u.full_name), '') from public.users u where u.id = p_tutor),
    'This tutor'
  );
$$;

revoke all on function public.tutor_display_name(uuid) from public, anon, authenticated;

-- Who may change a tutor's status: the tutor, or an admin.
create or replace function public.tutor_status_target(p_tutor uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_tutor uuid := coalesce(p_tutor, auth.uid());
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.users
    where id = v_tutor and role = 'tutor' and is_active is distinct from false
  ) then
    raise exception 'Only tutors have an availability status.' using errcode = '22023';
  end if;
  if v_tutor <> auth.uid() and not public.classroom_is_admin() then
    raise exception 'Only the tutor or an admin can change this.' using errcode = '42501';
  end if;
  return v_tutor;
end;
$$;

revoke all on function public.tutor_status_target(uuid) from public, anon, authenticated;

-- Marks the tutor (the caller, unless an admin names one) unavailable from
-- p_starts_at (default now) to p_ends_at (null: until they turn it back on).
-- `booked` counts the classes and trials they already have then: those stay
-- booked, and the admins are told so they can move them.
create or replace function public.set_tutor_unavailable(
  p_starts_at timestamptz default null,
  p_ends_at timestamptz default null,
  p_note text default null,
  p_tutor uuid default null
)
returns table (id uuid, booked integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_tutor uuid := public.tutor_status_target(p_tutor);
  v_start timestamptz := greatest(coalesce(p_starts_at, now()), now());
  v_note text := left(nullif(btrim(p_note), ''), 100);
  v_id uuid;
  v_booked integer;
  v_zone text;
begin
  if p_ends_at is not null and p_ends_at <= v_start then
    raise exception 'Pick an end time after the start.' using errcode = '22023';
  end if;
  if v_start > now() + interval '365 days'
     or p_ends_at > now() + interval '400 days' then
    raise exception 'Pick a time within the next year.' using errcode = '22023';
  end if;

  insert into public.tutor_unavailability (tutor_id, starts_at, ends_at, note)
  values (v_tutor, v_start, p_ends_at, v_note)
  returning tutor_unavailability.id into v_id;

  select count(*)::integer into v_booked
  from public.calendar_events e
  where e.tutor_id = v_tutor
    and e.title <> 'Free Slot'
    and e.booking_status is distinct from 'cancelled'
    and e.end_time > now()
    and e.start_time < coalesce(p_ends_at, 'infinity'::timestamptz)
    and e.end_time > v_start;

  if v_booked > 0 then
    select u.time_zone into v_zone from public.users u where u.id = v_tutor;
    insert into public.notifications (user_id, message, read, created_at)
    select a.id,
           public.tutor_display_name(v_tutor) || ' is unavailable from '
             || public.trial_time_text(v_start, v_zone)
             || case
                  when p_ends_at is null then ' until further notice'
                  else ' to ' || public.trial_time_text(p_ends_at, v_zone)
                end
             || ' but has ' || v_booked
             || case when v_booked = 1 then ' class' else ' classes' end
             || ' booked then. Move or reassign '
             || case when v_booked = 1 then 'it' else 'them' end || '.',
           false,
           now()
    from public.users a
    where a.role in ('owner', 'operations_admin')
      and a.is_active is distinct from false;
  end if;

  return query select v_id, v_booked;
end;
$$;

revoke all on function public.set_tutor_unavailable(timestamptz, timestamptz, text, uuid)
  from public, anon;
grant execute on function public.set_tutor_unavailable(timestamptz, timestamptz, text, uuid)
  to authenticated;

-- Available again. With p_id, ends (or, if it hasn't started, removes) that
-- one period; without, ends every period covering now. Later ones stay.
create or replace function public.set_tutor_available(
  p_id uuid default null,
  p_tutor uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tutor uuid := public.tutor_status_target(p_tutor);
  v_ended integer;
  v_removed integer;
begin
  delete from public.tutor_unavailability t
  where t.tutor_id = v_tutor
    and t.starts_at >= now()
    and p_id is not null
    and t.id = p_id;
  get diagnostics v_removed = row_count;

  update public.tutor_unavailability t
  set ends_at = now()
  where t.tutor_id = v_tutor
    and t.starts_at < now()
    and (t.ends_at is null or t.ends_at > now())
    and (p_id is null or t.id = p_id);
  get diagnostics v_ended = row_count;

  return v_removed + v_ended;
end;
$$;

revoke all on function public.set_tutor_available(uuid, uuid) from public, anon;
grant execute on function public.set_tutor_available(uuid, uuid) to authenticated;

-- PART 2 ── nobody books an unavailable tutor ---------------------------------

-- The backstop for every path that puts a class or trial on a tutor's
-- calendar (book_trial, book_trial_at, the website, the schedule's reassign,
-- accepting a student's request, the old /calendar page): a new booking, or a
-- class moved to another tutor or time, can't land in their unavailable time.
-- Open slots ("Free Slot") are fine: they're paused until the tutor is back.
create or replace function public.calendar_events_respect_unavailability()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.tutor_id is null
     or new.title = 'Free Slot'
     or new.booking_status = 'cancelled'
     or new.end_time <= now() then
    return new;
  end if;
  -- An existing class edited in place (renamed, merged) isn't a new booking.
  if tg_op = 'UPDATE'
     and old.title is distinct from 'Free Slot'
     and old.booking_status is distinct from 'cancelled'
     and old.tutor_id is not distinct from new.tutor_id
     and old.start_time = new.start_time
     and old.end_time = new.end_time then
    return new;
  end if;
  if public.tutor_is_unavailable(new.tutor_id, new.start_time, new.end_time) then
    raise exception '% is unavailable then. Pick another time or tutor.',
      public.tutor_display_name(new.tutor_id)
      using errcode = 'P0001', hint = 'tutor_unavailable';
  end if;
  return new;
end;
$$;

revoke all on function public.calendar_events_respect_unavailability()
  from public, anon, authenticated;

drop trigger if exists calendar_events_respect_unavailability on public.calendar_events;
create trigger calendar_events_respect_unavailability
  before insert or update of tutor_id, start_time, end_time, title, booking_status
  on public.calendar_events
  for each row execute function public.calendar_events_respect_unavailability();

-- Students can't ask for a class in their tutor's unavailable time.
create or replace function public.class_booking_requests_respect_unavailability()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.tutor_id is not null
     and new.requested_start is not null
     and public.tutor_is_unavailable(
       new.tutor_id,
       new.requested_start,
       coalesce(new.requested_end, new.requested_start + interval '1 hour')
     ) then
    raise exception 'Your tutor is unavailable then. Pick another time.'
      using errcode = 'P0001', hint = 'tutor_unavailable';
  end if;
  return new;
end;
$$;

revoke all on function public.class_booking_requests_respect_unavailability()
  from public, anon, authenticated;

drop trigger if exists class_booking_requests_respect_unavailability
  on public.class_booking_requests;
create trigger class_booking_requests_respect_unavailability
  before insert on public.class_booking_requests
  for each row execute function public.class_booking_requests_respect_unavailability();

-- Who can take a trial at a given time, now with the tutor's status. An
-- unavailable tutor has no open slot and reads as busy too, so a screen from
-- before this migration never offers them.
drop function if exists public.trial_tutor_availability(timestamptz, integer);
create function public.trial_tutor_availability(
  p_start timestamptz,
  p_minutes integer default 60
)
returns table (
  mentor_id uuid,
  slot_id uuid,
  busy boolean,
  time_zone text,
  unavailable boolean,
  unavailable_until timestamptz,
  unavailable_note text
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_end timestamptz :=
    p_start + make_interval(mins => greatest(15, least(coalesce(p_minutes, 60), 240)));
begin
  if not (public.classroom_is_admin() or public.is_marketer()) then
    raise exception 'Only the sales team and admins can see tutor availability.'
      using errcode = '42501';
  end if;
  if p_start is null then
    return;
  end if;

  return query
  select
    u.id,
    case
      when away.id is null then (
        select e.id
        from public.calendar_events e
        where e.tutor_id = u.id
          and e.title = 'Free Slot'
          and e.class_id is null
          and e.booking_status is distinct from 'cancelled'
          and e.start_time = p_start
          and not exists (
            select 1 from public.trial_bookings b
            where b.calendar_event_id = e.id
              and b.removed_at is null
              and b.status <> 'cancelled'
          )
        order by e.created_at
        limit 1
      )
    end,
    away.id is not null or exists (
      select 1
      from public.calendar_events e
      where e.tutor_id = u.id
        and e.title <> 'Free Slot'
        and e.booking_status is distinct from 'cancelled'
        and e.start_time < v_end + interval '15 minutes'
        and e.end_time > p_start - interval '15 minutes'
    ),
    coalesce(u.time_zone, 'Africa/Nairobi'),
    away.id is not null,
    away.ends_at,
    away.note
  from public.users u
  left join lateral (
    select t.id, t.ends_at, t.note
    from public.tutor_unavailability t
    where t.tutor_id = u.id
      and t.starts_at < v_end
      and (t.ends_at is null or t.ends_at > p_start)
    order by t.ends_at desc nulls first
    limit 1
  ) away on true
  where u.role = 'tutor'
    and u.is_active is not false;
end;
$$;

revoke all on function public.trial_tutor_availability(timestamptz, integer) from public, anon;
grant execute on function public.trial_tutor_availability(timestamptz, integer) to authenticated;

-- Website bookings that miss every slot: as in 20261125120000, plus tutors
-- who are unavailable then are skipped (the trial goes to another tutor, or
-- waits in the admins' queue).
create or replace function public.leads_assign_any_tutor()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start timestamptz;
  v_end timestamptz;
  v_category text;
  v_student text;
  v_tutor record;
  v_event uuid;
begin
  if new.assigned_tutor_id is not null
     or new.class_date is null
     or new.class_time is null then
    return null;
  end if;
  v_start := (new.class_date + new.class_time) at time zone 'Africa/Nairobi';
  v_end := v_start + interval '1 hour';
  if v_start < now() + interval '2 hours' or v_start > now() + interval '180 days' then
    return null;
  end if;
  if exists (
    select 1 from public.trial_bookings
    where lead_id = new.id and removed_at is null and status = 'scheduled'
  ) then
    return null;
  end if;

  select id into v_category from public.grade_categories
  where new.grade = any (grades)
  order by sort_order
  limit 1;
  v_student := coalesce(nullif(btrim(new.student_name), ''), 'Trial student');

  begin
    for v_tutor in
      select
        u.id,
        nullif(btrim(u.personal_meet_link), '') as meet_link,
        u.time_zone
      from public.users u
      where u.role = 'tutor'
        and u.is_active is not false
        and not public.tutor_is_unavailable(u.id, v_start, v_end)
        -- A tutor with no programs set takes every program.
        and (
          v_category is null
          or not exists (select 1 from public.mentor_grade_categories m where m.mentor_id = u.id)
          or exists (
            select 1 from public.mentor_grade_categories m
            where m.mentor_id = u.id and m.category_id = v_category
          )
        )
        -- Inside the tutor's day.
        and (v_start at time zone coalesce(u.time_zone, 'Africa/Nairobi'))::time >= time '07:00'
        and (v_end at time zone coalesce(u.time_zone, 'Africa/Nairobi'))::time <= time '21:00'
        and (v_start at time zone coalesce(u.time_zone, 'Africa/Nairobi'))::date
          = (v_end at time zone coalesce(u.time_zone, 'Africa/Nairobi'))::date
      order by (
        select count(*) from public.trial_bookings b
        join public.calendar_events e on e.id = b.calendar_event_id
        where b.mentor_id = u.id
          and b.status = 'scheduled'
          and b.removed_at is null
          and e.start_time > now()
      ), random()
    loop
      perform pg_advisory_xact_lock(hashtext(v_tutor.id::text));
      continue when exists (
        select 1
        from public.calendar_events e
        where e.tutor_id = v_tutor.id
          and e.title <> 'Free Slot'
          and e.booking_status is distinct from 'cancelled'
          and e.start_time < v_end + interval '15 minutes'
          and e.end_time > v_start - interval '15 minutes'
      ) or public.tutor_is_unavailable(v_tutor.id, v_start, v_end);

      insert into public.calendar_events (
        title, tutor_id, start_time, end_time, class_type, booking_status,
        session_status, meet_link
      ) values (
        'Trial: ' || v_student, v_tutor.id, v_start, v_end, 'trial', 'confirmed',
        'scheduled', v_tutor.meet_link
      )
      returning id into v_event;

      perform public.trial_clear_overlapping_slots(v_tutor.id, v_event, v_start, v_end);

      if new.student_user_id is not null then
        insert into public.event_attendance (event_id, student_id)
        values (v_event, new.student_user_id)
        on conflict (event_id, student_id) do nothing;
      end if;

      -- Giving the lead its tutor runs leads_sync_trial_booking, which adds
      -- the booking for this event (and with it the classroom).
      update public.leads set assigned_tutor_id = v_tutor.id where id = new.id;

      if not exists (
        select 1 from public.trial_bookings
        where calendar_event_id = v_event and removed_at is null
      ) then
        raise exception 'the booking for event % was not added', v_event;
      end if;

      insert into public.notifications (user_id, message, read, created_at)
      values (
        v_tutor.id,
        'A trial has been added to your calendar: ' || v_student || ' on '
          || public.trial_times_for_tutor(v_start, v_tutor.time_zone, new.time_zone)
          || '.',
        false,
        now()
      );
      exit;
    end loop;
  exception when others then
    -- Everything above is undone; the trial waits in the unassigned queue.
    raise warning 'leads_assign_any_tutor(%): %', new.id, sqlerrm;
  end;

  return null;
end;
$$;

revoke all on function public.leads_assign_any_tutor() from public, anon, authenticated;

-- The website's slot trigger: as in 20261125120000, plus slots of tutors who
-- are unavailable then are skipped. It must never fail a website booking.
create or replace function public.auto_assign_trial_lead_on_booking_time()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date;
  v_time time;
  v_slot public.calendar_events%rowtype;
  v_name text;
begin
  if new.assigned_tutor_id is not null then return new; end if;
  v_date := nullif(to_jsonb(new)->>'class_date', '')::date;
  v_time := nullif(to_jsonb(new)->>'class_time', '')::time;
  if v_date is null or v_time is null then return new; end if;

  v_name := coalesce(
    nullif(to_jsonb(new)->>'student_name', ''),
    nullif(to_jsonb(new)->>'name', ''),
    'Trial student'
  );

  for v_slot in
    select e.*
    from public.calendar_events e
    where e.title = 'Free Slot'
      and e.booking_status <> 'cancelled'
      and e.session_status = 'scheduled'
      and e.start_time > now()
      and (e.start_time at time zone 'Africa/Nairobi')::date = v_date
      and (e.start_time at time zone 'Africa/Nairobi')::time = v_time
      and not public.tutor_is_unavailable(e.tutor_id, e.start_time, e.end_time)
    order by e.start_time
    for update skip locked
  loop
    perform pg_advisory_xact_lock(hashtext(v_slot.tutor_id::text));
    if exists (
      select 1 from public.calendar_events e
      where e.tutor_id = v_slot.tutor_id
        and e.id <> v_slot.id
        and e.booking_status <> 'cancelled'
        and e.start_time < v_slot.end_time + interval '15 minutes'
        and e.end_time > v_slot.start_time - interval '15 minutes'
    ) or public.tutor_is_unavailable(v_slot.tutor_id, v_slot.start_time, v_slot.end_time) then
      continue;
    end if;

    update public.calendar_events
    set title = 'Trial: ' || v_name,
        class_type = 'trial',
        booking_status = 'confirmed',
        session_status = 'scheduled',
        meet_link = coalesce(nullif(to_jsonb(new)->>'personal_meet_link', ''), meet_link)
    where id = v_slot.id and title = 'Free Slot';

    if not found then continue; end if;
    new.assigned_tutor_id := v_slot.tutor_id;

    if nullif(to_jsonb(new)->>'student_user_id', '') is not null then
      insert into public.event_attendance (event_id, student_id)
      values (v_slot.id, (to_jsonb(new)->>'student_user_id')::uuid)
      on conflict (event_id, student_id) do nothing;
    end if;

    insert into public.notifications (user_id, message, read, created_at)
    values (
      v_slot.tutor_id,
      'A trial has been assigned to your calendar: ' || v_name || ' on '
        || public.trial_times_for_tutor(
             v_slot.start_time,
             (select u.time_zone from public.users u where u.id = v_slot.tutor_id),
             new.time_zone
           )
        || '.',
      false,
      now()
    );
    exit;
  end loop;

  return new;
end;
$$;

-- The schedule's "Auto-assign next available slot": as in 20261120123000,
-- plus slots of unavailable tutors are skipped and the tutor is notified
-- (it used to book them silently).
create or replace function public.assign_dashboard_trial(p_lead uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_lead public.leads;
  v_slot public.calendar_events;
  v_booking uuid;
  v_category text;
  v_student text;
  v_family_zone text;
begin
  if not public.classroom_is_admin() then
    raise exception 'Only administrators can assign trials from the schedule.' using errcode = '42501';
  end if;
  select * into v_lead from public.leads where id = p_lead for update;
  if not found or v_lead.assigned_tutor_id is not null or exists (
    select 1 from public.trial_bookings where lead_id = p_lead and removed_at is null and status = 'scheduled'
  ) then
    raise exception 'This trial is no longer unassigned.' using errcode = '40001';
  end if;

  select e.* into v_slot from public.calendar_events e
  join public.users u on u.id = e.tutor_id and u.role = 'tutor' and u.is_active is distinct from false
  where e.title = 'Free Slot' and e.class_id is null and e.booking_status is distinct from 'cancelled'
    and e.start_time > now() and (
       v_lead.class_date is null or v_lead.class_time is null
       or (e.start_time at time zone 'Africa/Nairobi')::date = v_lead.class_date
          and (e.start_time at time zone 'Africa/Nairobi')::time = v_lead.class_time
    )
    and not exists (select 1 from public.trial_bookings b where b.calendar_event_id = e.id
      and b.removed_at is null and b.status <> 'cancelled')
    and not public.tutor_is_unavailable(e.tutor_id, e.start_time, e.end_time)
  order by e.start_time, e.id
  limit 1 for update of e skip locked;
  if not found then raise exception 'No tutor slot is available at the requested time.' using errcode = '40001'; end if;

  select id into v_category from public.grade_categories
    where v_lead.grade = any(grades) order by sort_order, id limit 1;
  if v_category is null then
    select category_id into v_category from public.mentor_grade_categories
      where mentor_id = v_slot.tutor_id order by category_id limit 1;
  end if;
  v_student := coalesce(nullif(trim(v_lead.student_name), ''), 'Trial student');

  insert into public.trial_bookings (calendar_event_id, lead_id, mentor_id, marketer_id, booked_by,
    category_id, parent_name, parent_phone, parent_email, student_name, student_grade, source)
  values (v_slot.id, v_lead.id, v_slot.tutor_id, v_lead.marketer_id, auth.uid(),
    coalesce(v_category, 'junior-coders'), coalesce(nullif(trim(v_lead.parent_name), ''), 'Parent'),
    coalesce(v_lead.phone, ''), nullif(trim(v_lead.email), ''), v_student, coalesce(v_lead.grade, ''),
    case when v_lead.lead_source in ('website', 'sales_call', 'whatsapp', 'privyr') then v_lead.lead_source else 'website' end)
  returning id, family_time_zone into v_booking, v_family_zone;

  update public.calendar_events set title = 'Trial: ' || v_student, class_type = 'trial',
    booking_status = 'confirmed', session_status = 'scheduled',
    meet_link = coalesce(nullif(trim(v_lead.personal_meet_link), ''), v_slot.meet_link)
    where id = v_slot.id;
  update public.leads set assigned_tutor_id = v_slot.tutor_id, status = 'Trial Scheduled',
    class_date = (v_slot.start_time at time zone 'Africa/Nairobi')::date,
    class_time = (v_slot.start_time at time zone 'Africa/Nairobi')::time where id = v_lead.id;
  if v_lead.student_user_id is not null then
    insert into public.event_attendance (event_id, student_id) values (v_slot.id, v_lead.student_user_id)
      on conflict (event_id, student_id) do nothing;
  end if;

  insert into public.notifications (user_id, message, read, created_at)
  values (
    v_slot.tutor_id,
    'New trial booked with you: ' || v_student || ' on '
      || public.trial_times_for_tutor(
           v_slot.start_time,
           (select u.time_zone from public.users u where u.id = v_slot.tutor_id),
           v_family_zone
         )
      || '.',
    false,
    now()
  );
  return v_booking;
end;
$$;

revoke all on function public.assign_dashboard_trial(uuid) from public, anon;
grant execute on function public.assign_dashboard_trial(uuid) to authenticated;

-- PART 3 ── tutors hear about every booking -----------------------------------

-- Each user reads their own notifications (the dashboard's bell).
alter table public.notifications enable row level security;

drop policy if exists notifications_read_own on public.notifications;
create policy notifications_read_own on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

grant select on public.notifications to authenticated;

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

-- Marks the caller's notifications read: the ones named, or all of them.
create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  if auth.uid() is null then
    return 0;
  end if;
  update public.notifications n
  set read = true
  where n.user_id = auth.uid()
    and n.read is distinct from true
    and (p_ids is null or n.id = any (p_ids));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;

-- New notifications reach an open dashboard straight away, and the sales
-- screens refresh when a tutor changes their status.
do $$
declare
  v_table text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  foreach v_table in array array['notifications', 'tutor_unavailability'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end;
$$;

-- A class or trial moved to another tutor on the schedule: the new tutor is
-- told, and gets the trial's email (tutor_email_sent_at is cleared below).
create or replace function public.calendar_events_notify_new_tutor()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.notifications (user_id, message, read, created_at)
  values (
    new.tutor_id,
    'A session has been moved to you: '
      || coalesce(nullif(btrim(new.title), ''), 'Class') || ' on '
      || public.trial_time_text(
           new.start_time,
           (select u.time_zone from public.users u where u.id = new.tutor_id)
         )
      || '.',
    false,
    now()
  );
  update public.trial_bookings
  set tutor_email_sent_at = null
  where calendar_event_id = new.id
    and removed_at is null
    and status = 'scheduled';
  return null;
end;
$$;

revoke all on function public.calendar_events_notify_new_tutor() from public, anon, authenticated;

-- The tutor's own email for each trial, sent whether or not the family has
-- an email address. Set when it went out (or was claimed for sending).
alter table public.trial_bookings add column if not exists tutor_email_sent_at timestamptz;

comment on column public.trial_bookings.tutor_email_sent_at is
  'When the tutor was emailed this trial. Null: not yet (the server sends it).';

-- Tutors already emailed with the family's invite aren't emailed again.
update public.trial_bookings
set tutor_email_sent_at = coalesce(invite_email_sent_at, now())
where tutor_email_sent_at is null
  and invite_email_status = 'sent';

drop trigger if exists calendar_events_notify_new_tutor on public.calendar_events;
create trigger calendar_events_notify_new_tutor
  after update of tutor_id on public.calendar_events
  for each row
  when (
    new.tutor_id is not null
    and old.tutor_id is distinct from new.tutor_id
    and new.title is distinct from 'Free Slot'
    and new.booking_status is distinct from 'cancelled'
    and new.end_time > now()
  )
  execute function public.calendar_events_notify_new_tutor();

-- =========================================================================
-- 4. The sales booking area shows each tutor's calendar the way the tutor
--    sees it: open slots empty, booked sessions filled in. Sales can't read
--    other classes' rows, so this gives only who and when, titled
--    "Trial: <student>" for a trial and "Booked class" for anything else.
-- =========================================================================

create or replace function public.sales_tutor_calendar(
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  event_id uuid,
  tutor_id uuid,
  start_time timestamptz,
  end_time timestamptz,
  title text
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not (public.classroom_is_admin() or public.is_marketer()) then
    raise exception 'Only the sales team and admins can see the tutors'' calendars.'
      using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from then
    return;
  end if;

  return query
  select
    e.id,
    e.tutor_id,
    e.start_time,
    e.end_time,
    case
      when e.class_type = 'trial' or e.title like 'Trial: %' then left(e.title, 80)
      else 'Booked class'
    end
  from public.calendar_events e
  join public.users u
    on u.id = e.tutor_id
   and u.role = 'tutor'
   and u.is_active is not false
  where e.title <> 'Free Slot'
    and e.booking_status is distinct from 'cancelled'
    and e.start_time < least(p_to, p_from + interval '93 days')
    and e.end_time > p_from
  order by e.start_time
  limit 3000;
end;
$$;

revoke all on function public.sales_tutor_calendar(timestamptz, timestamptz) from public, anon;
grant execute on function public.sales_tutor_calendar(timestamptz, timestamptz) to authenticated;
