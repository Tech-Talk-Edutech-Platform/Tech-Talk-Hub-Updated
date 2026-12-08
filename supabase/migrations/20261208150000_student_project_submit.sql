-- Students hand in their own projects from the classroom, trial guests
-- included, and the sales team (ACs) can read the projects from trial classes.

-- A trial class? For policies: the caller may not be able to read the session.
create or replace function public.classroom_is_trial(p_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.classroom_sessions
    where id = p_session_id and trial_booking_id is not null
  );
$$;

revoke all on function public.classroom_is_trial(uuid) from public, anon;
grant execute on function public.classroom_is_trial(uuid) to authenticated;

-- The person in the room (signed in or a guest from the invite link) submits
-- the link to what they built. Whose project it is: a signed-in student's own
-- place on the class list, else the guest's name on it, else the only student
-- on the list (most trials are one to one).
create or replace function public.classroom_submit_own_project(
  p_room_code text,
  p_name text,
  p_activity text,
  p_url text,
  p_note text default null
)
returns table (id uuid, created_at timestamptz, session_student_id uuid, student_name text)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_session uuid;
  v_status text;
  v_student uuid;
  v_name text;
begin
  if coalesce(p_url, '') !~* '^https?://\S+$' or length(p_url) > 600 then
    raise exception 'Paste the project link, starting with https://' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_activity, '')), '') is null or length(p_activity) > 160 then
    raise exception 'Say what you built, in up to 160 characters.' using errcode = '22023';
  end if;
  if length(coalesce(p_note, '')) > 1000 then
    raise exception 'Keep the note under 1000 characters.' using errcode = '22023';
  end if;

  select s.id, s.status into v_session, v_status
  from public.classroom_sessions s
  where s.room_code = p_room_code;
  if v_session is null then
    raise exception 'This class wasn''t found.' using errcode = 'P0002';
  end if;
  if v_status in ('completed', 'not_completed', 'cancelled') then
    raise exception 'This class has ended. Ask your tutor to add the project.' using errcode = '22023';
  end if;

  if auth.uid() is not null then
    select r.id, r.display_name into v_student, v_name
    from public.classroom_session_students r
    where r.session_id = v_session and r.student_id = auth.uid()
    limit 1;
  end if;
  if v_student is null and nullif(btrim(coalesce(p_name, '')), '') is not null then
    select r.id, r.display_name into v_student, v_name
    from public.classroom_session_students r
    where r.session_id = v_session
      and lower(btrim(r.display_name)) = lower(btrim(p_name))
    limit 1;
  end if;
  if v_student is null
     and (select count(*) from public.classroom_session_students r where r.session_id = v_session) = 1 then
    select r.id, r.display_name into v_student, v_name
    from public.classroom_session_students r
    where r.session_id = v_session;
  end if;
  if v_student is null then
    raise exception 'Your name isn''t on this class''s list. Ask your tutor to submit the project for you.'
      using errcode = '42501';
  end if;

  -- Anyone with the room code can reach this: keep it to a sane number.
  if (select count(*) from public.classroom_project_submissions p where p.session_id = v_session) >= 50 then
    raise exception 'This class already has 50 projects. Ask your tutor to add more.' using errcode = '54000';
  end if;

  return query
  insert into public.classroom_project_submissions as p (
    session_id, session_student_id, activity_title, project_url, note
  ) values (
    v_session, v_student, btrim(p_activity), btrim(p_url),
    nullif(btrim(coalesce(p_note, '')), '')
  )
  returning p.id, p.created_at, p.session_student_id, v_name;
end;
$$;

revoke all on function public.classroom_submit_own_project(text, text, text, text, text) from public;
grant execute on function public.classroom_submit_own_project(text, text, text, text, text)
  to anon, authenticated;

drop policy if exists "classroom projects: sales read trials" on public.classroom_project_submissions;
create policy "classroom projects: sales read trials" on public.classroom_project_submissions
  for select to authenticated
  using (public.is_marketer() and public.classroom_is_trial(session_id));
