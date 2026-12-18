-- Lesson quizzes: keep what the student actually chose, so a tutor can review
-- the student's answers (until now only the score was kept, so the tutor panel
-- could only show the answer key).
--
-- The answers live in their own table rather than on student_quiz_attempts:
-- students can read their own attempt rows, and each saved answer carries the
-- correct option. Students must never read it, or a failed attempt would hand
-- them the key for the Saturday retake. Only admins and the student's assigned
-- tutor can read it; only submit_dashboard_quiz writes it.
--
-- Each row is a snapshot of the questions as they were when the student sat the
-- quiz. Publishing a quiz replaces its questions (new ids), so the snapshot is
-- what keeps an older attempt readable.
--
-- Tutors could not see quiz attempts at all: the only read policy on
-- student_quiz_attempts was "students read their own". Admins and the
-- student's assigned tutor can now read them (scores, pass/fail, dates).
--
-- Depends only on 20261120121000 (applied); safe to apply on its own.

-- Admins, and the tutor the student is assigned to.
create or replace function public.dashboard_can_review_student(p_student uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select public.dashboard_actor_active() and (
    public.classroom_is_admin() or exists (
      select 1 from public.users s
      where s.id = p_student and s.assigned_tutor_id = auth.uid()
    )
  )
$$;
revoke all on function public.dashboard_can_review_student(uuid) from public, anon;
grant execute on function public.dashboard_can_review_student(uuid) to authenticated;

drop policy if exists quiz_attempts_review_read on public.student_quiz_attempts;
create policy quiz_attempts_review_read on public.student_quiz_attempts
  for select to authenticated
  using (public.dashboard_can_review_student(student_id));

create table if not exists public.student_quiz_attempt_answers (
  attempt_id uuid primary key
    references public.student_quiz_attempts (id) on delete cascade,
  -- [{ question_id, question_text, options, chosen_index, correct_index }]
  answers jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.student_quiz_attempt_answers enable row level security;
revoke all on public.student_quiz_attempt_answers from public, anon, authenticated;
grant select on public.student_quiz_attempt_answers to authenticated;

-- Admins, and the tutor the attempt's student is assigned to.
create or replace function public.dashboard_can_review_quiz_attempt(p_attempt uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.student_quiz_attempts a
    where a.id = p_attempt and public.dashboard_can_review_student(a.student_id)
  )
$$;
revoke all on function public.dashboard_can_review_quiz_attempt(uuid) from public, anon;
grant execute on function public.dashboard_can_review_quiz_attempt(uuid) to authenticated;

drop policy if exists quiz_attempt_answers_review_read on public.student_quiz_attempt_answers;
create policy quiz_attempt_answers_review_read on public.student_quiz_attempt_answers
  for select to authenticated
  using (public.dashboard_can_review_quiz_attempt(attempt_id));

-- Same rules as before (pass once; a failed quiz reopens the Saturday noon,
-- Nairobi time, after the attempt; the server marks it), now also saving the
-- student's answers.
create or replace function public.submit_dashboard_quiz(p_quiz uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_quiz public.quizzes;
  v_latest jsonb;
  v_total integer;
  v_correct integer;
  v_score integer;
  v_attempt uuid;
  v_snapshot jsonb;
begin
  if jsonb_typeof(p_answers) is distinct from 'object' or octet_length(p_answers::text) > 32768 then
    raise exception 'Invalid answer choices.' using errcode = '22023';
  end if;
  select q.* into v_quiz from public.quizzes q
    join public.course_lessons l on l.id = q.lesson_id
    join public.course_phases p on p.id = l.phase_id
    where q.id = p_quiz and public.dashboard_student_has_course(p.course_id)
    for share of q;
  if not found then raise exception 'This quiz is unavailable.' using errcode = '42501'; end if;

  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || p_quiz::text, 82134));
  v_latest := public.dashboard_quiz_result(p_quiz);
  if (v_latest->>'passed')::boolean is true then return v_latest; end if;
  if (v_latest->>'nextRetakeAt')::timestamptz > clock_timestamp() then
    raise exception 'The retake window has not opened yet.' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_each(p_answers) a
    left join public.quiz_questions q on q.id::text = a.key and q.quiz_id = p_quiz
    where q.id is null or jsonb_typeof(q.options) is distinct from 'array'
      or case when a.value::text ~ '^\d{1,5}$' and jsonb_typeof(q.options) = 'array'
        then a.value::text::integer >= jsonb_array_length(q.options)
        else true end
  ) then
    raise exception 'One or more answer choices are invalid.' using errcode = '22023';
  end if;
  select count(*), count(*) filter (where p_answers->(q.id::text) = to_jsonb(q.correct_option_index))
  into v_total, v_correct from public.quiz_questions q where q.quiz_id = p_quiz;
  if v_total = 0 then raise exception 'This quiz has no published questions.' using errcode = '22023'; end if;
  v_score := round(v_correct * 100.0 / v_total);

  select jsonb_agg(jsonb_build_object(
      'question_id', q.id,
      'question_text', q.question_text,
      'options', q.options,
      'chosen_index', p_answers->(q.id::text),
      'correct_index', q.correct_option_index
    ) order by q.position nulls last, q.id)
  into v_snapshot from public.quiz_questions q where q.quiz_id = p_quiz;

  insert into public.student_quiz_attempts (quiz_id, student_id, score, passed, completed_at)
    values (p_quiz, auth.uid(), v_score, v_score >= coalesce(v_quiz.passing_score, 70), clock_timestamp())
    returning id into v_attempt;
  insert into public.student_quiz_attempt_answers (attempt_id, answers)
    values (v_attempt, coalesce(v_snapshot, '[]'::jsonb));
  return public.dashboard_quiz_result(p_quiz);
end;
$$;
revoke all on function public.submit_dashboard_quiz(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.submit_dashboard_quiz(uuid, jsonb) to authenticated;
