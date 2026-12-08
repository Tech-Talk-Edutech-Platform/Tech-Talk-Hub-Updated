-- Calendar feed: a private link per person that Google Calendar, Apple
-- Calendar or Outlook subscribe to ("From URL"), so classes show up and stay
-- up to date with no Google sign-in. The API server serves the feed
-- (server/routes/calendarFeed.ts) at /api/calendar/feed/<token>.ics.
--
-- The token is the only key, so it's long and random, and the person can
-- reset it (which stops the old link) from the Schedule page.

create table if not exists public.calendar_feeds (
  user_id uuid primary key references public.users (id) on delete cascade,
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_fetched_at timestamptz
);

alter table public.calendar_feeds enable row level security;
revoke all on public.calendar_feeds from anon, authenticated;

-- The signed-in student's or tutor's feed token, made on first use.
-- p_reset: a new token; the old link stops working.
create or replace function public.my_calendar_feed(p_reset boolean default false)
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is null or not exists (
    select 1 from public.users
    where id = auth.uid() and role in ('student', 'tutor') and is_active is distinct from false
  ) then
    raise exception 'Calendar feeds are for students and tutors.' using errcode = '42501';
  end if;
  if p_reset then
    insert into public.calendar_feeds (user_id, token) values (auth.uid(), v_token)
    on conflict (user_id) do update set token = excluded.token, created_at = now(), last_fetched_at = null;
  else
    insert into public.calendar_feeds (user_id, token) values (auth.uid(), v_token)
    on conflict (user_id) do nothing;
    select token into v_token from public.calendar_feeds where user_id = auth.uid();
  end if;
  return v_token;
end;
$$;

revoke all on function public.my_calendar_feed(boolean) from public, anon;
grant execute on function public.my_calendar_feed(boolean) to authenticated;

-- The feed's classes, for the API server only (service role). Null when the
-- token isn't valid. Classes from 30 days ago to 180 days ahead; tutors' open
-- slots are left out, cancelled classes are kept so calendars remove them.
create or replace function public.calendar_feed_events(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_user public.users;
begin
  select u.* into v_user
  from public.calendar_feeds f
  join public.users u on u.id = f.user_id
  where f.token = p_token
    and u.role in ('student', 'tutor')
    and u.is_active is distinct from false;
  if v_user.id is null then
    return null;
  end if;

  update public.calendar_feeds set last_fetched_at = now() where token = p_token;

  return jsonb_build_object(
    'role', v_user.role,
    'name', v_user.full_name,
    'time_zone', v_user.time_zone,
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id,
        'title', e.title,
        'class_type', e.class_type,
        'start', e.start_time,
        'end', e.end_time,
        'cancelled', e.booking_status = 'cancelled' or e.session_status = 'cancelled',
        'meet_link', e.meet_link,
        'room_code', (
          select s.room_code from public.classroom_sessions s
          where s.calendar_event_id = e.id
          order by s.created_at desc limit 1
        ),
        'tutor', (select t.full_name from public.users t where t.id = e.tutor_id),
        'students', (
          select string_agg(x.name, ', ' order by x.name)
          from (
            select su.full_name as name
            from public.event_attendance a
            join public.users su on su.id = a.student_id
            where a.event_id = e.id
            union
            select b.student_name
            from public.trial_bookings b
            where b.calendar_event_id = e.id and b.student_name is not null
          ) x
        ),
        'updated', coalesce(e.ended_at, e.started_at, e.created_at)
      ) order by e.start_time)
      from public.calendar_events e
      where e.start_time >= now() - interval '30 days'
        and e.start_time < now() + interval '180 days'
        and e.title is distinct from 'Free Slot'
        and (
          (v_user.role = 'tutor' and e.tutor_id = v_user.id)
          or (
            v_user.role = 'student'
            and exists (
              select 1 from public.event_attendance a
              where a.event_id = e.id and a.student_id = v_user.id
            )
          )
        )
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.calendar_feed_events(text) from public, anon, authenticated;
grant execute on function public.calendar_feed_events(text) to service_role;
