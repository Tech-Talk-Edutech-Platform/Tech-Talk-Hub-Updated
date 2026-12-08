-- Phone numbers on class rosters are for admins only (2026-12-08).
--
-- Tutors could read classroom_session_students.phone through the API, and the
-- classroom's student panel let them reveal it. Column privileges now leave
-- phone out of what signed-in users can select. Admins (owner, operations
-- admin, tech admin) read phones through classroom_roster_phones() instead.
-- Inserts and updates are unchanged: they keep their own privileges and the
-- existing row rules, so admins still save phones from the roster editor and
-- the booking functions (security definer) still copy them in.

revoke select on public.classroom_session_students from anon, authenticated;

grant select (
  id,
  session_id,
  student_id,
  lead_id,
  display_name,
  grade,
  student_code,
  email,
  country,
  city,
  time_zone,
  language,
  source,
  interests,
  special_requirement,
  position,
  attended,
  created_at
) on public.classroom_session_students to authenticated;

-- The phone numbers of one class's roster, for admins. Everyone else gets no
-- rows.
create or replace function public.classroom_roster_phones(p_session_id uuid)
returns table (id uuid, phone text)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, s.phone
  from public.classroom_session_students s
  where s.session_id = p_session_id
    and s.phone is not null
    and public.classroom_is_admin();
$$;

revoke all on function public.classroom_roster_phones(uuid) from public, anon;
grant execute on function public.classroom_roster_phones(uuid) to authenticated;
