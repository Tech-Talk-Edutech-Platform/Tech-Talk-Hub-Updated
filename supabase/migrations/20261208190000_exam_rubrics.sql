-- Marking rubrics: a hand-marked question can list what earns its marks
-- ([{ "criterion": "Code runs without errors", "points": 2 }, …]); the
-- question is then worth the points' total. Marking saves the points given
-- for each criterion ({ "0": 2, "1": 1 }, by position) with the answer.

alter table public.questions
  add column if not exists rubric jsonb;
alter table public.questions drop constraint if exists questions_rubric_check;
alter table public.questions add constraint questions_rubric_check
  check (rubric is null or jsonb_typeof(rubric) = 'array');

alter table public.answers
  add column if not exists rubric_scores jsonb;

-- Same as before, plus p_rubric: { "<question id>": { "<criterion>": points } }.
drop function if exists public.mark_exam_attempt(uuid, jsonb, text);
create or replace function public.mark_exam_attempt(
  p_attempt_id uuid,
  p_marks jsonb,
  p_feedback text default null,
  p_rubric jsonb default null
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_score numeric;
begin
  if not public.classroom_is_admin() then
    raise exception 'Only admins can mark exams.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.attempts where id = p_attempt_id) then
    raise exception 'Exam attempt not found.' using errcode = 'P0002';
  end if;

  insert into public.answers (attempt_id, question_id, answer, marks_awarded)
  select
    p_attempt_id,
    q.id,
    '',
    greatest(0, least(m.value::numeric, coalesce(q.marks, 1)))
  from jsonb_each_text(coalesce(p_marks, '{}'::jsonb)) m
  join public.questions q on q.id::text = m.key
  join public.attempts t on t.id = p_attempt_id and t.exam_id = q.exam_id
  where m.value ~ '^\d+(\.\d+)?$'
  on conflict (attempt_id, question_id) do update
    set marks_awarded = excluded.marks_awarded;

  update public.answers a
  set rubric_scores = r.value
  from jsonb_each(coalesce(p_rubric, '{}'::jsonb)) r
  where a.attempt_id = p_attempt_id
    and a.question_id::text = r.key
    and jsonb_typeof(r.value) = 'object';

  select coalesce(sum(marks_awarded), 0)
  into v_score
  from public.answers
  where attempt_id = p_attempt_id;

  update public.attempts
  set score = v_score,
      feedback = nullif(btrim(coalesce(p_feedback, '')), ''),
      marked_at = now(),
      marked_by = auth.uid(),
      end_time = coalesce(end_time, now())
  where id = p_attempt_id;

  return v_score;
end;
$$;

revoke all on function public.mark_exam_attempt(uuid, jsonb, text, jsonb) from public, anon;
grant execute on function public.mark_exam_attempt(uuid, jsonb, text, jsonb) to authenticated;
