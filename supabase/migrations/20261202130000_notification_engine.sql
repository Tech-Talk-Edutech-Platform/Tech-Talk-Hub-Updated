-- Central notification & follow-up engine.
--
-- One scheduler and one history for every reminder and follow-up on the
-- platform, whatever the channel:
--
--   notification_jobs   every message to send: who to, which channel
--                       (whatsapp, email, sms, in_app), when, and what happened
--                       (pending → sending → sent → delivered/read, or failed /
--                       cancelled). dedupe_key is unique, so the same reminder
--                       can never be queued, or sent, twice.
--   message_templates   the editable wording, with placeholders such as
--                       @clientName and {{Child Name}}. Switching one off stops
--                       that message.
--   follow_ups          the sales team's tasks (call this parent, offer a new
--                       time...), with follow_up_events as their history.
--   call_logs           calls to parents, by phone or click-to-call.
--   contact_preferences parents who opted out of promotional follow-ups.
--
-- Who does the sending:
--   * in-app notifications: the database itself, every minute
--     (notification_db_tick(), scheduled with pg_cron below). It also raises
--     follow-ups that fall due, escalates unattended ones and closes classes
--     left running.
--   * WhatsApp, email and SMS: the API server (server/services/notifications),
--     which claims due jobs with notification_claim_jobs(). Until the WhatsApp
--     Cloud API keys are set, due WhatsApp messages land in the sales team's
--     WhatsApp queue (whatsapp_messages) for one-tap sending, as before.
--
-- What creates jobs:
--   * trial bookings (insert / reschedule / tutor change / outcome / cancel):
--     the full trial sequence from the brief (confirmation, 24 h, 1 h and
--     10 min reminders, tutor reminders, "not started" alert, post-trial and
--     missed-trial follow-ups).
--   * booked regular and make-up classes: tutor reminders (24 h, 10 min,
--     start), the student's reminder, the parent's WhatsApp reminder and the
--     "not started" alert.
--   * the tutor's End class report on a trial: completed → attended,
--     "no-show" → missed, which starts the matching follow-ups. Nothing marks a
--     trial missed just because it hasn't started.
--
-- book_trial() used to queue its own WhatsApp confirmation and 2-hour
-- reminder. The engine sends a fuller sequence, so those two inserts are now
-- skipped (whatsapp_messages_engine_guard) to avoid double messages.

-- PART 1 ── tables ------------------------------------------------------------

alter table public.users add column if not exists phone text;

create table if not exists public.message_templates (
  key text primary key check (key ~ '^[a-z0-9_]{3,60}$'),
  channel text not null check (channel in ('whatsapp', 'email', 'sms', 'in_app')),
  audience text not null check (audience in ('parent', 'tutor', 'staff', 'student')),
  name text not null,
  description text,
  subject text,
  body text not null check (char_length(body) between 1 and 4000),
  -- 'marketing' messages respect opt-outs; 'service' ones (class reminders,
  -- invoices) always go.
  category text not null default 'service' check (category in ('service', 'marketing')),
  enabled boolean not null default true,
  -- The template's name once Meta approves it, and the placeholders that fill
  -- its {{1}}, {{2}}... in order. Without a name the text is sent as is,
  -- which WhatsApp only accepts within 24 hours of the parent's last message.
  wa_template_name text,
  wa_language text not null default 'en',
  wa_params text[] not null default '{}',
  updated_by uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.notification_jobs (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  event text not null,
  template_key text references public.message_templates(key) on update cascade on delete set null,
  channel text not null check (channel in ('whatsapp', 'email', 'sms', 'in_app')),
  category text not null default 'service' check (category in ('service', 'marketing')),
  recipient_user_id uuid references public.users(id) on delete set null,
  recipient_phone text,
  recipient_email text,
  recipient_name text,
  recipient_time_zone text,
  trial_booking_id uuid references public.trial_bookings(id) on delete set null,
  lead_id uuid references public.leads(id) on delete set null,
  calendar_event_id uuid references public.calendar_events(id) on delete set null,
  student_user_id uuid references public.users(id) on delete set null,
  tutor_id uuid references public.users(id) on delete set null,
  marketer_id uuid references public.users(id) on delete set null,
  follow_up_id uuid,
  payload jsonb not null default '{}'::jsonb,
  subject text,
  body text,
  scheduled_for timestamptz not null,
  -- Non-urgent messages wait for the recipient's daytime (08:00–20:00).
  respect_quiet_hours boolean not null default false,
  -- 'class_not_started': only sent if the class still hasn't started.
  condition text check (condition in ('class_not_started')),
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'delivered', 'read', 'failed', 'cancelled')),
  -- WhatsApp without the API: waiting in the sales team's queue.
  needs_manual boolean not null default false,
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  next_attempt_at timestamptz,
  locked_at timestamptz,
  last_error text,
  provider text,
  provider_message_id text,
  whatsapp_message_id uuid references public.whatsapp_messages(id) on delete set null,
  sent_via text,
  cancel_reason text,
  sent_at timestamptz,
  delivered_at timestamptz,
  failed_at timestamptz,
  cancelled_at timestamptz,
  created_by uuid references public.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists notification_jobs_due_idx
  on public.notification_jobs (scheduled_for) where status = 'pending';
create index if not exists notification_jobs_booking_idx on public.notification_jobs (trial_booking_id);
create index if not exists notification_jobs_event_idx on public.notification_jobs (calendar_event_id);
create index if not exists notification_jobs_lead_idx on public.notification_jobs (lead_id);
create index if not exists notification_jobs_follow_up_idx on public.notification_jobs (follow_up_id);
create index if not exists notification_jobs_created_idx on public.notification_jobs (created_at desc);
create index if not exists notification_jobs_provider_idx
  on public.notification_jobs (provider_message_id) where provider_message_id is not null;

create table if not exists public.contact_preferences (
  -- Digits only, with the country code (254712345678).
  phone text primary key check (phone ~ '^[0-9]{6,16}$'),
  marketing_opt_out boolean not null default false,
  opted_out_at timestamptz,
  source text,
  note text,
  updated_by uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete set null,
  trial_booking_id uuid references public.trial_bookings(id) on delete set null,
  student_user_id uuid references public.users(id) on delete set null,
  parent_name text,
  parent_phone text,
  parent_email text,
  student_name text,
  tutor_id uuid references public.users(id) on delete set null,
  marketer_id uuid references public.users(id) on delete set null,
  type text not null check (type in (
    'enrollment', 'reschedule', 'missed_trial', 'final_follow_up', 'callback',
    'fee_reminder', 'renewal', 'progress_update', 'general'
  )),
  title text not null check (char_length(title) between 1 and 200),
  due_at timestamptz not null,
  status text not null default 'upcoming'
    check (status in ('upcoming', 'rescheduled', 'completed', 'cancelled')),
  important boolean not null default false,
  source text not null default 'manual' check (source in ('manual', 'auto')),
  dedupe_key text unique,
  outcome text,
  cancel_reason text,
  reschedule_count integer not null default 0,
  due_notified_at timestamptz,
  escalated_at timestamptz,
  completed_at timestamptz,
  completed_by uuid references public.users(id) on delete set null,
  cancelled_at timestamptz,
  cancelled_by uuid references public.users(id) on delete set null,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists follow_ups_due_idx
  on public.follow_ups (due_at) where status in ('upcoming', 'rescheduled');
create index if not exists follow_ups_marketer_idx on public.follow_ups (marketer_id);
create index if not exists follow_ups_lead_idx on public.follow_ups (lead_id);
create index if not exists follow_ups_booking_idx on public.follow_ups (trial_booking_id);

alter table public.notification_jobs
  drop constraint if exists notification_jobs_follow_up_id_fkey;
alter table public.notification_jobs
  add constraint notification_jobs_follow_up_id_fkey
  foreign key (follow_up_id) references public.follow_ups(id) on delete set null;

create table if not exists public.follow_up_events (
  id uuid primary key default gen_random_uuid(),
  follow_up_id uuid not null references public.follow_ups(id) on delete cascade,
  kind text not null check (kind in (
    'created', 'edited', 'note', 'rescheduled', 'completed', 'cancelled', 'reopened', 'call', 'message'
  )),
  note text,
  from_due timestamptz,
  to_due timestamptz,
  actor_id uuid references public.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists follow_up_events_follow_up_idx on public.follow_up_events (follow_up_id, created_at);

create table if not exists public.call_logs (
  id uuid primary key default gen_random_uuid(),
  follow_up_id uuid references public.follow_ups(id) on delete set null,
  lead_id uuid references public.leads(id) on delete set null,
  trial_booking_id uuid references public.trial_bookings(id) on delete set null,
  caller_id uuid references public.users(id) on delete set null default auth.uid(),
  to_phone text not null,
  from_phone text,
  method text not null default 'phone' check (method in ('phone', 'click_to_call')),
  provider_session_id text unique,
  status text not null default 'logged'
    check (status in ('logged', 'initiated', 'ringing', 'answered', 'completed', 'failed', 'no_answer')),
  outcome text check (outcome in ('reached', 'no_answer', 'busy', 'wrong_number', 'call_back_later', 'not_interested')),
  duration_seconds integer check (duration_seconds >= 0),
  cost text,
  recording_url text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists call_logs_lead_idx on public.call_logs (lead_id);
create index if not exists call_logs_follow_up_idx on public.call_logs (follow_up_id);

-- WhatsApp messages the engine hands to the sales team carry their job.
alter table public.whatsapp_messages
  add column if not exists job_id uuid references public.notification_jobs(id) on delete set null;
alter table public.whatsapp_messages drop constraint if exists whatsapp_messages_template_check;
alter table public.whatsapp_messages
  add constraint whatsapp_messages_template_check
  check (template is null or template ~ '^[a-z0-9_]{3,60}$');


-- PART 2 ── access -------------------------------------------------------------

alter table public.message_templates enable row level security;
alter table public.notification_jobs enable row level security;
alter table public.contact_preferences enable row level security;
alter table public.follow_ups enable row level security;
alter table public.follow_up_events enable row level security;
alter table public.call_logs enable row level security;

revoke all on public.message_templates, public.notification_jobs, public.contact_preferences,
  public.follow_ups, public.follow_up_events, public.call_logs from public, anon;
-- Reads only: every change goes through the functions below, which re-check
-- who is asking.
grant select on public.message_templates, public.notification_jobs, public.contact_preferences,
  public.follow_ups, public.follow_up_events, public.call_logs to authenticated;
grant all on public.message_templates, public.notification_jobs, public.contact_preferences,
  public.follow_ups, public.follow_up_events, public.call_logs to service_role;

-- A rep sees their own families and unassigned ones; admins see everything.
create or replace function public.follow_up_visible(p_marketer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.classroom_is_admin()
    or (public.is_marketer() and (p_marketer_id is null or p_marketer_id = auth.uid()));
$$;
revoke all on function public.follow_up_visible(uuid) from public, anon;
grant execute on function public.follow_up_visible(uuid) to authenticated;

drop policy if exists "templates: staff read" on public.message_templates;
create policy "templates: staff read" on public.message_templates
  for select to authenticated using (public.classroom_is_admin() or public.is_marketer());

drop policy if exists "jobs: admins and the rep read" on public.notification_jobs;
create policy "jobs: admins and the rep read" on public.notification_jobs
  for select to authenticated using (
    public.classroom_is_admin()
    or (public.is_marketer() and channel <> 'in_app'
        and (marketer_id is null or marketer_id = auth.uid()))
  );

drop policy if exists "contact preferences: staff read" on public.contact_preferences;
create policy "contact preferences: staff read" on public.contact_preferences
  for select to authenticated using (public.classroom_is_admin() or public.is_marketer());

drop policy if exists "follow-ups: admins and the rep read" on public.follow_ups;
create policy "follow-ups: admins and the rep read" on public.follow_ups
  for select to authenticated using (public.follow_up_visible(marketer_id));

drop policy if exists "follow-up events: with the follow-up" on public.follow_up_events;
create policy "follow-up events: with the follow-up" on public.follow_up_events
  for select to authenticated using (
    exists (
      select 1 from public.follow_ups f
      where f.id = follow_up_events.follow_up_id and public.follow_up_visible(f.marketer_id)
    )
  );

drop policy if exists "calls: admins and the caller read" on public.call_logs;
create policy "calls: admins and the caller read" on public.call_logs
  for select to authenticated using (
    public.classroom_is_admin()
    or caller_id = auth.uid()
    or exists (
      select 1 from public.follow_ups f
      where f.id = call_logs.follow_up_id and public.follow_up_visible(f.marketer_id)
    )
  );


-- PART 3 ── templates (the wording from the brief) -----------------------------

insert into public.message_templates (key, channel, audience, name, description, category, body, wa_params) values
('trial_registration', 'whatsapp', 'parent', 'A · Registration confirmation',
 'Sent right after a trial is booked.', 'service',
 E'Hi @clientName! 👋\nThank you for choosing Tech Talk Hub for your child''s coding journey! 🚀\nYour FREE coding trial has been booked successfully, and a tutor has been assigned.\nWe''re excited to meet your young creator!\nWe''ll share your confirmed class details shortly.\n– Tech Talk Hub',
 '{clientName}'),
('trial_confirmation_details', 'whatsapp', 'parent', 'B · Booking confirmation with tutor and class details',
 'Sent a minute after A, with the assigned tutor and the classroom link.', 'service',
 E'Hi @clientName! 👋\nGood news! Your child''s FREE coding trial is confirmed! 🚀\n📅 Date: {{Trial Date}}\n⏰ Time: {{Confirmed Time}}\n👩‍🏫 Tutor: {{Tutor Name}}\n⏳ Duration: 1 Hour\n💻 Join your virtual classroom: {{Classroom Link}}\nYou can also access the class through your child''s Student Dashboard.\nSee you in class!\n– Tech Talk Hub',
 '{clientName,Trial Date,Confirmed Time,Tutor Name,Classroom Link}'),
('trial_reminder_24h', 'whatsapp', 'parent', 'C · One day before',
 '24 hours before the trial.', 'service',
 E'Hi @clientName! 👋\nA friendly reminder that {{Child Name}}''s FREE coding trial is scheduled for tomorrow!\n📅 {{Trial Date}}\n⏰ {{Confirmed Time}}\n💻 Classroom link: {{Classroom Link}}\nPlease have a laptop or computer ready.\nWe look forward to seeing your child! 🚀\n– Tech Talk Hub',
 '{clientName,Child Name,Trial Date,Confirmed Time,Classroom Link}'),
('trial_reminder_1h', 'whatsapp', 'parent', 'D · One hour before',
 'Preparation reminder an hour before.', 'service',
 E'Hi @clientName! 👋\n{{Child Name}}''s coding class starts in one hour! 🚀\nPlease ensure they have a laptop or computer and a stable internet connection ready.\nClassroom link: {{Classroom Link}}\nSee you soon!\n– Tech Talk Hub',
 '{clientName,Child Name,Classroom Link}'),
('trial_reminder_10m', 'whatsapp', 'parent', 'E · Ten minutes before',
 'Final joining reminder.', 'service',
 E'Hi @clientName! 👋\nJust a reminder that {{Child Name}}''s coding class starts in 10 minutes! 🚀\nRemember to join using the classroom link:\n{{Classroom Link}}\nSee you in class!\n– Tech Talk Hub',
 '{clientName,Child Name,Classroom Link}'),
('trial_enrollment_follow_up', 'whatsapp', 'parent', 'F · After an attended trial',
 'Enrollment follow-up, 30 minutes after an attended trial ends.', 'marketing',
 E'Hi @clientName! 👋\nWe hope {{Child Name}} enjoyed their first coding experience with Tech Talk Hub! 🚀\nWe''d love to help them continue developing their coding and problem-solving skills.\nWould you like us to share our programmes and enrollment options?\n– Tech Talk Hub',
 '{clientName,Child Name}'),
('trial_missed_30m', 'whatsapp', 'parent', 'G · Missed trial, 30 minutes after',
 'Check-in when the tutor reports a no-show.', 'service',
 E'Hi @clientName! 👋\nWe noticed {{Child Name}} couldn''t join their scheduled FREE coding trial today.\nWe hope everything is okay! 😊\nWas there any challenge accessing the virtual classroom or attending the session?\nWe''re happy to help.\n– Tech Talk Hub 🚀',
 '{clientName,Child Name}'),
('trial_missed_next_day', 'whatsapp', 'parent', 'H · Missed trial, next day',
 'Rescheduling offer the day after a missed trial.', 'marketing',
 E'Hi @clientName! 👋\nWe''d still love to give {{Child Name}} the opportunity to experience coding with Tech Talk Hub! 🚀\nYou can reschedule their FREE trial for another convenient day and time.\nWould you like us to arrange a new session?\n– Tech Talk Hub',
 '{clientName,Child Name}'),
('trial_missed_final', 'whatsapp', 'parent', 'I · Missed trial, final follow-up after 3 days',
 'Last message three days after a missed trial.', 'marketing',
 E'Hi @clientName! 👋\nJust checking in one last time regarding {{Child Name}}''s FREE coding trial.\nWe''d be delighted to welcome them to Tech Talk Hub and introduce them to the exciting world of coding.\nIf you''re still interested, simply reply YES, and our admissions team will assist you with rescheduling.\nThank you for considering Tech Talk Hub! 🚀\n– Tech Talk Hub',
 '{clientName,Child Name}'),
('trial_rescheduled', 'whatsapp', 'parent', 'Trial moved to a new time',
 'Sent when a booked trial is rescheduled. Replaces the old reminders.', 'service',
 E'Hi @clientName! 👋\n{{Child Name}}''s FREE coding trial has a new time:\n📅 {{Trial Date}}\n⏰ {{Confirmed Time}}\n👩‍🏫 Tutor: {{Tutor Name}}\n💻 Classroom link: {{Classroom Link}}\nReply here if this time doesn''t work for you.\n– Tech Talk Hub',
 '{clientName,Child Name,Trial Date,Confirmed Time,Tutor Name,Classroom Link}'),
('trial_tutor_changed', 'whatsapp', 'parent', 'New tutor for the trial',
 'Sent when the trial moves to another tutor.', 'service',
 E'Hi @clientName! 👋\nA quick update: {{Child Name}}''s FREE coding trial on {{Trial Date}} at {{Confirmed Time}} will now be taught by {{Tutor Name}}.\n💻 Classroom link: {{Classroom Link}}\nSee you in class! 🚀\n– Tech Talk Hub',
 '{clientName,Child Name,Trial Date,Confirmed Time,Tutor Name,Classroom Link}'),
('trial_cancelled', 'whatsapp', 'parent', 'Trial cancelled',
 'Sent when a trial the parent was told about is cancelled.', 'service',
 E'Hi @clientName! 👋\n{{Child Name}}''s FREE coding trial on {{Trial Date}} at {{Confirmed Time}} has been cancelled.\nReply here and we''ll gladly find a new time that suits you. 🚀\n– Tech Talk Hub',
 '{clientName,Child Name,Trial Date,Confirmed Time}'),
('class_reminder_parent', 'whatsapp', 'parent', 'Regular class, one hour before',
 'Reminder before a booked regular or make-up class.', 'service',
 E'Hi @clientName! 👋\n{{Child Name}}''s coding class with {{Tutor Name}} starts in one hour ({{Confirmed Time}}). 🚀\nPlease have a laptop or computer and a stable internet connection ready.\n– Tech Talk Hub',
 '{clientName,Child Name,Tutor Name,Confirmed Time}')
on conflict (key) do nothing;


-- PART 4 ── queueing helpers ------------------------------------------------------

-- Queues one message, once. Returns the new job's id, or null when it was
-- already queued, has nobody to go to, or its template is switched off.
create or replace function public.notify_enqueue(
  p_dedupe_key text,
  p_event text,
  p_channel text,
  p_scheduled_for timestamptz,
  p_body text default null,
  p_template_key text default null,
  p_recipient_user_id uuid default null,
  p_recipient_phone text default null,
  p_recipient_email text default null,
  p_recipient_name text default null,
  p_recipient_time_zone text default null,
  p_trial_booking_id uuid default null,
  p_lead_id uuid default null,
  p_calendar_event_id uuid default null,
  p_student_user_id uuid default null,
  p_tutor_id uuid default null,
  p_marketer_id uuid default null,
  p_follow_up_id uuid default null,
  p_category text default null,
  p_quiet_hours boolean default false,
  p_condition text default null,
  p_payload jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_category text := p_category;
  v_subject text;
begin
  if p_channel in ('whatsapp', 'sms') and nullif(btrim(coalesce(p_recipient_phone, '')), '') is null then
    return null;
  end if;
  if p_channel = 'email' and coalesce(p_recipient_email, '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    return null;
  end if;
  if p_channel = 'in_app' and p_recipient_user_id is null then
    return null;
  end if;
  if p_template_key is not null then
    select coalesce(v_category, t.category), t.subject into v_category, v_subject
    from public.message_templates t
    where t.key = p_template_key and t.enabled;
    if not found then
      return null;
    end if;
  end if;

  insert into public.notification_jobs (
    dedupe_key, event, template_key, channel, category,
    recipient_user_id, recipient_phone, recipient_email, recipient_name, recipient_time_zone,
    trial_booking_id, lead_id, calendar_event_id, student_user_id, tutor_id, marketer_id, follow_up_id,
    payload, subject, body, scheduled_for, respect_quiet_hours, condition, created_by
  ) values (
    p_dedupe_key, p_event, p_template_key, p_channel, coalesce(v_category, 'service'),
    p_recipient_user_id, nullif(btrim(p_recipient_phone), ''), nullif(btrim(p_recipient_email), ''),
    p_recipient_name, p_recipient_time_zone,
    p_trial_booking_id, p_lead_id, p_calendar_event_id, p_student_user_id, p_tutor_id, p_marketer_id, p_follow_up_id,
    coalesce(p_payload, '{}'::jsonb), v_subject, p_body, p_scheduled_for, p_quiet_hours, p_condition, auth.uid()
  )
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.notify_enqueue(text, text, text, timestamptz, text, text, uuid, text, text, text, text,
  uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, boolean, text, jsonb) from public, anon, authenticated;

-- Admins (owner, operations) plus the family's sales rep; when no rep has the
-- family yet, the whole sales team.
create or replace function public.notify_staff_ids(p_marketer_id uuid, p_include_sales boolean default true)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select u.id from public.users u
  where u.is_active is not false
    and (
      u.role in ('owner', 'operations_admin')
      or (p_include_sales and u.role = 'marketer'
          and (u.id = p_marketer_id or p_marketer_id is null))
    );
$$;
revoke all on function public.notify_staff_ids(uuid, boolean) from public, anon, authenticated;

create or replace function public.first_name(p_name text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(nullif(split_part(btrim(coalesce(p_name, '')), ' ', 1), ''), coalesce(p_name, ''));
$$;

-- Cancels a set of pending jobs and says why.
create or replace function public.notify_cancel(p_ids uuid[], p_reason text)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  update public.notification_jobs
  set status = 'cancelled', cancelled_at = now(), cancel_reason = p_reason, updated_at = now()
  where id = any(p_ids) and status = 'pending';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.notify_cancel(uuid[], text) from public, anon, authenticated;

-- An automatic follow-up task, once per key.
create or replace function public.follow_up_auto(
  p_key text,
  p_booking_id uuid,
  p_type text,
  p_title text,
  p_due timestamptz,
  p_important boolean default false,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  insert into public.follow_ups (
    lead_id, trial_booking_id, student_user_id, parent_name, parent_phone, parent_email,
    student_name, tutor_id, marketer_id, type, title, due_at, important, source, dedupe_key, created_by
  )
  select b.lead_id, b.id, l.student_user_id, b.parent_name, b.parent_phone, b.parent_email,
    b.student_name, b.mentor_id, coalesce(b.marketer_id, l.marketer_id), p_type, p_title, p_due,
    p_important, 'auto', p_key, null
  from public.trial_bookings b
  left join public.leads l on l.id = b.lead_id
  where b.id = p_booking_id
  on conflict (dedupe_key) do nothing
  returning id into v_id;

  if v_id is not null then
    insert into public.follow_up_events (follow_up_id, kind, note, actor_id)
    values (v_id, 'created', coalesce(p_note, 'Created automatically.'), null);
  end if;
  return v_id;
end;
$$;
revoke all on function public.follow_up_auto(text, uuid, text, text, timestamptz, boolean, text) from public, anon, authenticated;

-- 10:00 in Nairobi on the day after p_at.
create or replace function public.next_day_morning(p_at timestamptz)
returns timestamptz
language sql
stable
set search_path = public, pg_temp
as $$
  select (date_trunc('day', p_at at time zone 'Africa/Nairobi') + interval '1 day 10 hours')
    at time zone 'Africa/Nairobi';
$$;

-- Whether the tutor has started the class (or it no longer needs watching).
create or replace function public.class_has_started(p_event_id uuid, p_booking_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
      select 1 from public.calendar_events e
      where e.id = p_event_id
        and (e.session_status in ('ongoing', 'completed') or e.started_at is not null
             or e.booking_status = 'cancelled' or e.title = 'Free Slot')
    )
    or exists (
      select 1 from public.classroom_sessions s
      where (s.calendar_event_id = p_event_id
             or (p_booking_id is not null and s.trial_booking_id = p_booking_id))
        and s.status in ('live', 'completed', 'not_completed', 'cancelled')
    )
    or exists (
      select 1 from public.trial_bookings b
      where b.id = p_booking_id and (b.status <> 'scheduled' or b.removed_at is not null)
    );
$$;
revoke all on function public.class_has_started(uuid, uuid) from public, anon, authenticated;


-- PART 5 ── trial sequence ------------------------------------------------------

-- (Re)builds a trial's reminders from its current time, tutor and status.
-- p_reason: 'booked' sends the confirmation messages, 'rescheduled' and
-- 'tutor_changed' tell the family about the change, 'refresh' only lines the
-- reminders up with the booking. Old reminders (wrong time or tutor) are
-- cancelled; reminders already queued are left alone, so it is safe to call
-- any number of times.
create or replace function public.trial_notifications_sync(p_booking_id uuid, p_reason text default 'refresh')
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  b public.trial_bookings;
  e public.calendar_events;
  v_student_user uuid;
  v_tutor_name text;
  v_tutor_zone text;
  v_epoch text;
  v_keys text[] := '{}';
  v_key text;
  v_staff uuid;
  v_zone text;
  v_now timestamptz := now();
begin
  select * into b from public.trial_bookings where id = p_booking_id;
  if not found then
    return;
  end if;

  if b.removed_at is not null or b.status = 'cancelled' then
    perform public.notify_cancel(array(
      select id from public.notification_jobs
      where trial_booking_id = b.id and status = 'pending'
        and (event like 'trial.pre.%' or event like 'trial.notice.%' or event like 'trial.post.%'
             or event = 'trial.booked.staff')
    ), 'Trial cancelled or removed');
    return;
  end if;

  if b.status <> 'scheduled' then
    perform public.notify_cancel(array(
      select id from public.notification_jobs
      where trial_booking_id = b.id and status = 'pending'
        and (event like 'trial.pre.%' or event like 'trial.notice.%')
    ), 'Trial outcome recorded');
    if b.status in ('converted', 'lost') then
      perform public.notify_cancel(array(
        select id from public.notification_jobs
        where trial_booking_id = b.id and status = 'pending' and event like 'trial.post.%'
      ), case when b.status = 'converted' then 'Family enrolled' else 'Marked not interested' end);
    end if;
    if b.status = 'converted' then
      with closed as (
        update public.follow_ups
        set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Family enrolled', updated_at = now()
        where trial_booking_id = b.id and source = 'auto' and status in ('upcoming', 'rescheduled')
          and type in ('enrollment', 'reschedule', 'missed_trial', 'final_follow_up')
        returning id
      )
      insert into public.follow_up_events (follow_up_id, kind, note, actor_id)
      select id, 'cancelled', 'Closed automatically: the family enrolled.', null from closed;
    end if;
    return;
  end if;

  select * into e from public.calendar_events where id = b.calendar_event_id;
  if not found then
    return;
  end if;
  select student_user_id into v_student_user from public.leads where id = b.lead_id;
  select full_name, time_zone into v_tutor_name, v_tutor_zone from public.users where id = b.mentor_id;
  v_epoch := extract(epoch from e.start_time)::bigint::text;

  -- Messages about the booking itself (only while the class is ahead).
  if e.end_time > v_now then
    if p_reason = 'booked' then
      perform public.notify_enqueue(
        'trial:' || b.id || ':registration', 'trial.notice.registration', 'whatsapp', v_now,
        p_template_key => 'trial_registration',
        p_recipient_phone => b.parent_phone, p_recipient_email => b.parent_email,
        p_recipient_name => b.parent_name, p_recipient_time_zone => b.family_time_zone,
        p_trial_booking_id => b.id, p_lead_id => b.lead_id, p_calendar_event_id => e.id,
        p_student_user_id => v_student_user, p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id);
      perform public.notify_enqueue(
        'trial:' || b.id || ':confirmation:' || v_epoch || ':' || b.mentor_id, 'trial.notice.confirmation',
        'whatsapp', v_now + interval '1 minute',
        p_template_key => 'trial_confirmation_details',
        p_recipient_phone => b.parent_phone, p_recipient_email => b.parent_email,
        p_recipient_name => b.parent_name, p_recipient_time_zone => b.family_time_zone,
        p_trial_booking_id => b.id, p_lead_id => b.lead_id, p_calendar_event_id => e.id,
        p_student_user_id => v_student_user, p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id);
      for v_staff, v_zone in
        select u.id, u.time_zone from public.users u
        where u.id in (select public.notify_staff_ids(b.marketer_id))
      loop
        perform public.notify_enqueue(
          'trial:' || b.id || ':booked:' || v_staff, 'trial.booked.staff', 'in_app', v_now,
          p_body => '🗓️ New trial booked: ' || b.student_name || ' with '
            || coalesce(public.first_name(v_tutor_name), 'a tutor') || ' on '
            || public.trial_time_text(e.start_time, v_zone) || '.',
          p_recipient_user_id => v_staff, p_trial_booking_id => b.id, p_lead_id => b.lead_id,
          p_calendar_event_id => e.id, p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id);
      end loop;
    elsif p_reason in ('rescheduled', 'tutor_changed') then
      v_key := 'trial:' || b.id || ':' || p_reason || ':' || v_epoch || ':' || b.mentor_id;
      perform public.notify_cancel(array(
        select id from public.notification_jobs
        where trial_booking_id = b.id and status = 'pending'
          and event like 'trial.notice.%' and event <> 'trial.notice.registration'
          and dedupe_key <> v_key
      ), 'Replaced by a newer update');
      perform public.notify_enqueue(
        v_key, 'trial.notice.' || p_reason, 'whatsapp', v_now,
        p_template_key => 'trial_' || p_reason,
        p_recipient_phone => b.parent_phone, p_recipient_email => b.parent_email,
        p_recipient_name => b.parent_name, p_recipient_time_zone => b.family_time_zone,
        p_trial_booking_id => b.id, p_lead_id => b.lead_id, p_calendar_event_id => e.id,
        p_student_user_id => v_student_user, p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id);
    end if;
  end if;

  -- Reminders before and at the start. Keys carry the start time (and the
  -- tutor), so a moved trial gets a fresh set and the old one is cancelled.
  v_key := 'trial:' || b.id || ':pre:wa24h:' || v_epoch;
  if e.start_time - interval '24 hours' > v_now then
    v_keys := v_keys || v_key;
    perform public.notify_enqueue(v_key, 'trial.pre.parent_24h', 'whatsapp', e.start_time - interval '24 hours',
      p_template_key => 'trial_reminder_24h',
      p_recipient_phone => b.parent_phone, p_recipient_email => b.parent_email,
      p_recipient_name => b.parent_name, p_recipient_time_zone => b.family_time_zone,
      p_trial_booking_id => b.id, p_lead_id => b.lead_id, p_calendar_event_id => e.id,
      p_student_user_id => v_student_user, p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id);
  end if;

  v_key := 'trial:' || b.id || ':pre:tutor24h:' || v_epoch || ':' || b.mentor_id;
  if e.start_time - interval '24 hours' > v_now then
    v_keys := v_keys || v_key;
    perform public.notify_enqueue(v_key, 'trial.pre.tutor_24h', 'in_app', e.start_time - interval '24 hours',
      p_body => '📅 Tomorrow: trial class with ' || b.student_name || ' at '
        || public.trial_time_text(e.start_time, v_tutor_zone) || '. Check the trial notes before class.',
      p_recipient_user_id => b.mentor_id, p_trial_booking_id => b.id, p_calendar_event_id => e.id,
      p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id);
  end if;

  v_key := 'trial:' || b.id || ':pre:wa1h:' || v_epoch;
  if e.start_time - interval '1 hour' > v_now then
    v_keys := v_keys || v_key;
    perform public.notify_enqueue(v_key, 'trial.pre.parent_1h', 'whatsapp', e.start_time - interval '1 hour',
      p_template_key => 'trial_reminder_1h',
      p_recipient_phone => b.parent_phone, p_recipient_email => b.parent_email,
      p_recipient_name => b.parent_name, p_recipient_time_zone => b.family_time_zone,
      p_trial_booking_id => b.id, p_lead_id => b.lead_id, p_calendar_event_id => e.id,
      p_student_user_id => v_student_user, p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id);
  end if;

  v_key := 'trial:' || b.id || ':pre:wa10m:' || v_epoch;
  if e.start_time - interval '10 minutes' > v_now then
    v_keys := v_keys || v_key;
    perform public.notify_enqueue(v_key, 'trial.pre.parent_10m', 'whatsapp', e.start_time - interval '10 minutes',
      p_template_key => 'trial_reminder_10m',
      p_recipient_phone => b.parent_phone, p_recipient_email => b.parent_email,
      p_recipient_name => b.parent_name, p_recipient_time_zone => b.family_time_zone,
      p_trial_booking_id => b.id, p_lead_id => b.lead_id, p_calendar_event_id => e.id,
      p_student_user_id => v_student_user, p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id);
  end if;

  v_key := 'trial:' || b.id || ':pre:tutor10m:' || v_epoch || ':' || b.mentor_id;
  if e.start_time - interval '10 minutes' > v_now then
    v_keys := v_keys || v_key;
    perform public.notify_enqueue(v_key, 'trial.pre.tutor_10m', 'in_app', e.start_time - interval '10 minutes',
      p_body => '⏰ Your trial with ' || b.student_name || ' starts in 10 minutes. Open My Classrooms to start the class.',
      p_recipient_user_id => b.mentor_id, p_trial_booking_id => b.id, p_calendar_event_id => e.id,
      p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id);
  end if;

  v_key := 'trial:' || b.id || ':pre:tutorstart:' || v_epoch || ':' || b.mentor_id;
  if e.start_time > v_now then
    v_keys := v_keys || v_key;
    perform public.notify_enqueue(v_key, 'trial.pre.tutor_start', 'in_app', e.start_time,
      p_body => '🚀 Class starting now: trial with ' || b.student_name || '.',
      p_recipient_user_id => b.mentor_id, p_trial_booking_id => b.id, p_calendar_event_id => e.id,
      p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id);
    if v_student_user is not null then
      v_key := 'trial:' || b.id || ':pre:studentstart:' || v_epoch;
      v_keys := v_keys || v_key;
      perform public.notify_enqueue(v_key, 'trial.pre.student_start', 'in_app', e.start_time,
        p_body => '🚀 Your coding class is starting now! Open My Classroom to join.',
        p_recipient_user_id => v_student_user, p_trial_booking_id => b.id, p_calendar_event_id => e.id,
        p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id);
    end if;
  end if;

  -- 10 minutes in: flag it for a look if the tutor hasn't started. This
  -- never marks anyone absent.
  if e.start_time + interval '10 minutes' > v_now then
    for v_staff, v_zone in
      select u.id, u.time_zone from public.users u
      where u.id in (select public.notify_staff_ids(b.marketer_id))
    loop
      v_key := 'trial:' || b.id || ':pre:notstarted:' || v_epoch || ':' || v_staff;
      v_keys := v_keys || v_key;
      perform public.notify_enqueue(v_key, 'trial.pre.not_started_alert', 'in_app',
        e.start_time + interval '10 minutes',
        p_body => '⚠️ Please check: the trial with ' || b.student_name || ' ('
          || coalesce(v_tutor_name, 'tutor') || ', ' || public.trial_time_text(e.start_time, v_zone)
          || ') hasn''t started 10 minutes after its start time.',
        p_recipient_user_id => v_staff, p_trial_booking_id => b.id, p_calendar_event_id => e.id,
        p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id, p_condition => 'class_not_started');
    end loop;
  end if;

  perform public.notify_cancel(array(
    select id from public.notification_jobs
    where trial_booking_id = b.id and status = 'pending' and event like 'trial.pre.%'
      and not (dedupe_key = any(v_keys))
  ), 'Class moved or tutor changed');
end;
$$;
revoke all on function public.trial_notifications_sync(uuid, text) from public, anon, authenticated;

-- What happens after a trial's outcome is recorded (by the sales team, or by
-- the tutor's End class report).
create or replace function public.trial_notify_outcome(p_booking_id uuid, p_old text, p_new text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  b public.trial_bookings;
  e public.calendar_events;
  v_staff uuid;
  v_zone text;
  v_tutor_name text;
  v_student_user uuid;
  v_told boolean;
begin
  select * into b from public.trial_bookings where id = p_booking_id;
  if not found then
    return;
  end if;
  select * into e from public.calendar_events where id = b.calendar_event_id;
  select full_name into v_tutor_name from public.users where id = b.mentor_id;
  select student_user_id into v_student_user from public.leads where id = b.lead_id;

  if p_new = 'attended' and p_old = 'scheduled' then
    for v_staff in select public.notify_staff_ids(b.marketer_id) loop
      perform public.notify_enqueue(
        'trial:' || b.id || ':attended:staff:' || v_staff, 'trial.post.attended_staff', 'in_app', now(),
        p_body => '✅ ' || b.student_name || ' attended their trial with '
          || coalesce(public.first_name(v_tutor_name), 'their tutor')
          || '. Follow up with ' || coalesce(public.first_name(b.parent_name), 'the parent') || ' about enrolling.',
        p_recipient_user_id => v_staff, p_trial_booking_id => b.id, p_lead_id => b.lead_id,
        p_calendar_event_id => b.calendar_event_id, p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id);
    end loop;
    perform public.notify_enqueue(
      'trial:' || b.id || ':post:enroll', 'trial.post.enrollment', 'whatsapp',
      greatest(now(), coalesce(e.end_time, now()) + interval '30 minutes'),
      p_template_key => 'trial_enrollment_follow_up',
      p_recipient_phone => b.parent_phone, p_recipient_email => b.parent_email,
      p_recipient_name => b.parent_name, p_recipient_time_zone => b.family_time_zone,
      p_trial_booking_id => b.id, p_lead_id => b.lead_id, p_calendar_event_id => b.calendar_event_id,
      p_student_user_id => v_student_user, p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id,
      p_quiet_hours => true);
    perform public.follow_up_auto(
      'trial:' || b.id || ':fu:enrollment', b.id, 'enrollment',
      'Enrollment follow-up: ' || b.student_name, public.next_day_morning(now()), true,
      'Trial attended. Share the programmes and enrollment options.');

  elsif p_new = 'no_show' and p_old = 'scheduled' then
    perform public.notify_enqueue(
      'trial:' || b.id || ':post:missed30', 'trial.post.missed_30m', 'whatsapp',
      greatest(now(), coalesce(e.start_time, now()) + interval '30 minutes'),
      p_template_key => 'trial_missed_30m',
      p_recipient_phone => b.parent_phone, p_recipient_email => b.parent_email,
      p_recipient_name => b.parent_name, p_recipient_time_zone => b.family_time_zone,
      p_trial_booking_id => b.id, p_lead_id => b.lead_id, p_calendar_event_id => b.calendar_event_id,
      p_student_user_id => v_student_user, p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id,
      p_quiet_hours => true);
    perform public.follow_up_auto(
      'trial:' || b.id || ':fu:reschedule', b.id, 'reschedule',
      'Reschedule missed trial: ' || b.student_name, now(), true,
      'The trial was missed. Call or message the parent to find a new time.');
    perform public.notify_enqueue(
      'trial:' || b.id || ':post:missed1d', 'trial.post.missed_next_day', 'whatsapp',
      greatest(now() + interval '12 hours', coalesce(e.start_time, now()) + interval '1 day'),
      p_template_key => 'trial_missed_next_day',
      p_recipient_phone => b.parent_phone, p_recipient_email => b.parent_email,
      p_recipient_name => b.parent_name, p_recipient_time_zone => b.family_time_zone,
      p_trial_booking_id => b.id, p_lead_id => b.lead_id, p_calendar_event_id => b.calendar_event_id,
      p_student_user_id => v_student_user, p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id,
      p_quiet_hours => true);
    for v_staff in select public.notify_staff_ids(b.marketer_id, true) loop
      perform public.notify_enqueue(
        'trial:' || b.id || ':post:missed1d:staff:' || v_staff, 'trial.post.missed_next_day_staff', 'in_app',
        greatest(now() + interval '12 hours', coalesce(e.start_time, now()) + interval '1 day'),
        p_body => '📞 ' || coalesce(b.parent_name, 'A parent') || ' was offered a new trial time for '
          || b.student_name || ' today. Follow up to rebook.',
        p_recipient_user_id => v_staff, p_trial_booking_id => b.id, p_lead_id => b.lead_id,
        p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id);
    end loop;
    perform public.notify_enqueue(
      'trial:' || b.id || ':post:missed3d', 'trial.post.missed_final', 'whatsapp',
      greatest(now() + interval '2 days', coalesce(e.start_time, now()) + interval '3 days'),
      p_template_key => 'trial_missed_final',
      p_recipient_phone => b.parent_phone, p_recipient_email => b.parent_email,
      p_recipient_name => b.parent_name, p_recipient_time_zone => b.family_time_zone,
      p_trial_booking_id => b.id, p_lead_id => b.lead_id, p_calendar_event_id => b.calendar_event_id,
      p_student_user_id => v_student_user, p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id,
      p_quiet_hours => true);
    perform public.follow_up_auto(
      'trial:' || b.id || ':fu:final', b.id, 'final_follow_up',
      'Final follow-up: ' || b.student_name,
      public.next_day_morning(greatest(now() + interval '2 days', coalesce(e.start_time, now()) + interval '2 days')),
      false, 'Last check-in after a missed trial.');

  elsif p_new = 'cancelled' and p_old = 'scheduled' then
    -- The family only hears about it if they were told about the trial.
    select exists (
      select 1 from public.notification_jobs j
      where j.trial_booking_id = b.id and j.event like 'trial.notice.%'
        and j.status in ('sent', 'delivered', 'read')
    ) or exists (
      select 1 from public.whatsapp_messages w
      where w.trial_booking_id = b.id and w.status in ('sent', 'delivered', 'read')
    ) or b.invite_email_status = 'sent'
    into v_told;
    if v_told and e.start_time > now() then
      perform public.notify_enqueue(
        'trial:' || b.id || ':cancelled:' || extract(epoch from e.start_time)::bigint, 'trial.cancelled.parent',
        'whatsapp', now(),
        p_template_key => 'trial_cancelled',
        p_recipient_phone => b.parent_phone, p_recipient_email => b.parent_email,
        p_recipient_name => b.parent_name, p_recipient_time_zone => b.family_time_zone,
        p_trial_booking_id => b.id, p_lead_id => b.lead_id, p_calendar_event_id => b.calendar_event_id,
        p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id,
        p_payload => jsonb_build_object('start', e.start_time));
    end if;
    perform public.trial_notify_staff_change(b.id, 'cancelled');
  end if;
end;
$$;
revoke all on function public.trial_notify_outcome(uuid, text, text) from public, anon, authenticated;

-- Tutor and admins hear that a trial was cancelled or removed.
create or replace function public.trial_notify_staff_change(p_booking_id uuid, p_what text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  b public.trial_bookings;
  v_start timestamptz;
  v_staff uuid;
  v_zone text;
begin
  select * into b from public.trial_bookings where id = p_booking_id;
  if not found then
    return;
  end if;
  select start_time into v_start from public.calendar_events where id = b.calendar_event_id;
  if v_start is null or v_start < now() - interval '1 day' then
    return;
  end if;
  for v_staff, v_zone in
    select u.id, u.time_zone from public.users u
    where u.id = b.mentor_id
       or u.id in (select public.notify_staff_ids(b.marketer_id, false))
  loop
    perform public.notify_enqueue(
      'trial:' || b.id || ':' || p_what || ':staff:' || v_staff || ':' || extract(epoch from v_start)::bigint,
      'trial.' || p_what || '.staff', 'in_app', now(),
      p_body => '❌ Trial ' || p_what || ': ' || b.student_name || ' on '
        || public.trial_time_text(v_start, v_zone) || '.',
      p_recipient_user_id => v_staff, p_trial_booking_id => b.id, p_lead_id => b.lead_id,
      p_tutor_id => b.mentor_id, p_marketer_id => b.marketer_id);
  end loop;
end;
$$;
revoke all on function public.trial_notify_staff_change(uuid, text) from public, anon, authenticated;

create or replace function public.trial_bookings_notify()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text := 'refresh';
begin
  if tg_op = 'INSERT' then
    if new.status = 'scheduled' and new.removed_at is null then
      perform public.trial_notifications_sync(new.id, 'booked');
    end if;
    return null;
  end if;

  if new.removed_at is not null and old.removed_at is null then
    perform public.trial_notify_staff_change(new.id, 'removed');
  elsif new.removed_at is null and old.removed_at is not null then
    v_reason := 'booked';
  end if;
  if new.status is distinct from old.status then
    perform public.trial_notify_outcome(new.id, old.status, new.status);
  end if;
  if new.mentor_id is distinct from old.mentor_id then
    v_reason := 'tutor_changed';
  end if;
  if new.calendar_event_id is distinct from old.calendar_event_id then
    v_reason := 'rescheduled';
  end if;
  perform public.trial_notifications_sync(new.id, v_reason);
  return null;
end;
$$;

drop trigger if exists trial_bookings_notify on public.trial_bookings;
create trigger trial_bookings_notify
  after insert or update of status, removed_at, mentor_id, calendar_event_id on public.trial_bookings
  for each row
  execute function public.trial_bookings_notify();

-- The tutor's End class report decides a trial's outcome: a completed class
-- means attended, a "no-show" or "informed absence" report means missed.
-- Classes closed automatically (the tutor never pressed End class) decide
-- nothing.
create or replace function public.classroom_sessions_trial_outcome()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
  v_lead uuid;
begin
  if new.trial_booking_id is null or new.status is not distinct from old.status
     or coalesce(new.end_reason, '') = 'auto-closed' then
    return null;
  end if;
  if new.status = 'completed' then
    v_status := 'attended';
  elsif new.status = 'not_completed' and new.end_reason in ('no-show', 'informed-absence') then
    v_status := 'no_show';
  else
    return null;
  end if;
  update public.trial_bookings
  set status = v_status, updated_at = now()
  where id = new.trial_booking_id and status = 'scheduled' and removed_at is null
  returning lead_id into v_lead;
  if found and v_lead is not null then
    update public.leads
    set status = case v_status when 'attended' then 'Trial Completed' else 'Contacted' end
    where id = v_lead;
  end if;
  return null;
end;
$$;

drop trigger if exists classroom_sessions_trial_outcome on public.classroom_sessions;
create trigger classroom_sessions_trial_outcome
  after update of status on public.classroom_sessions
  for each row
  execute function public.classroom_sessions_trial_outcome();


-- PART 6 ── regular and make-up classes ------------------------------------------

create or replace function public.class_notifications_sync(p_event_id uuid, p_assigned boolean default false)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  e public.calendar_events;
  v_epoch text;
  v_keys text[] := '{}';
  v_key text;
  v_tutor_name text;
  v_tutor_zone text;
  v_label text;
  v_staff uuid;
  v_zone text;
  v_student uuid;
  v_student_name text;
  v_lead public.leads;
begin
  select * into e from public.calendar_events where id = p_event_id;
  if not found then
    return;
  end if;
  if e.title = 'Free Slot' or e.booking_status = 'cancelled' or e.tutor_id is null
     or e.class_type = 'trial'
     or exists (
       select 1 from public.trial_bookings b
       where b.calendar_event_id = e.id and b.removed_at is null and b.status <> 'cancelled'
     ) then
    perform public.notify_cancel(array(
      select id from public.notification_jobs
      where calendar_event_id = e.id and status = 'pending' and event like 'class.%'
    ), 'Class cancelled or changed');
    return;
  end if;
  if e.end_time <= now() then
    return;
  end if;

  select full_name, time_zone into v_tutor_name, v_tutor_zone from public.users where id = e.tutor_id;
  v_epoch := extract(epoch from e.start_time)::bigint::text;
  v_label := coalesce(nullif(btrim(e.title), ''), 'Class');

  if p_assigned and auth.uid() is distinct from e.tutor_id then
    perform public.notify_enqueue(
      'class:' || e.id || ':assigned:' || e.tutor_id || ':' || v_epoch, 'class.assigned', 'in_app', now(),
      p_body => '🗓️ New class on your calendar: ' || v_label || ' on '
        || public.trial_time_text(e.start_time, v_tutor_zone) || '.',
      p_recipient_user_id => e.tutor_id, p_calendar_event_id => e.id, p_tutor_id => e.tutor_id);
  end if;

  v_key := 'class:' || e.id || ':tutor24h:' || v_epoch || ':' || e.tutor_id;
  if e.start_time - interval '24 hours' > now() then
    v_keys := v_keys || v_key;
    perform public.notify_enqueue(v_key, 'class.tutor_24h', 'in_app', e.start_time - interval '24 hours',
      p_body => '📅 Tomorrow: ' || v_label || ' at ' || public.trial_time_text(e.start_time, v_tutor_zone) || '.',
      p_recipient_user_id => e.tutor_id, p_calendar_event_id => e.id, p_tutor_id => e.tutor_id);
  end if;

  v_key := 'class:' || e.id || ':tutor10m:' || v_epoch || ':' || e.tutor_id;
  if e.start_time - interval '10 minutes' > now() then
    v_keys := v_keys || v_key;
    perform public.notify_enqueue(v_key, 'class.tutor_10m', 'in_app', e.start_time - interval '10 minutes',
      p_body => '⏰ ' || v_label || ' starts in 10 minutes. Open My Classrooms to start the class.',
      p_recipient_user_id => e.tutor_id, p_calendar_event_id => e.id, p_tutor_id => e.tutor_id);
  end if;

  v_key := 'class:' || e.id || ':tutorstart:' || v_epoch || ':' || e.tutor_id;
  if e.start_time > now() then
    v_keys := v_keys || v_key;
    perform public.notify_enqueue(v_key, 'class.tutor_start', 'in_app', e.start_time,
      p_body => '🚀 Class starting now: ' || v_label || '.',
      p_recipient_user_id => e.tutor_id, p_calendar_event_id => e.id, p_tutor_id => e.tutor_id);
  end if;

  for v_student, v_student_name in
    select u.id, u.full_name from public.event_attendance a
    join public.users u on u.id = a.student_id
    where a.event_id = e.id
  loop
    v_key := 'class:' || e.id || ':student10m:' || v_epoch || ':' || v_student;
    if e.start_time - interval '10 minutes' > now() then
      v_keys := v_keys || v_key;
      perform public.notify_enqueue(v_key, 'class.student_10m', 'in_app', e.start_time - interval '10 minutes',
        p_body => '⏰ Your class with ' || coalesce(public.first_name(v_tutor_name), 'your tutor')
          || ' starts in 10 minutes. Open My Classroom to join.',
        p_recipient_user_id => v_student, p_calendar_event_id => e.id, p_student_user_id => v_student,
        p_tutor_id => e.tutor_id);
    end if;
    -- The parent's WhatsApp, when the family came in through a lead.
    select * into v_lead from public.leads l
    where l.student_user_id = v_student and nullif(btrim(coalesce(l.phone, '')), '') is not null
    order by l.created_at desc nulls last
    limit 1;
    if found then
      v_key := 'class:' || e.id || ':parent1h:' || v_epoch || ':' || v_student;
      if e.start_time - interval '1 hour' > now() then
        v_keys := v_keys || v_key;
        perform public.notify_enqueue(v_key, 'class.parent_1h', 'whatsapp', e.start_time - interval '1 hour',
          p_template_key => 'class_reminder_parent',
          p_recipient_phone => v_lead.phone, p_recipient_email => v_lead.email,
          p_recipient_name => v_lead.parent_name, p_recipient_time_zone => v_lead.time_zone,
          p_lead_id => v_lead.id, p_calendar_event_id => e.id, p_student_user_id => v_student,
          p_tutor_id => e.tutor_id, p_marketer_id => v_lead.marketer_id,
          p_payload => jsonb_build_object('child_name', v_student_name));
      end if;
    end if;
  end loop;

  if e.start_time + interval '10 minutes' > now() then
    for v_staff, v_zone in
      select u.id, u.time_zone from public.users u
      where u.id in (select public.notify_staff_ids(null, false))
    loop
      v_key := 'class:' || e.id || ':notstarted:' || v_epoch || ':' || v_staff;
      v_keys := v_keys || v_key;
      perform public.notify_enqueue(v_key, 'class.not_started_alert', 'in_app', e.start_time + interval '10 minutes',
        p_body => '⚠️ Please check: ' || v_label || ' (' || coalesce(v_tutor_name, 'tutor') || ', '
          || public.trial_time_text(e.start_time, v_zone) || ') hasn''t started 10 minutes after its start time.',
        p_recipient_user_id => v_staff, p_calendar_event_id => e.id, p_tutor_id => e.tutor_id,
        p_condition => 'class_not_started');
    end loop;
  end if;

  perform public.notify_cancel(array(
    select id from public.notification_jobs
    where calendar_event_id = e.id and status = 'pending' and event like 'class.%'
      and event <> 'class.assigned'
      and not (dedupe_key = any(v_keys))
  ), 'Class moved or tutor changed');
end;
$$;
revoke all on function public.class_notifications_sync(uuid, boolean) from public, anon, authenticated;

create or replace function public.calendar_events_notify()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking uuid;
  v_reason text;
  v_assigned boolean := false;
begin
  if tg_op = 'UPDATE' and new.title <> 'Free Slot' then
    v_reason := case
      when new.start_time is distinct from old.start_time then 'rescheduled'
      when new.tutor_id is distinct from old.tutor_id then 'tutor_changed'
      else 'refresh'
    end;
    for v_booking in
      select id from public.trial_bookings
      where calendar_event_id = new.id and removed_at is null and status <> 'cancelled'
    loop
      perform public.trial_notifications_sync(v_booking, v_reason);
    end loop;
  end if;

  if new.title = 'Free Slot' and (tg_op = 'INSERT' or old.title = 'Free Slot') then
    return null;  -- open slots: nothing to remind anyone about
  end if;
  v_assigned := new.title <> 'Free Slot'
    and (tg_op = 'INSERT' or old.title = 'Free Slot');
  perform public.class_notifications_sync(new.id, v_assigned);
  return null;
end;
$$;

drop trigger if exists calendar_events_notify on public.calendar_events;
create trigger calendar_events_notify
  after insert or update of start_time, end_time, tutor_id, booking_status, title, class_type
  on public.calendar_events
  for each row
  execute function public.calendar_events_notify();

create or replace function public.event_attendance_notify()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.class_notifications_sync(coalesce(new.event_id, old.event_id), false);
  if tg_op = 'DELETE' then
    perform public.notify_cancel(array(
      select id from public.notification_jobs
      where calendar_event_id = old.event_id and student_user_id = old.student_id
        and status = 'pending' and event like 'class.%'
    ), 'Student removed from the class');
  end if;
  return null;
end;
$$;

drop trigger if exists event_attendance_notify on public.event_attendance;
create trigger event_attendance_notify
  after insert or delete on public.event_attendance
  for each row
  execute function public.event_attendance_notify();


-- PART 7 ── WhatsApp queue and job status in step -----------------------------------

-- book_trial() still queues its own confirmation and 2-hour reminder; the
-- engine's sequence replaces them. Messages the engine handed to the queue
-- also stay cancelled when a booking is restored (the engine queues fresh ones).
create or replace function public.whatsapp_messages_engine_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.job_id is null and new.direction = 'outbound'
       and new.template in ('trial_confirmation', 'trial_reminder') then
      return null;
    end if;
    return new;
  end if;
  if old.job_id is not null and old.status = 'cancelled' and new.status = 'queued' then
    new.status := old.status;
  end if;
  return new;
end;
$$;

drop trigger if exists whatsapp_messages_engine_guard on public.whatsapp_messages;
create trigger whatsapp_messages_engine_guard
  before insert or update of status on public.whatsapp_messages
  for each row
  execute function public.whatsapp_messages_engine_guard();

-- A rep's "Sent", or the API's delivery report, updates the job.
create or replace function public.whatsapp_messages_sync_job()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.job_id is null or new.status is not distinct from old.status then
    return null;
  end if;
  if new.status in ('sent', 'delivered', 'read') then
    update public.notification_jobs
    set status = new.status,
        needs_manual = false,
        sent_at = coalesce(sent_at, new.sent_at, now()),
        delivered_at = case when new.status in ('delivered', 'read') then coalesce(delivered_at, now()) else delivered_at end,
        sent_via = coalesce(sent_via, 'manual_whatsapp'),
        updated_at = now()
    where id = new.job_id and status in ('pending', 'sending', 'sent', 'delivered')
      and status is distinct from new.status;
  elsif new.status = 'failed' then
    update public.notification_jobs
    set status = 'failed', failed_at = now(), last_error = coalesce(new.error, last_error), updated_at = now()
    where id = new.job_id and status in ('pending', 'sending', 'sent');
  elsif new.status = 'cancelled' then
    update public.notification_jobs
    set status = 'cancelled', cancelled_at = now(), cancel_reason = coalesce(cancel_reason, 'Cancelled in the WhatsApp queue'),
        updated_at = now()
    where id = new.job_id and status = 'pending';
  end if;
  return null;
end;
$$;

drop trigger if exists whatsapp_messages_sync_job on public.whatsapp_messages;
create trigger whatsapp_messages_sync_job
  after update of status on public.whatsapp_messages
  for each row
  execute function public.whatsapp_messages_sync_job();

-- A cancelled job takes its queued WhatsApp message with it.
create or replace function public.notification_jobs_sync_whatsapp()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled'
     and new.whatsapp_message_id is not null then
    update public.whatsapp_messages
    set status = 'cancelled'
    where id = new.whatsapp_message_id and status = 'queued';
  end if;
  return null;
end;
$$;

drop trigger if exists notification_jobs_sync_whatsapp on public.notification_jobs;
create trigger notification_jobs_sync_whatsapp
  after update of status on public.notification_jobs
  for each row
  execute function public.notification_jobs_sync_whatsapp();


-- PART 8 ── what the dashboards call -------------------------------------------------

create or replace function public.follow_up_save(p_id uuid, p_fields jsonb)
returns public.follow_ups
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.follow_ups;
  v_lead public.leads;
  v_booking public.trial_bookings;
  v_marketer uuid;
  v_due timestamptz;
  v_type text := nullif(btrim(coalesce(p_fields->>'type', '')), '');
  v_title text := nullif(btrim(coalesce(p_fields->>'title', '')), '');
  v_note text := nullif(btrim(coalesce(p_fields->>'note', '')), '');
begin
  if not (public.classroom_is_admin() or public.is_marketer()) then
    raise exception 'Only admins and the sales team can manage follow-ups.' using errcode = '42501';
  end if;
  v_due := nullif(p_fields->>'due_at', '')::timestamptz;

  if p_id is null then
    if v_due is null then
      raise exception 'Pick when to follow up.';
    end if;
    if v_due > now() + interval '3 years' then
      raise exception 'Pick a date within the next three years.';
    end if;
    if v_title is null then
      raise exception 'Add a short title, e.g. "Call about enrolling".';
    end if;
    if nullif(p_fields->>'trial_booking_id', '') is not null then
      select * into v_booking from public.trial_bookings where id = (p_fields->>'trial_booking_id')::uuid;
    end if;
    if nullif(p_fields->>'lead_id', '') is not null then
      select * into v_lead from public.leads where id = (p_fields->>'lead_id')::uuid;
    elsif v_booking.lead_id is not null then
      select * into v_lead from public.leads where id = v_booking.lead_id;
    end if;
    if public.classroom_is_admin() then
      v_marketer := coalesce(nullif(p_fields->>'marketer_id', '')::uuid, v_booking.marketer_id, v_lead.marketer_id);
    else
      v_marketer := auth.uid();
      if coalesce(v_booking.marketer_id, v_lead.marketer_id, auth.uid()) <> auth.uid() then
        raise exception 'Another sales rep is working with this parent.' using errcode = '42501';
      end if;
    end if;
    if v_marketer is not null and not exists (
      select 1 from public.users where id = v_marketer and role = 'marketer'
    ) then
      raise exception 'Assign the follow-up to someone on the sales team.';
    end if;

    insert into public.follow_ups (
      lead_id, trial_booking_id, student_user_id, parent_name, parent_phone, parent_email, student_name,
      tutor_id, marketer_id, type, title, due_at, important, source, created_by
    ) values (
      v_lead.id, v_booking.id,
      coalesce(nullif(p_fields->>'student_user_id', '')::uuid, v_lead.student_user_id),
      coalesce(nullif(btrim(p_fields->>'parent_name'), ''), v_booking.parent_name, v_lead.parent_name),
      coalesce(nullif(btrim(p_fields->>'parent_phone'), ''), v_booking.parent_phone, v_lead.phone),
      coalesce(nullif(btrim(p_fields->>'parent_email'), ''), v_booking.parent_email, v_lead.email),
      coalesce(nullif(btrim(p_fields->>'student_name'), ''), v_booking.student_name, v_lead.student_name),
      coalesce(nullif(p_fields->>'tutor_id', '')::uuid, v_booking.mentor_id, v_lead.assigned_tutor_id),
      v_marketer, coalesce(v_type, 'general'), v_title, v_due,
      coalesce((p_fields->>'important')::boolean, false), 'manual', auth.uid()
    )
    returning * into v_row;
    insert into public.follow_up_events (follow_up_id, kind, note, to_due)
    values (v_row.id, 'created', v_note, v_due);
    return v_row;
  end if;

  select * into v_row from public.follow_ups where id = p_id for update;
  if not found or not public.follow_up_visible(v_row.marketer_id) then
    raise exception 'That follow-up was not found.';
  end if;
  update public.follow_ups set
    title = coalesce(v_title, title),
    type = coalesce(v_type, type),
    parent_name = coalesce(nullif(btrim(p_fields->>'parent_name'), ''), parent_name),
    parent_phone = coalesce(nullif(btrim(p_fields->>'parent_phone'), ''), parent_phone),
    parent_email = coalesce(nullif(btrim(p_fields->>'parent_email'), ''), parent_email),
    student_name = coalesce(nullif(btrim(p_fields->>'student_name'), ''), student_name),
    tutor_id = case when p_fields ? 'tutor_id' then nullif(p_fields->>'tutor_id', '')::uuid else tutor_id end,
    marketer_id = case
      when public.classroom_is_admin() and p_fields ? 'marketer_id' then nullif(p_fields->>'marketer_id', '')::uuid
      else marketer_id end,
    important = coalesce((p_fields->>'important')::boolean, important),
    due_at = coalesce(v_due, due_at),
    due_notified_at = case when v_due is not null and v_due <> due_at then null else due_notified_at end,
    escalated_at = case when v_due is not null and v_due <> due_at then null else escalated_at end,
    updated_at = now()
  where id = p_id
  returning * into v_row;
  insert into public.follow_up_events (follow_up_id, kind, note)
  values (v_row.id, 'edited', v_note);
  return v_row;
end;
$$;

create or replace function public.follow_up_reschedule(p_id uuid, p_due_at timestamptz, p_note text default null)
returns public.follow_ups
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.follow_ups;
  v_old timestamptz;
begin
  select * into v_row from public.follow_ups where id = p_id for update;
  if not found or not public.follow_up_visible(v_row.marketer_id) then
    raise exception 'That follow-up was not found.';
  end if;
  if p_due_at is null then
    raise exception 'Pick the new date and time.';
  end if;
  v_old := v_row.due_at;
  update public.follow_ups
  set due_at = p_due_at, status = 'rescheduled', reschedule_count = reschedule_count + 1,
      due_notified_at = null, escalated_at = null, completed_at = null, cancelled_at = null,
      updated_at = now()
  where id = p_id
  returning * into v_row;
  insert into public.follow_up_events (follow_up_id, kind, note, from_due, to_due)
  values (p_id, 'rescheduled', nullif(btrim(coalesce(p_note, '')), ''), v_old, p_due_at);
  return v_row;
end;
$$;

create or replace function public.follow_up_set_status(p_id uuid, p_status text, p_note text default null, p_outcome text default null)
returns public.follow_ups
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.follow_ups;
begin
  select * into v_row from public.follow_ups where id = p_id for update;
  if not found or not public.follow_up_visible(v_row.marketer_id) then
    raise exception 'That follow-up was not found.';
  end if;
  if p_status not in ('completed', 'cancelled', 'upcoming') then
    raise exception 'Unknown follow-up status: %', p_status;
  end if;
  update public.follow_ups set
    status = p_status,
    outcome = case when p_status = 'completed' then nullif(btrim(coalesce(p_outcome, p_note, '')), '') else outcome end,
    cancel_reason = case when p_status = 'cancelled' then nullif(btrim(coalesce(p_note, '')), '') else null end,
    completed_at = case when p_status = 'completed' then now() else null end,
    completed_by = case when p_status = 'completed' then auth.uid() else null end,
    cancelled_at = case when p_status = 'cancelled' then now() else null end,
    cancelled_by = case when p_status = 'cancelled' then auth.uid() else null end,
    due_notified_at = case when p_status = 'upcoming' then null else due_notified_at end,
    escalated_at = case when p_status = 'upcoming' then null else escalated_at end,
    updated_at = now()
  where id = p_id
  returning * into v_row;
  insert into public.follow_up_events (follow_up_id, kind, note)
  values (p_id, case p_status when 'upcoming' then 'reopened' else p_status end,
          nullif(btrim(coalesce(p_note, '')), ''));
  return v_row;
end;
$$;

create or replace function public.follow_up_add_note(p_id uuid, p_note text, p_kind text default 'note')
returns public.follow_up_events
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.follow_ups;
  v_event public.follow_up_events;
begin
  select * into v_row from public.follow_ups where id = p_id;
  if not found or not public.follow_up_visible(v_row.marketer_id) then
    raise exception 'That follow-up was not found.';
  end if;
  if nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception 'Write a note first.';
  end if;
  if p_kind not in ('note', 'message', 'call') then
    raise exception 'Unknown note type.';
  end if;
  insert into public.follow_up_events (follow_up_id, kind, note)
  values (p_id, p_kind, btrim(p_note))
  returning * into v_event;
  update public.follow_ups set updated_at = now() where id = p_id;
  return v_event;
end;
$$;

create or replace function public.set_contact_opt_out(p_phone text, p_opt_out boolean, p_note text default null)
returns public.contact_preferences
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_row public.contact_preferences;
begin
  if not (public.classroom_is_admin() or public.is_marketer()) then
    raise exception 'Only admins and the sales team can change this.' using errcode = '42501';
  end if;
  if v_phone !~ '^[0-9]{6,16}$' then
    raise exception 'Enter the phone number with its country code.';
  end if;
  insert into public.contact_preferences (phone, marketing_opt_out, opted_out_at, source, note, updated_by, updated_at)
  values (v_phone, p_opt_out, case when p_opt_out then now() end, 'staff', p_note, auth.uid(), now())
  on conflict (phone) do update set
    marketing_opt_out = excluded.marketing_opt_out,
    opted_out_at = case when excluded.marketing_opt_out then coalesce(contact_preferences.opted_out_at, now()) end,
    source = 'staff', note = coalesce(excluded.note, contact_preferences.note),
    updated_by = auth.uid(), updated_at = now()
  returning * into v_row;
  if p_opt_out then
    perform public.notify_cancel(array(
      select id from public.notification_jobs
      where status = 'pending' and category = 'marketing'
        and regexp_replace(coalesce(recipient_phone, ''), '\D', '', 'g') = v_phone
    ), 'Parent opted out of follow-ups');
  end if;
  return v_row;
end;
$$;

create or replace function public.log_call(
  p_to_phone text,
  p_outcome text default null,
  p_notes text default null,
  p_follow_up_id uuid default null,
  p_lead_id uuid default null,
  p_duration_seconds integer default null
)
returns public.call_logs
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.call_logs;
  v_follow public.follow_ups;
begin
  if not (public.classroom_is_admin() or public.is_marketer()) then
    raise exception 'Only admins and the sales team can log calls.' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_to_phone, '')), '') is null then
    raise exception 'Which number did you call?';
  end if;
  if p_follow_up_id is not null then
    select * into v_follow from public.follow_ups where id = p_follow_up_id;
    if not found or not public.follow_up_visible(v_follow.marketer_id) then
      raise exception 'That follow-up was not found.';
    end if;
  end if;
  insert into public.call_logs (follow_up_id, lead_id, trial_booking_id, to_phone, method, status, outcome, notes, duration_seconds)
  values (p_follow_up_id, coalesce(p_lead_id, v_follow.lead_id), v_follow.trial_booking_id, btrim(p_to_phone),
          'phone', 'logged', p_outcome, nullif(btrim(coalesce(p_notes, '')), ''), p_duration_seconds)
  returning * into v_row;
  if p_follow_up_id is not null then
    insert into public.follow_up_events (follow_up_id, kind, note)
    values (p_follow_up_id, 'call',
      'Call to ' || btrim(p_to_phone) || coalesce(' · ' || replace(p_outcome, '_', ' '), '')
        || coalesce(': ' || nullif(btrim(coalesce(p_notes, '')), ''), ''));
  end if;
  if coalesce(p_lead_id, v_follow.lead_id) is not null then
    update public.leads set last_contacted_at = now() where id = coalesce(p_lead_id, v_follow.lead_id);
  end if;
  return v_row;
end;
$$;

create or replace function public.set_my_phone(p_phone text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_phone, '')), '') is not null
     and regexp_replace(p_phone, '\D', '', 'g') !~ '^[0-9]{6,16}$' then
    raise exception 'Enter your phone number with its country code, e.g. +254712345678.';
  end if;
  update public.users set phone = nullif(btrim(coalesce(p_phone, '')), '') where id = auth.uid();
end;
$$;

create or replace function public.message_template_save(
  p_key text,
  p_body text,
  p_subject text default null,
  p_enabled boolean default true,
  p_wa_template_name text default null,
  p_wa_params text[] default null
)
returns public.message_templates
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.message_templates;
begin
  if not public.classroom_is_admin() then
    raise exception 'Only admins can edit message templates.' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_body, '')), '') is null then
    raise exception 'The message can''t be empty.';
  end if;
  update public.message_templates set
    body = btrim(p_body),
    subject = nullif(btrim(coalesce(p_subject, '')), ''),
    enabled = coalesce(p_enabled, enabled),
    wa_template_name = nullif(btrim(coalesce(p_wa_template_name, '')), ''),
    wa_params = coalesce(p_wa_params, wa_params),
    updated_by = auth.uid(),
    updated_at = now()
  where key = p_key
  returning * into v_row;
  if not found then
    raise exception 'That template was not found.';
  end if;
  if not v_row.enabled then
    perform public.notify_cancel(array(
      select id from public.notification_jobs where template_key = p_key and status = 'pending'
    ), 'Message switched off');
  end if;
  return v_row;
end;
$$;

-- Admins (or the rep, for their families) stop a pending message, or send a
-- failed one again.
create or replace function public.notification_job_action(p_id uuid, p_action text)
returns public.notification_jobs
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_job public.notification_jobs;
begin
  select * into v_job from public.notification_jobs where id = p_id for update;
  if not found or not (
    public.classroom_is_admin()
    or (public.is_marketer() and v_job.channel <> 'in_app'
        and (v_job.marketer_id is null or v_job.marketer_id = auth.uid()))
  ) then
    raise exception 'That message was not found.';
  end if;
  if p_action = 'cancel' then
    if v_job.status <> 'pending' then
      raise exception 'Only a message that hasn''t gone out can be stopped.';
    end if;
    update public.notification_jobs
    set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Stopped by staff', updated_at = now()
    where id = p_id returning * into v_job;
  elsif p_action = 'retry' then
    if v_job.status not in ('failed', 'cancelled') then
      raise exception 'Only a failed or stopped message can be sent again.';
    end if;
    update public.notification_jobs
    set status = 'pending', scheduled_for = now(), next_attempt_at = null, locked_at = null,
        max_attempts = attempts + 3, last_error = null, cancel_reason = null, cancelled_at = null,
        failed_at = null, needs_manual = false, updated_at = now()
    where id = p_id returning * into v_job;
  elsif p_action = 'send_now' then
    if v_job.status <> 'pending' then
      raise exception 'This message has already been handled.';
    end if;
    update public.notification_jobs
    set scheduled_for = now(), respect_quiet_hours = false, next_attempt_at = null, updated_at = now()
    where id = p_id returning * into v_job;
  else
    raise exception 'Unknown action: %', p_action;
  end if;
  return v_job;
end;
$$;

revoke all on function public.follow_up_save(uuid, jsonb) from public, anon;
revoke all on function public.follow_up_reschedule(uuid, timestamptz, text) from public, anon;
revoke all on function public.follow_up_set_status(uuid, text, text, text) from public, anon;
revoke all on function public.follow_up_add_note(uuid, text, text) from public, anon;
revoke all on function public.set_contact_opt_out(text, boolean, text) from public, anon;
revoke all on function public.log_call(text, text, text, uuid, uuid, integer) from public, anon;
revoke all on function public.set_my_phone(text) from public, anon;
revoke all on function public.message_template_save(text, text, text, boolean, text, text[]) from public, anon;
revoke all on function public.notification_job_action(uuid, text) from public, anon;
grant execute on function public.follow_up_save(uuid, jsonb) to authenticated;
grant execute on function public.follow_up_reschedule(uuid, timestamptz, text) to authenticated;
grant execute on function public.follow_up_set_status(uuid, text, text, text) to authenticated;
grant execute on function public.follow_up_add_note(uuid, text, text) to authenticated;
grant execute on function public.set_contact_opt_out(text, boolean, text) to authenticated;
grant execute on function public.log_call(text, text, text, uuid, uuid, integer) to authenticated;
grant execute on function public.set_my_phone(text) to authenticated;
grant execute on function public.message_template_save(text, text, text, boolean, text, text[]) to authenticated;
grant execute on function public.notification_job_action(uuid, text) to authenticated;


-- PART 9 ── the workers ------------------------------------------------------------

-- The API server takes due WhatsApp / email / SMS jobs. A job stuck in
-- 'sending' for ten minutes (a crashed worker) goes back to the queue.
create or replace function public.notification_claim_jobs(p_limit integer default 25)
returns setof public.notification_jobs
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.notification_jobs
  set status = 'pending', locked_at = null,
      last_error = coalesce(last_error, 'The sender stopped mid-send; trying again.'),
      updated_at = now()
  where status = 'sending' and locked_at < now() - interval '10 minutes';

  return query
  update public.notification_jobs j
  set status = 'sending', locked_at = now(), attempts = j.attempts + 1, updated_at = now()
  where j.id in (
    select q.id from public.notification_jobs q
    where q.status = 'pending'
      and q.channel in ('whatsapp', 'email', 'sms')
      and q.needs_manual = false
      and q.scheduled_for <= now()
      and (q.next_attempt_at is null or q.next_attempt_at <= now())
    order by q.scheduled_for
    limit greatest(1, least(coalesce(p_limit, 25), 100))
    for update skip locked
  )
  returning j.*;
end;
$$;
revoke all on function public.notification_claim_jobs(integer) from public, anon, authenticated;
grant execute on function public.notification_claim_jobs(integer) to service_role;

-- Every minute, inside the database: follow-ups falling due, unattended ones,
-- in-app notifications and classes left running.
create or replace function public.notification_db_tick()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  f public.follow_ups;
  j public.notification_jobs;
  v_staff uuid;
  v_rep text;
  v_due integer := 0;
  v_escalated integer := 0;
  v_sent integer := 0;
  v_skipped integer := 0;
  v_closed integer := 0;
  v_extra jsonb;
begin
  -- Follow-ups that just fell due: tell the rep (or, unassigned, the team).
  for f in
    select * from public.follow_ups
    where status in ('upcoming', 'rescheduled') and due_at <= now()
      and (due_notified_at is null or due_notified_at < due_at)
    order by due_at
    limit 200
    for update skip locked
  loop
    for v_staff in
      select f.marketer_id where f.marketer_id is not null
      union
      select u.id from public.users u
      where f.marketer_id is null and u.is_active is not false and u.role = 'marketer'
    loop
      perform public.notify_enqueue(
        'followup:' || f.id || ':due:' || extract(epoch from f.due_at)::bigint || ':' || v_staff,
        'followup.due', 'in_app', now(),
        p_body => '⏰ Follow-up due: ' || f.title
          || coalesce(' · ' || nullif(f.parent_name, ''), '')
          || coalesce(' (' || nullif(f.parent_phone, '') || ')', '') || '.',
        p_recipient_user_id => v_staff, p_follow_up_id => f.id, p_lead_id => f.lead_id,
        p_trial_booking_id => f.trial_booking_id, p_marketer_id => f.marketer_id);
    end loop;
    update public.follow_ups set due_notified_at = now() where id = f.id;
    v_due := v_due + 1;
  end loop;

  -- Still open long after they fell due: admins hear about it once.
  for f in
    select * from public.follow_ups
    where status in ('upcoming', 'rescheduled') and escalated_at is null
      and ((important and due_at < now() - interval '2 hours') or due_at < now() - interval '24 hours')
    order by due_at
    limit 100
    for update skip locked
  loop
    select full_name into v_rep from public.users where id = f.marketer_id;
    for v_staff in select public.notify_staff_ids(null, false) loop
      perform public.notify_enqueue(
        'followup:' || f.id || ':escalated:' || extract(epoch from f.due_at)::bigint || ':' || v_staff,
        'followup.escalated', 'in_app', now(),
        p_body => '⚠️ Follow-up overdue and still open: ' || f.title
          || ' (' || coalesce(v_rep, 'unassigned') || ', due '
          || public.trial_time_text(f.due_at, (select time_zone from public.users where id = v_staff)) || ').',
        p_recipient_user_id => v_staff, p_follow_up_id => f.id, p_lead_id => f.lead_id,
        p_marketer_id => f.marketer_id);
    end loop;
    update public.follow_ups set escalated_at = now() where id = f.id;
    v_escalated := v_escalated + 1;
  end loop;

  -- In-app notifications that are due.
  for j in
    select * from public.notification_jobs
    where channel = 'in_app' and status = 'pending' and scheduled_for <= now()
    order by scheduled_for
    limit 500
    for update skip locked
  loop
    if j.condition = 'class_not_started'
       and public.class_has_started(j.calendar_event_id, j.trial_booking_id) then
      update public.notification_jobs
      set status = 'cancelled', cancelled_at = now(), cancel_reason = 'The class started on time.', updated_at = now()
      where id = j.id;
      v_skipped := v_skipped + 1;
      continue;
    end if;
    if j.recipient_user_id is null or nullif(btrim(coalesce(j.body, '')), '') is null then
      update public.notification_jobs
      set status = 'failed', failed_at = now(), last_error = 'Nobody to notify, or no text.', updated_at = now()
      where id = j.id;
      continue;
    end if;
    insert into public.notifications (user_id, message, read, created_at)
    values (j.recipient_user_id, j.body, false, now());
    update public.notification_jobs
    set status = 'sent', sent_at = now(), sent_via = 'in_app', attempts = attempts + 1, updated_at = now()
    where id = j.id;
    v_sent := v_sent + 1;
  end loop;

  v_closed := public.close_stale_classes();

  -- Invoices (20261202140000) add their own minute's work.
  v_extra := '{}'::jsonb;
  if to_regprocedure('public.invoice_db_tick()') is not null then
    execute 'select public.invoice_db_tick()' into v_extra;
  end if;

  return jsonb_build_object(
    'follow_ups_due', v_due, 'escalated', v_escalated, 'in_app_sent', v_sent,
    'alerts_skipped', v_skipped, 'classes_closed', v_closed
  ) || coalesce(v_extra, '{}'::jsonb);
end;
$$;
revoke all on function public.notification_db_tick() from public, anon, authenticated;
grant execute on function public.notification_db_tick() to service_role;


-- PART 10 ── start ---------------------------------------------------------------------

-- Reminders for trials and classes already on the calendar (no
-- confirmations: those families were told when they booked).
do $$
declare
  v_id uuid;
begin
  for v_id in
    select b.id from public.trial_bookings b
    join public.calendar_events e on e.id = b.calendar_event_id
    where b.status = 'scheduled' and b.removed_at is null and e.end_time > now()
  loop
    perform public.trial_notifications_sync(v_id, 'refresh');
  end loop;
  for v_id in
    select e.id from public.calendar_events e
    where e.title <> 'Free Slot' and e.booking_status <> 'cancelled' and e.end_time > now()
  loop
    perform public.class_notifications_sync(v_id, false);
  end loop;
end;
$$;

-- Every minute. (cron.schedule with the same name replaces the job.)
select cron.schedule('tth-notification-tick', '* * * * *', 'select public.notification_db_tick()');
