-- Each person's country, shown on My Students and in admin Users (2026-12-08).
--
-- Families give their country when they book; it lived only on the lead and
-- the class roster. It now has a home on the account, filled in from those
-- records, kept up to date when a booked student is added to a class, and
-- editable by admins in Users & Staff.

alter table public.users add column if not exists country text;

comment on column public.users.country is
  'Country name, e.g. Kenya. From the booking; admins can edit it.';

-- Backfill, newest record first: the lead the student was enrolled from, then
-- the class rosters, then a lead with the same email.
update public.users u
set country = l.country
from (
  select distinct on (student_user_id) student_user_id, trim(country) as country
  from public.leads
  where student_user_id is not null and nullif(trim(country), '') is not null
  order by student_user_id, created_at desc nulls last
) l
where u.id = l.student_user_id and u.country is null;

update public.users u
set country = s.country
from (
  select distinct on (student_id) student_id, trim(country) as country
  from public.classroom_session_students
  where student_id is not null and nullif(trim(country), '') is not null
  order by student_id, created_at desc
) s
where u.id = s.student_id and u.country is null;

update public.users u
set country = l.country
from (
  select distinct on (lower(email)) lower(email) as email, trim(country) as country
  from public.leads
  where email is not null and nullif(trim(country), '') is not null
  order by lower(email), created_at desc nulls last
) l
where lower(u.email) = l.email and u.country is null and u.role = 'student';

-- A booked student added to a class brings their country with them, unless
-- the account already has one (an admin's edit wins).
create or replace function public.users_country_from_roster()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.student_id is not null and nullif(trim(new.country), '') is not null then
    update public.users
    set country = trim(new.country)
    where id = new.student_id and country is null;
  end if;
  return new;
end;
$$;

revoke all on function public.users_country_from_roster() from public, anon, authenticated;

drop trigger if exists users_country_from_roster on public.classroom_session_students;
create trigger users_country_from_roster
  after insert on public.classroom_session_students
  for each row execute function public.users_country_from_roster();
