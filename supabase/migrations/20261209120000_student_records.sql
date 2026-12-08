-- Student 360, part 1: the two things the rest of the database doesn't keep.
--
-- 1. Tutor progress reports: what the student can do now, in the tutor's own
--    words. Student 360's "Current capabilities" comes only from these (and
--    from lessons and assessments), never from attendance alone.
-- 2. A change history for the fields that are overwritten in place: the
--    assigned tutor and course, the account being switched off, and the
--    programme and package in student_billing. Everything else in Student 360
--    is read from the records that already exist, so nothing is copied.

-- Whether the signed-in tutor teaches (or has taught) this student.
create or replace function public.tutor_teaches_student(p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null and (
    exists (
      select 1 from public.users u
      where u.id = p_student_id and u.assigned_tutor_id = auth.uid()
    )
    or exists (
      select 1 from public.classes c
      where c.student_id = p_student_id and c.tutor_id = auth.uid()
    )
    or exists (
      select 1
      from public.event_attendance a
      join public.calendar_events e on e.id = a.event_id
      where a.student_id = p_student_id and e.tutor_id = auth.uid()
    )
    or exists (
      select 1
      from public.classroom_session_students r
      join public.classroom_sessions s on s.id = r.session_id
      where r.student_id = p_student_id and s.tutor_id = auth.uid()
    )
  )
$$;

revoke all on function public.tutor_teaches_student(uuid) from public, anon;
grant execute on function public.tutor_teaches_student(uuid) to authenticated;

-- Whether the signed-in person is this student's parent (users.parent_id).
create or replace function public.is_parent_of(p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null and exists (
    select 1 from public.users u
    where u.id = p_student_id and u.parent_id = auth.uid()
  )
$$;

revoke all on function public.is_parent_of(uuid) from public, anon;
grant execute on function public.is_parent_of(uuid) to authenticated;

-- 1. Progress reports ---------------------------------------------------------

create table if not exists public.student_progress_reports (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.users (id) on delete cascade,
  tutor_id uuid references public.users (id) on delete set null,
  level text check (level in ('beginner', 'developing', 'confident', 'advanced')),
  summary text not null check (char_length(btrim(summary)) between 1 and 2000),
  -- "Can make a game with a score and a timer": one line each.
  can_do text[] not null default '{}' check (cardinality(can_do) <= 20),
  skills text[] not null default '{}' check (cardinality(skills) <= 30),
  strengths text check (char_length(strengths) <= 1000),
  improvements text check (char_length(improvements) <= 1000),
  -- The first report: where the student started.
  is_baseline boolean not null default false,
  -- Students (and parents signed in as them) see shared reports.
  shared_with_family boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists student_progress_reports_student
  on public.student_progress_reports (student_id, created_at desc);

drop trigger if exists student_progress_reports_touch on public.student_progress_reports;
create trigger student_progress_reports_touch
  before update on public.student_progress_reports
  for each row execute function public.classroom_touch_updated_at();

-- Reports are about students only, and tutors write them as themselves.
create or replace function public.student_progress_reports_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1 from public.users where id = new.student_id and role = 'student'
  ) then
    raise exception 'Progress reports are for students.' using errcode = '22023';
  end if;
  if tg_op = 'INSERT' then
    new.tutor_id := coalesce(auth.uid(), new.tutor_id);
  else
    new.tutor_id := old.tutor_id;
    new.student_id := old.student_id;
  end if;
  new.can_do := array(
    select btrim(item) from unnest(new.can_do) item where btrim(item) <> ''
  );
  new.skills := array(
    select distinct btrim(item) from unnest(new.skills) item where btrim(item) <> ''
  );
  return new;
end;
$$;

drop trigger if exists student_progress_reports_guard on public.student_progress_reports;
create trigger student_progress_reports_guard
  before insert or update on public.student_progress_reports
  for each row execute function public.student_progress_reports_guard();

alter table public.student_progress_reports enable row level security;
revoke all on public.student_progress_reports from anon;
grant select, insert, update, delete on public.student_progress_reports to authenticated;

drop policy if exists "progress reports: read" on public.student_progress_reports;
create policy "progress reports: read" on public.student_progress_reports
  for select to authenticated
  using (
    public.classroom_is_admin()
    or tutor_id = auth.uid()
    or public.tutor_teaches_student(student_id)
    or (
      shared_with_family
      and (student_id = auth.uid() or public.is_parent_of(student_id))
    )
  );

drop policy if exists "progress reports: write" on public.student_progress_reports;
create policy "progress reports: write" on public.student_progress_reports
  for insert to authenticated
  with check (
    public.classroom_is_admin()
    or (public.classroom_is_staff() and public.tutor_teaches_student(student_id))
  );

drop policy if exists "progress reports: edit own" on public.student_progress_reports;
create policy "progress reports: edit own" on public.student_progress_reports
  for update to authenticated
  using (public.classroom_is_admin() or tutor_id = auth.uid())
  with check (public.classroom_is_admin() or tutor_id = auth.uid());

drop policy if exists "progress reports: delete own" on public.student_progress_reports;
create policy "progress reports: delete own" on public.student_progress_reports
  for delete to authenticated
  using (public.classroom_is_admin() or tutor_id = auth.uid());

-- 2. Change history ------------------------------------------------------------

create table if not exists public.student_history (
  id bigint generated always as identity primary key,
  student_id uuid not null references public.users (id) on delete cascade,
  kind text not null check (kind in ('tutor', 'course', 'account', 'programme', 'package')),
  old_ref uuid,
  new_ref uuid,
  old_value text,
  new_value text,
  -- Who made the change; empty when the system did.
  actor_id uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists student_history_student
  on public.student_history (student_id, created_at desc);

alter table public.student_history enable row level security;
revoke all on public.student_history from anon, authenticated;
grant select on public.student_history to authenticated;

drop policy if exists "student history: admins read" on public.student_history;
create policy "student history: admins read" on public.student_history
  for select to authenticated
  using (public.classroom_is_admin());

create or replace function public.student_history_from_users()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.assigned_tutor_id is distinct from old.assigned_tutor_id then
    insert into public.student_history (student_id, kind, old_ref, new_ref, actor_id)
    values (new.id, 'tutor', old.assigned_tutor_id, new.assigned_tutor_id, auth.uid());
  end if;
  if new.assigned_course_id is distinct from old.assigned_course_id then
    insert into public.student_history (student_id, kind, old_ref, new_ref, actor_id)
    values (new.id, 'course', old.assigned_course_id, new.assigned_course_id, auth.uid());
  end if;
  if (new.is_active is distinct from false) is distinct from (old.is_active is distinct from false) then
    insert into public.student_history (student_id, kind, old_value, new_value, actor_id)
    values (
      new.id, 'account',
      case when old.is_active is distinct from false then 'active' else 'inactive' end,
      case when new.is_active is distinct from false then 'active' else 'inactive' end,
      auth.uid()
    );
  end if;
  return null;
end;
$$;

drop trigger if exists student_history_from_users on public.users;
create trigger student_history_from_users
  after update of assigned_tutor_id, assigned_course_id, is_active on public.users
  for each row
  when (new.role = 'student')
  execute function public.student_history_from_users();

create or replace function public.student_history_from_billing()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old_package text;
  v_new_package text;
begin
  v_new_package := concat_ws(' · ',
    case when new.classes_per_cycle is not null then new.classes_per_cycle || ' classes' end,
    case when new.amount is not null then concat_ws(' ', new.currency, new.amount::text) end
  );
  if tg_op = 'INSERT' then
    if nullif(btrim(new.programme), '') is not null then
      insert into public.student_history (student_id, kind, new_value, actor_id)
      values (new.student_id, 'programme', new.programme, auth.uid());
    end if;
    if v_new_package <> '' then
      insert into public.student_history (student_id, kind, new_value, actor_id)
      values (new.student_id, 'package', v_new_package, auth.uid());
    end if;
    return null;
  end if;

  if new.programme is distinct from old.programme then
    insert into public.student_history (student_id, kind, old_value, new_value, actor_id)
    values (new.student_id, 'programme', old.programme, new.programme, auth.uid());
  end if;
  v_old_package := concat_ws(' · ',
    case when old.classes_per_cycle is not null then old.classes_per_cycle || ' classes' end,
    case when old.amount is not null then concat_ws(' ', old.currency, old.amount::text) end
  );
  if v_new_package is distinct from v_old_package then
    insert into public.student_history (student_id, kind, old_value, new_value, actor_id)
    values (new.student_id, 'package', nullif(v_old_package, ''), nullif(v_new_package, ''), auth.uid());
  end if;
  return null;
end;
$$;

drop trigger if exists student_history_from_billing on public.student_billing;
create trigger student_history_from_billing
  after insert or update of programme, classes_per_cycle, amount, currency on public.student_billing
  for each row execute function public.student_history_from_billing();
