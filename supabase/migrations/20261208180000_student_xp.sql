-- XP points: worked out from what the student has already done, so nothing
-- has to be kept in step and old work counts too. Levels are drawn from the
-- total in the app (src/features/xp/xp.ts).
--   class attended 20 · badge 50 · project 30 · lesson finished 10
--   quiz passed 25 (once per quiz) · marked exam: its score as a %, up to 100
--
-- student_xp_rows does the sums with no access check, for other database
-- functions only (the public profile, Student 360); student_xp is the one
-- people call.
create or replace function public.student_xp_rows(p_student_id uuid)
returns table (source text, items integer, xp integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select 'classes'::text, count(*)::integer, (count(*) * 20)::integer
  from public.classroom_session_students r
  where r.student_id = p_student_id and r.attended is true
  union all
  select 'badges', count(*)::integer, (count(*) * 50)::integer
  from public.classroom_badge_awards b
  where b.student_id = p_student_id
  union all
  select 'projects', count(*)::integer, (count(*) * 30)::integer
  from public.classroom_project_submissions p
  where p.student_id = p_student_id
  union all
  select 'lessons', count(*)::integer, (count(*) * 10)::integer
  from public.student_lesson_progress l
  where l.student_id = p_student_id and l.completed_at is not null
  union all
  select 'quizzes', count(distinct q.quiz_id)::integer, (count(distinct q.quiz_id) * 25)::integer
  from public.student_quiz_attempts q
  where q.student_id = p_student_id and q.passed
  union all
  select 'exams', count(*)::integer, coalesce(sum(least(100, greatest(0,
    round(100 * a.score / nullif(m.total, 0))))), 0)::integer
  from public.attempts a
  join lateral (
    select sum(coalesce(qs.marks, 1))::numeric as total
    from public.questions qs where qs.exam_id = a.exam_id
  ) m on true
  where a.student_id = p_student_id and a.score is not null;
$$;

revoke all on function public.student_xp_rows(uuid) from public, anon, authenticated;

create or replace function public.student_xp(p_student_id uuid)
returns table (source text, items integer, xp integer)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not (
    p_student_id = auth.uid()
    or public.classroom_is_admin()
    or exists (
      select 1 from public.users u
      where u.id = p_student_id
        and (u.assigned_tutor_id = auth.uid() or u.parent_id = auth.uid())
    )
  ) then
    raise exception 'You can only see your own XP, or your students''.' using errcode = '42501';
  end if;
  return query select * from public.student_xp_rows(p_student_id);
end;
$$;

revoke all on function public.student_xp(uuid) from public, anon;
grant execute on function public.student_xp(uuid) to authenticated;
