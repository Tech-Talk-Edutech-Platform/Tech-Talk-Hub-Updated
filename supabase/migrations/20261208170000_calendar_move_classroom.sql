-- A class dragged to a new time on the calendar: its classroom follows, so the
-- room opens at the new time. Trials already follow through
-- calendar_events_move_trial; this covers every other class with a classroom.
create or replace function public.calendar_events_move_classroom()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.classroom_sessions
  set scheduled_at = new.start_time,
      duration_minutes = least(600, greatest(5,
        round(extract(epoch from (new.end_time - new.start_time)) / 60)::integer)),
      updated_at = now()
  where calendar_event_id = new.id
    and trial_booking_id is null
    and status = 'scheduled';
  return null;
end;
$$;

drop trigger if exists calendar_events_move_classroom on public.calendar_events;
create trigger calendar_events_move_classroom
  after update of start_time, end_time on public.calendar_events
  for each row
  when (old.start_time is distinct from new.start_time
    or old.end_time is distinct from new.end_time)
  execute function public.calendar_events_move_classroom();
