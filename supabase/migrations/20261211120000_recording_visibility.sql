-- Recordings: the tutor chooses who can watch, and can change it after saving.
--
-- Before this, a recording with no student and no class went to EVERY student
-- of its tutor, and the upload form's "Who can watch" box started on "All my
-- students". A tutor who left it alone shared the upload with all their
-- students. On 2026-12-11, 13 of the 33 recordings were shared that way, and
-- two students could each watch 11 recordings that weren't theirs.
--
-- class_recordings.visibility now says who can watch:
--
--   class         (the default) the student it's for (student_id) and, for a
--                 recording made in the classroom, the students on that
--                 class's list. With neither, no student sees it. This is how
--                 every recording behaved before, except "all my students".
--   student       only the student it's for.
--   all_students  every student of the recording's tutor, as well as the
--                 students above. The tutor has to choose this on purpose.
--   hidden        no students. Staff still see it, and its "Copy link" share
--                 link (/recordings/<id>) still plays for anyone who has it.
--
-- The 13 "all my students" recordings (no student, no class) become hidden
-- once, when the column is added. The tutor picks who each one is for under
-- Dashboard > Recordings.
--
-- Deploy order: run this BEFORE deploying the site that sends `visibility`.
-- The site that is live now keeps working: its uploads get the default.
--
-- Safe to re-run.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'class_recordings'
      and column_name = 'visibility'
  ) then
    alter table public.class_recordings
      add column visibility text not null default 'class'
      constraint class_recordings_visibility_check
      check (visibility in ('class', 'student', 'all_students', 'hidden'));

    update public.class_recordings
    set visibility = 'hidden'
    where student_id is null and classroom_session_id is null;

    update public.class_recordings
    set visibility = 'student'
    where student_id is not null and classroom_session_id is null;
  end if;
end;
$$;

comment on column public.class_recordings.visibility is
  'Who can watch: class (the student + the class list), student, all_students (the tutor''s students) or hidden (staff and share link only).';

-- True when the signed-in student may watch this recording.
create or replace function public.student_can_see_recording(
  p_student_id uuid,
  p_classroom_session_id uuid,
  p_tutor_id uuid,
  p_visibility text
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
    and p_visibility is distinct from 'hidden'
    and (
      p_student_id = auth.uid()
      or (
        p_visibility in ('class', 'all_students')
        and p_classroom_session_id is not null
        and exists (
          select 1 from public.classroom_session_students
          where session_id = p_classroom_session_id and student_id = auth.uid()
        )
      )
      or (
        p_visibility = 'all_students'
        and p_tutor_id is not null
        and exists (
          select 1 from public.users
          where id = auth.uid() and role = 'student' and assigned_tutor_id = p_tutor_id
        )
      )
    );
$$;

revoke all on function public.student_can_see_recording(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.student_can_see_recording(uuid, uuid, uuid, text) to authenticated;

drop policy if exists "class recordings: students read theirs" on public.class_recordings;
create policy "class recordings: students read theirs" on public.class_recordings
  for select to authenticated
  using (
    public.student_can_see_recording(student_id, classroom_session_id, tutor_id, visibility)
  );

-- Storage: the same people may open the file behind a recording.
create or replace function public.classroom_can_read_recording(p_path text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.classroom_is_admin() or exists (
    select 1 from public.class_recordings r
    where r.recording_url = p_path
      and (
        public.is_my_recording(r.tutor_id, r.classroom_session_id)
        or public.student_can_see_recording(
          r.student_id, r.classroom_session_id, r.tutor_id, r.visibility
        )
      )
  );
$$;

-- Nothing uses the three-argument version any more.
drop function if exists public.student_can_see_recording(uuid, uuid, uuid);
