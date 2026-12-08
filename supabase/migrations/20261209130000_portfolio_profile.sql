-- Student Portfolio (their work) and Profile (who they are), with a public
-- link that only works once a parent or guardian has agreed and an admin has
-- approved it.
--
-- How sharing works:
--   * Students edit freely. Public pages show `published`: the last version an
--     admin approved. A change to something public waits in review, and the
--     approved version stays up meanwhile.
--   * A profile is public only when the student wants it public, a parent or
--     guardian has agreed (through a consent link staff send them, or told
--     staff directly) and an admin has approved it. Projects show only through
--     a public profile, and each needs its own approval.
--   * Hiding something clears its published copy, so it disappears at once.
--   * Public pages never show contact details, school, the full name (unless
--     the student types it as their display name) or anything not approved.

-- Pictures for projects. Paths are <student id>/<random id>.<ext>: public to
-- read, so a picture is only ever reachable by its unguessable path.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'portfolio', 'portfolio', true, 5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "portfolio pictures: students upload own" on storage.objects;
create policy "portfolio pictures: students upload own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'portfolio'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_student()
  );

drop policy if exists "portfolio pictures: delete own" on storage.objects;
create policy "portfolio pictures: delete own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'portfolio'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.classroom_is_admin())
  );

-- Profiles -------------------------------------------------------------------

create table if not exists public.student_profiles (
  student_id uuid primary key references public.users (id) on delete cascade,
  -- The link: /u/<handle>.
  handle text not null unique
    check (handle ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$' and handle !~ '--'),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  bio text not null default '' check (char_length(bio) <= 500),
  interests text[] not null default '{}' check (cardinality(interests) <= 10),
  skills text[] not null default '{}' check (cardinality(skills) <= 16),
  show_avatar boolean not null default false,
  -- The student asked for the profile to be shared.
  wants_public boolean not null default false,
  -- Consent: through the link (method 'link') or told to staff ('staff').
  consent_token uuid not null unique default gen_random_uuid(),
  consent_name text check (char_length(consent_name) <= 80),
  consent_relationship text check (char_length(consent_relationship) <= 40),
  consent_method text check (consent_method in ('link', 'staff')),
  consent_note text check (char_length(consent_note) <= 300),
  consent_at timestamptz,
  consent_recorded_by uuid references public.users (id) on delete set null,
  review_status text not null default 'draft'
    check (review_status in ('draft', 'pending', 'approved', 'hidden')),
  review_note text check (char_length(review_note) <= 500),
  reviewed_by uuid references public.users (id) on delete set null,
  reviewed_at timestamptz,
  published jsonb,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- What a profile shows, to compare with what was approved.
create or replace function public.student_profile_content(p public.student_profiles)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'display_name', btrim(p.display_name),
    'bio', btrim(p.bio),
    'interests', to_jsonb(p.interests),
    'skills', to_jsonb(p.skills),
    'show_avatar', p.show_avatar
  )
$$;

-- Projects -------------------------------------------------------------------

create table if not exists public.portfolio_projects (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 1000),
  image_path text check (
    image_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9_-]{1,80}\.(png|jpe?g|webp|gif)$'
  ),
  link text check (link is null or (link ~* '^https?://[^\s]+$' and char_length(link) <= 500)),
  skills text[] not null default '{}' check (cardinality(skills) <= 12),
  completed_on date,
  is_public boolean not null default false,
  position integer not null default 0,
  -- Added from a project handed in during class.
  submission_id uuid references public.classroom_project_submissions (id) on delete set null,
  review_status text not null default 'draft'
    check (review_status in ('draft', 'pending', 'approved', 'hidden')),
  review_note text check (char_length(review_note) <= 500),
  reviewed_by uuid references public.users (id) on delete set null,
  reviewed_at timestamptz,
  published jsonb,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists portfolio_projects_student
  on public.portfolio_projects (student_id, position, created_at desc);
create index if not exists portfolio_projects_review
  on public.portfolio_projects (review_status) where review_status = 'pending';

create or replace function public.portfolio_project_content(p public.portfolio_projects)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'title', btrim(p.title),
    'description', btrim(p.description),
    'image_path', p.image_path,
    'link', p.link,
    'skills', to_jsonb(p.skills),
    'completed_on', p.completed_on
  )
$$;

-- Review status follows the student's edits ----------------------------------
-- Public and unchanged since approval: approved. Public with changes: waits
-- for review (the approved copy stays up). Private: nothing to review.
-- Admin review (showcase_review) sets tth.showcase_review to skip this.

create or replace function public.showcase_status(
  p_public boolean,
  p_status text,
  p_content jsonb,
  p_published jsonb,
  p_old_content jsonb,
  p_was_public boolean
)
returns text
language sql
immutable
as $$
  select case
    when not p_public then
      case when p_status = 'pending' then 'draft' else p_status end
    when p_status = 'hidden' and p_was_public and p_content = p_old_content then 'hidden'
    when p_published is not null and (p_published - 'avatar_url') = p_content then 'approved'
    else 'pending'
  end
$$;

create or replace function public.student_profiles_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  if current_setting('tth.showcase_review', true) = 'on' then
    return new;
  end if;
  new.handle := lower(btrim(new.handle));
  new.interests := array(
    select distinct btrim(item) from unnest(new.interests) item where btrim(item) <> ''
  );
  new.skills := array(
    select distinct btrim(item) from unnest(new.skills) item where btrim(item) <> ''
  );
  if tg_op = 'INSERT' then
    if not exists (
      select 1 from public.users where id = new.student_id and role = 'student'
    ) then
      raise exception 'Profiles are for students.' using errcode = '22023';
    end if;
    new.review_status := public.showcase_status(
      new.wants_public, 'draft', public.student_profile_content(new), null, null, false
    );
  else
    new.student_id := old.student_id;
    new.review_status := public.showcase_status(
      new.wants_public, old.review_status, public.student_profile_content(new),
      old.published, public.student_profile_content(old), old.wants_public
    );
  end if;
  return new;
end;
$$;

drop trigger if exists student_profiles_guard on public.student_profiles;
create trigger student_profiles_guard
  before insert or update on public.student_profiles
  for each row execute function public.student_profiles_guard();

create or replace function public.portfolio_projects_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  if current_setting('tth.showcase_review', true) = 'on' then
    return new;
  end if;
  new.skills := array(
    select distinct btrim(item) from unnest(new.skills) item where btrim(item) <> ''
  );
  if tg_op = 'INSERT' then
    if not exists (
      select 1 from public.users where id = new.student_id and role = 'student'
    ) then
      raise exception 'Portfolios are for students.' using errcode = '22023';
    end if;
    if (select count(*) from public.portfolio_projects where student_id = new.student_id) >= 60 then
      raise exception 'A portfolio holds up to 60 projects. Remove one to add another.'
        using errcode = '22023';
    end if;
    if new.image_path is not null and split_part(new.image_path, '/', 1) <> new.student_id::text then
      raise exception 'Use a picture you uploaded.' using errcode = '22023';
    end if;
    new.review_status := public.showcase_status(
      new.is_public, 'draft', public.portfolio_project_content(new), null, null, false
    );
  else
    new.student_id := old.student_id;
    if new.image_path is distinct from old.image_path and new.image_path is not null
      and split_part(new.image_path, '/', 1) <> new.student_id::text then
      raise exception 'Use a picture you uploaded.' using errcode = '22023';
    end if;
    new.review_status := public.showcase_status(
      new.is_public, old.review_status, public.portfolio_project_content(new),
      old.published, public.portfolio_project_content(old), old.is_public
    );
  end if;
  return new;
end;
$$;

drop trigger if exists portfolio_projects_guard on public.portfolio_projects;
create trigger portfolio_projects_guard
  before insert or update on public.portfolio_projects
  for each row execute function public.portfolio_projects_guard();

-- Access ---------------------------------------------------------------------
-- Students write only their own content; review and consent change only
-- through the functions below. The consent token is never readable: staff
-- get the link from profile_consent_token, so a student can't agree for
-- their own parent.

alter table public.student_profiles enable row level security;
revoke all on public.student_profiles from anon, authenticated;
grant select (
  student_id, handle, display_name, bio, interests, skills, show_avatar,
  wants_public, consent_name, consent_relationship, consent_method,
  consent_note, consent_at, review_status, review_note, reviewed_at,
  published, published_at, created_at, updated_at
) on public.student_profiles to authenticated;
grant insert (
  student_id, handle, display_name, bio, interests, skills, show_avatar, wants_public
) on public.student_profiles to authenticated;
grant update (
  handle, display_name, bio, interests, skills, show_avatar, wants_public
) on public.student_profiles to authenticated;

drop policy if exists "student profiles: own or admin" on public.student_profiles;
create policy "student profiles: own or admin" on public.student_profiles
  for select to authenticated
  using (student_id = auth.uid() or public.classroom_is_admin());

drop policy if exists "student profiles: create own" on public.student_profiles;
create policy "student profiles: create own" on public.student_profiles
  for insert to authenticated
  with check (student_id = auth.uid() and public.is_student());

drop policy if exists "student profiles: edit own" on public.student_profiles;
create policy "student profiles: edit own" on public.student_profiles
  for update to authenticated
  using (student_id = auth.uid())
  with check (student_id = auth.uid());

alter table public.portfolio_projects enable row level security;
revoke all on public.portfolio_projects from anon, authenticated;
grant select on public.portfolio_projects to authenticated;
grant insert (
  student_id, title, description, image_path, link, skills, completed_on,
  is_public, position, submission_id
) on public.portfolio_projects to authenticated;
grant update (
  title, description, image_path, link, skills, completed_on, is_public, position
) on public.portfolio_projects to authenticated;
grant delete on public.portfolio_projects to authenticated;

drop policy if exists "portfolio projects: own or admin" on public.portfolio_projects;
create policy "portfolio projects: own or admin" on public.portfolio_projects
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.classroom_is_admin()
    or public.tutor_teaches_student(student_id)
  );

drop policy if exists "portfolio projects: add own" on public.portfolio_projects;
create policy "portfolio projects: add own" on public.portfolio_projects
  for insert to authenticated
  with check (student_id = auth.uid() and public.is_student());

drop policy if exists "portfolio projects: edit own" on public.portfolio_projects;
create policy "portfolio projects: edit own" on public.portfolio_projects
  for update to authenticated
  using (student_id = auth.uid())
  with check (student_id = auth.uid());

drop policy if exists "portfolio projects: remove own or admin" on public.portfolio_projects;
create policy "portfolio projects: remove own or admin" on public.portfolio_projects
  for delete to authenticated
  using (student_id = auth.uid() or public.classroom_is_admin());

-- Achievements shown on a profile: all earned on the platform, nothing typed
-- by the student. For database functions only (see showcase_extras).
create or replace function public.showcase_extras_internal(p_student_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'level', (
      select r.level from public.student_progress_reports r
      where r.student_id = p_student_id and r.level is not null
      order by r.created_at desc limit 1
    ),
    'programme', (
      select c.title from public.users u
      join public.courses c on c.id = u.assigned_course_id
      where u.id = p_student_id
    ),
    'member_since', (
      select to_char(u.created_at, 'YYYY-MM') from public.users u where u.id = p_student_id
    ),
    'xp', (select coalesce(sum(x.xp), 0) from public.student_xp_rows(p_student_id) x),
    'badges', coalesce((
      select jsonb_agg(jsonb_build_object('name', b.name, 'icon', b.icon, 'count', b.n) order by b.n desc, b.name)
      from (
        select cb.name, cb.icon, count(*)::integer as n
        from public.classroom_badge_awards a
        join public.classroom_badges cb on cb.id = a.badge_id
        where a.student_id = p_student_id
        group by cb.name, cb.icon
      ) b
    ), '[]'::jsonb),
    'certificates', coalesce((
      select jsonb_agg(jsonb_build_object(
        'title', r.exam_title, 'course', r.course_name, 'date', r.exam_date,
        'label', r.performance_label
      ) order by r.exam_date desc nulls last)
      from public.student_results r
      where r.student_id = p_student_id and r.is_passed is true
    ), '[]'::jsonb)
  )
$$;

revoke all on function public.showcase_extras_internal(uuid) from public, anon, authenticated;

-- The same, for the student's own preview and for admins.
create or replace function public.showcase_extras(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not (p_student_id = auth.uid() or public.classroom_is_admin()) then
    raise exception 'You can only see your own profile.' using errcode = '42501';
  end if;
  return public.showcase_extras_internal(p_student_id);
end;
$$;

revoke all on function public.showcase_extras(uuid) from public, anon;
grant execute on function public.showcase_extras(uuid) to authenticated;

-- Public pages ----------------------------------------------------------------

create or replace function public.showcase_live_profile(p_handle text)
returns public.student_profiles
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.*
  from public.student_profiles p
  join public.users u on u.id = p.student_id
  where p.handle = lower(btrim(p_handle))
    and p.wants_public
    and p.consent_at is not null
    and p.published is not null
    and p.review_status <> 'hidden'
    and u.role = 'student'
    and u.is_active is distinct from false
$$;

revoke all on function public.showcase_live_profile(text) from public, anon, authenticated;

-- /u/<handle>: null unless the profile is live.
create or replace function public.public_student_profile(p_handle text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'handle', p.handle,
    'display_name', p.published ->> 'display_name',
    'bio', p.published ->> 'bio',
    'interests', coalesce(p.published -> 'interests', '[]'::jsonb),
    'skills', coalesce(p.published -> 'skills', '[]'::jsonb),
    'avatar_url', p.published ->> 'avatar_url',
    'projects', (
      select count(*) from public.portfolio_projects pp
      where pp.student_id = p.student_id and pp.is_public
        and pp.published is not null and pp.review_status <> 'hidden'
    )
  ) || public.showcase_extras_internal(p.student_id)
  from public.showcase_live_profile(p_handle) p
  where p.student_id is not null
$$;

-- /u/<handle>/portfolio: the approved public projects.
create or replace function public.public_student_portfolio(p_handle text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'handle', p.handle,
    'display_name', p.published ->> 'display_name',
    'avatar_url', p.published ->> 'avatar_url',
    'projects', coalesce((
      select jsonb_agg(pp.published || jsonb_build_object('id', pp.id)
        order by pp.position, pp.published ->> 'completed_on' desc nulls last, pp.created_at desc)
      from public.portfolio_projects pp
      where pp.student_id = p.student_id and pp.is_public
        and pp.published is not null and pp.review_status <> 'hidden'
    ), '[]'::jsonb)
  )
  from public.showcase_live_profile(p_handle) p
  where p.student_id is not null
$$;

revoke all on function public.public_student_profile(text) from public;
revoke all on function public.public_student_portfolio(text) from public;
grant execute on function public.public_student_profile(text) to anon, authenticated;
grant execute on function public.public_student_portfolio(text) to anon, authenticated;

-- Parent consent ----------------------------------------------------------------

-- Staff copy the consent link (/consent/<token>) to send to the parent.
create or replace function public.profile_consent_token(p_student_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_token uuid;
begin
  if not public.classroom_is_admin() then
    raise exception 'Only admins can send consent links.' using errcode = '42501';
  end if;
  select consent_token into v_token from public.student_profiles where student_id = p_student_id;
  return v_token;
end;
$$;

revoke all on function public.profile_consent_token(uuid) from public, anon;
grant execute on function public.profile_consent_token(uuid) to authenticated;

-- What the parent is agreeing to, on the consent page.
create or replace function public.profile_consent_request(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'display_name', btrim(p.display_name),
    'handle', p.handle,
    'bio', btrim(p.bio),
    'interests', to_jsonb(p.interests),
    'skills', to_jsonb(p.skills),
    'show_avatar', p.show_avatar,
    'wants_public', p.wants_public,
    'public_projects', (
      select count(*) from public.portfolio_projects pp
      where pp.student_id = p.student_id and pp.is_public
    ),
    'consent_name', p.consent_name,
    'consent_at', p.consent_at
  )
  from public.student_profiles p
  where p.consent_token = p_token
$$;

-- The parent agrees, or withdraws (which also makes the profile private).
create or replace function public.profile_consent_answer(
  p_token uuid,
  p_agree boolean,
  p_name text default null,
  p_relationship text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_student uuid;
begin
  select student_id into v_student from public.student_profiles where consent_token = p_token;
  if v_student is null then
    raise exception 'This consent link isn''t valid any more. Ask Tech Talk Hub for a new one.'
      using errcode = 'P0002';
  end if;
  perform set_config('tth.showcase_review', 'on', true);
  if p_agree then
    if char_length(btrim(coalesce(p_name, ''))) < 2 then
      raise exception 'Type your full name to agree.' using errcode = '22023';
    end if;
    update public.student_profiles set
      consent_name = left(btrim(p_name), 80),
      consent_relationship = left(nullif(btrim(coalesce(p_relationship, '')), ''), 40),
      consent_method = 'link',
      consent_note = null,
      consent_at = now(),
      consent_recorded_by = null,
      updated_at = now()
    where student_id = v_student;
  else
    update public.student_profiles set
      consent_name = null, consent_relationship = null, consent_method = null,
      consent_note = null, consent_at = null, consent_recorded_by = null,
      wants_public = false,
      review_status = case when review_status = 'hidden' then 'hidden' else 'draft' end,
      published = null, published_at = null,
      updated_at = now()
    where student_id = v_student;
  end if;
  perform set_config('tth.showcase_review', 'off', true);
  return public.profile_consent_request(p_token);
end;
$$;

revoke all on function public.profile_consent_request(uuid) from public;
revoke all on function public.profile_consent_answer(uuid, boolean, text, text) from public;
grant execute on function public.profile_consent_request(uuid) to anon, authenticated;
grant execute on function public.profile_consent_answer(uuid, boolean, text, text) to anon, authenticated;

-- Staff record consent given another way (a call, WhatsApp, in person), or
-- withdraw it.
create or replace function public.record_profile_consent(
  p_student_id uuid,
  p_agree boolean,
  p_name text default null,
  p_relationship text default null,
  p_note text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.classroom_is_admin() then
    raise exception 'Only admins can record consent.' using errcode = '42501';
  end if;
  if p_agree and char_length(btrim(coalesce(p_name, ''))) < 2 then
    raise exception 'Enter the name of the parent or guardian who agreed.' using errcode = '22023';
  end if;
  perform set_config('tth.showcase_review', 'on', true);
  update public.student_profiles set
    consent_name = case when p_agree then left(btrim(p_name), 80) end,
    consent_relationship = case when p_agree then left(nullif(btrim(coalesce(p_relationship, '')), ''), 40) end,
    consent_method = case when p_agree then 'staff' end,
    consent_note = case when p_agree then left(nullif(btrim(coalesce(p_note, '')), ''), 300) end,
    consent_at = case when p_agree then now() end,
    consent_recorded_by = case when p_agree then auth.uid() end,
    wants_public = case when p_agree then wants_public else false end,
    published = case when p_agree then published end,
    published_at = case when p_agree then published_at end,
    updated_at = now()
  where student_id = p_student_id;
  if not found then
    raise exception 'This student hasn''t made a profile yet.' using errcode = 'P0002';
  end if;
  perform set_config('tth.showcase_review', 'off', true);
end;
$$;

revoke all on function public.record_profile_consent(uuid, boolean, text, text, text) from public, anon;
grant execute on function public.record_profile_consent(uuid, boolean, text, text, text) to authenticated;

-- Admin review --------------------------------------------------------------------

-- p_kind: 'profile' (p_id = the student's id) or 'project'.
-- p_action: 'approve' publishes what the student has now; 'hide' takes it
-- down until the student changes it and it's approved again.
create or replace function public.showcase_review(
  p_kind text,
  p_id uuid,
  p_action text,
  p_note text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 500);
begin
  if not public.classroom_is_admin() then
    raise exception 'Only admins can review portfolios.' using errcode = '42501';
  end if;
  if p_kind not in ('profile', 'project') or p_action not in ('approve', 'hide') then
    raise exception 'Unknown review action.' using errcode = '22023';
  end if;
  perform set_config('tth.showcase_review', 'on', true);

  if p_kind = 'profile' and p_action = 'approve' then
    update public.student_profiles p set
      review_status = 'approved',
      published = public.student_profile_content(p) || jsonb_build_object(
        'avatar_url', case when p.show_avatar then (
          select u.avatar_url from public.users u where u.id = p.student_id
        ) end
      ),
      published_at = now(), reviewed_by = auth.uid(), reviewed_at = now(), review_note = v_note
    where p.student_id = p_id and p.wants_public and p.consent_at is not null;
    if not found then
      raise exception 'A parent or guardian has to agree, and the student has to ask to share it, before this profile can go public.'
        using errcode = '22023';
    end if;
  elsif p_kind = 'profile' then
    update public.student_profiles set
      review_status = 'hidden', published = null, published_at = null,
      reviewed_by = auth.uid(), reviewed_at = now(), review_note = v_note
    where student_id = p_id;
  elsif p_action = 'approve' then
    update public.portfolio_projects p set
      review_status = 'approved',
      published = public.portfolio_project_content(p),
      published_at = now(), reviewed_by = auth.uid(), reviewed_at = now(), review_note = v_note
    where p.id = p_id and p.is_public;
    if not found then
      raise exception 'The student made this project private, so there''s nothing to approve.'
        using errcode = '22023';
    end if;
  else
    update public.portfolio_projects set
      review_status = 'hidden', published = null, published_at = null,
      reviewed_by = auth.uid(), reviewed_at = now(), review_note = v_note
    where id = p_id;
  end if;

  if not found then
    raise exception 'That item no longer exists.' using errcode = 'P0002';
  end if;
  perform set_config('tth.showcase_review', 'off', true);
end;
$$;

revoke all on function public.showcase_review(text, uuid, text, text) from public, anon;
grant execute on function public.showcase_review(text, uuid, text, text) to authenticated;

-- Who to ask for consent: the family's contact from billing, the lead or the
-- trial booking, for admins only.
create or replace function public.showcase_parent_contact(p_student_id uuid)
returns table (name text, phone text, email text, source text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.classroom_is_admin() then
    raise exception 'Only admins can see family contacts.' using errcode = '42501';
  end if;
  return query
  select b.parent_name, b.parent_phone, b.parent_email, 'billing'::text
  from public.student_billing b
  where b.student_id = p_student_id
    and coalesce(b.parent_phone, b.parent_email) is not null
  union all
  select l.parent_name, l.phone, l.email, 'lead'::text
  from public.leads l
  where l.student_user_id = p_student_id
    and coalesce(l.phone, l.email) is not null
  union all
  select t.parent_name, t.parent_phone, t.parent_email, 'trial'::text
  from public.trial_bookings t
  join public.leads l on l.id = t.lead_id
  where l.student_user_id = p_student_id
    and coalesce(t.parent_phone, t.parent_email) is not null;
end;
$$;

revoke all on function public.showcase_parent_contact(uuid) from public, anon;
grant execute on function public.showcase_parent_contact(uuid) to authenticated;
