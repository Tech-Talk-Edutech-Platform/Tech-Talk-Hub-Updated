-- Student 360: one student's whole story, read from the records that already
-- exist (leads, trial bookings, reminders, the change log, classes, invoices,
-- learning, projects, messages) plus the progress reports and change history
-- from 20261209120000. Nothing is copied and no job runs for it.
--
-- Admins get everything. A tutor who teaches the student gets the teaching
-- parts only: no payments, contact details, reminders or messages.

create or replace function public.student_360_data(p_student_id uuid, p_full boolean)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with
  st as (select * from public.users where id = p_student_id and role = 'student'),
  lds as (select * from public.leads where student_user_id = p_student_id),
  ses as (
    select s.*, r.attended, r.id as roster_id
    from public.classroom_sessions s
    join public.classroom_session_students r on r.session_id = s.id
    where r.student_id = p_student_id
  ),
  bks as (
    select * from public.trial_bookings b
    where b.lead_id in (select id from lds)
       or b.id in (select trial_booking_id from ses where trial_booking_id is not null)
  ),
  evs as (
    select e.*
    from public.calendar_events e
    join public.event_attendance a on a.event_id = e.id
    where a.student_id = p_student_id
  ),
  invs as (
    select * from public.invoices i
    where i.student_id = p_student_id
       or (i.student_id is null and i.lead_id in (select id from lds))
  )
  select jsonb_build_object(
    'scope', case when p_full then 'full' else 'teaching' end,

    'student', (
      select jsonb_build_object(
        'id', u.id,
        'full_name', u.full_name,
        'username', u.username,
        'avatar_url', u.avatar_url,
        'email', case when p_full then u.email end,
        'phone', case when p_full then u.phone end,
        'country', u.country,
        'time_zone', u.time_zone,
        'created_at', u.created_at,
        'is_active', u.is_active is distinct from false,
        'classes_remaining', u.classes_remaining,
        'total_classes', u.total_classes,
        'classes_per_week', u.classes_per_week,
        'tutor', (select jsonb_build_object('id', t.id, 'name', t.full_name) from public.users t where t.id = u.assigned_tutor_id),
        'course', (select jsonb_build_object('id', c.id, 'title', c.title) from public.courses c where c.id = u.assigned_course_id),
        'parent', case when p_full then (
          select jsonb_build_object('name', p.full_name, 'email', p.email, 'phone', p.phone)
          from public.users p where p.id = u.parent_id
        ) end
      )
      from st u
    ),

    'leads', case when p_full then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id,
        'created_at', l.created_at,
        'source', l.lead_source,
        'status', l.status,
        'parent_name', l.parent_name,
        'phone', l.phone,
        'email', l.email,
        'country', l.country,
        'grade', l.grade,
        'notes', l.notes,
        'marketer', (select n.full_name from public.users n where n.id = l.marketer_id)
      ) order by l.created_at)
      from lds l
    ), '[]'::jsonb) else '[]'::jsonb end,

    'bookings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.id,
        'created_at', b.created_at,
        'source', b.source,
        'status', b.status,
        'booked_by', (select n.full_name from public.users n where n.id = b.booked_by),
        'marketer', (select n.full_name from public.users n where n.id = b.marketer_id),
        'tutor', (select n.full_name from public.users n where n.id = b.mentor_id),
        'start_time', (select e.start_time from public.calendar_events e where e.id = b.calendar_event_id),
        'removed_at', b.removed_at,
        'removal_reason', b.removal_reason,
        'invite_email_status', case when p_full then b.invite_email_status end,
        'invite_email_sent_at', case when p_full then b.invite_email_sent_at end
      ) order by b.created_at)
      from bks b
    ), '[]'::jsonb),

    'reminders', case when p_full then coalesce((
      select jsonb_agg(x.j order by x.at desc)
      from (
        select coalesce(j.sent_at, j.scheduled_for, j.created_at) as at,
          jsonb_build_object(
            'id', j.id,
            'template', j.template_key,
            'category', j.category,
            'event', j.event,
            'channel', j.channel,
            'status', j.status,
            'scheduled_for', j.scheduled_for,
            'sent_at', j.sent_at,
            'delivered_at', j.delivered_at,
            'failed_at', j.failed_at,
            'error', j.last_error,
            'sent_via', j.sent_via,
            'recipient', j.recipient_name,
            'subject', j.subject,
            'created_by', (select n.full_name from public.users n where n.id = j.created_by),
            'needs_manual', j.needs_manual
          ) as j
        from public.notification_jobs j
        where j.student_user_id = p_student_id
           or j.lead_id in (select id from lds)
           or j.trial_booking_id in (select id from bks)
        order by coalesce(j.sent_at, j.scheduled_for, j.created_at) desc
        limit 200
      ) x
    ), '[]'::jsonb) else '[]'::jsonb end,

    'changes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'change', c.change,
        'changed_at', c.changed_at,
        'changed_by', (select n.full_name from public.users n where n.id = c.changed_by),
        'class_type', c.class_type,
        'title', c.title,
        'old_start', c.old_start,
        'new_start', c.new_start,
        'reason', c.reason,
        'previous_tutor', (select n.full_name from public.users n where n.id = c.previous_tutor_id),
        'tutor', (select n.full_name from public.users n where n.id = c.tutor_id)
      ) order by c.changed_at desc)
      from public.class_change_log c
      where c.trial_booking_id in (select id from bks)
         or c.calendar_event_id in (select id from evs)
         or c.classroom_session_id in (select id from ses)
    ), '[]'::jsonb),

    -- Every class once: a classroom session where there is one, else its
    -- calendar event, else the class record.
    'classes', coalesce((
      select jsonb_agg(q.j order by q.at desc nulls last)
      from (
        select coalesce(s.started_at, s.scheduled_at) as at, jsonb_build_object(
          'kind', 'session',
          'id', s.id,
          'title', coalesce(nullif(s.title, ''), s.page_title),
          'class_type', s.class_type,
          'trial', s.trial_booking_id is not null,
          'scheduled_at', s.scheduled_at,
          'started_at', s.started_at,
          'ended_at', s.ended_at,
          'duration_minutes', s.duration_minutes,
          'status', s.status,
          'end_reason', s.end_reason,
          'notes', s.end_details,
          'covered', to_jsonb(s.covered),
          'attended', s.attended,
          'tutor_id', s.tutor_id,
          'tutor', (select n.full_name from public.users n where n.id = s.tutor_id)
        ) as j
        from ses s
        union all
        select e.start_time, jsonb_build_object(
          'kind', 'event',
          'id', e.id,
          'title', e.title,
          'class_type', e.class_type,
          'trial', e.class_type = 'trial',
          'scheduled_at', e.start_time,
          'started_at', e.started_at,
          'ended_at', coalesce(e.ended_at, case when e.session_status = 'completed' then e.end_time end),
          'duration_minutes', round(extract(epoch from (e.end_time - e.start_time)) / 60),
          'status', case
            when e.booking_status = 'cancelled' then 'cancelled'
            else e.session_status
          end,
          'notes', e.notes,
          'tutor_id', e.tutor_id,
          'tutor', (select n.full_name from public.users n where n.id = e.tutor_id)
        )
        from evs e
        where not exists (select 1 from ses s where s.calendar_event_id = e.id)
        union all
        select c.scheduled_at, jsonb_build_object(
          'kind', 'class',
          'id', c.id,
          'title', null,
          'class_type', c.class_type,
          'trial', c.class_type = 'trial',
          'scheduled_at', c.scheduled_at,
          'started_at', c.started_at,
          'ended_at', c.ended_at,
          'duration_minutes', c.duration_minutes,
          'status', case when c.completed then 'completed' else c.status end,
          'tutor_id', c.tutor_id,
          'tutor', (select n.full_name from public.users n where n.id = c.tutor_id)
        )
        from public.classes c
        where c.student_id = p_student_id
          and not exists (
            select 1 from public.calendar_events e
            where e.class_id = c.id
              and (e.id in (select id from evs)
                or e.id in (select calendar_event_id from ses where calendar_event_id is not null))
          )
      ) q
    ), '[]'::jsonb),

    'enrolments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id,
        'course', (select c.title from public.courses c where c.id = e.course_id),
        'enrolled_at', e.enrolled_at,
        'status', e.status,
        'completed_at', e.completed_at
      ) order by e.enrolled_at)
      from public.student_enrollments e
      where e.student_id = p_student_id
    ), '[]'::jsonb),

    'billing', case when p_full then (
      select jsonb_build_object(
        'programme', b.programme,
        'course', (select c.title from public.courses c where c.id = b.course_id),
        'amount', b.amount,
        'currency', b.currency,
        'classes_per_cycle', b.classes_per_cycle,
        'auto_invoice', b.auto_invoice,
        'parent_name', b.parent_name,
        'parent_email', b.parent_email,
        'parent_phone', b.parent_phone
      )
      from public.student_billing b
      where b.student_id = p_student_id
    ) end,

    'history', case when p_full then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', h.id,
        'kind', h.kind,
        'old', coalesce(
          h.old_value,
          (select n.full_name from public.users n where n.id = h.old_ref),
          (select c.title from public.courses c where c.id = h.old_ref)
        ),
        'new', coalesce(
          h.new_value,
          (select n.full_name from public.users n where n.id = h.new_ref),
          (select c.title from public.courses c where c.id = h.new_ref)
        ),
        'by', (select n.full_name from public.users n where n.id = h.actor_id),
        'at', h.created_at
      ) order by h.created_at desc)
      from public.student_history h
      where h.student_id = p_student_id
    ), '[]'::jsonb) else '[]'::jsonb end,

    'invoices', case when p_full then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'number', i.invoice_number,
        'kind', i.kind,
        'status', i.status,
        'programme', i.programme,
        'cycle_no', i.cycle_no,
        'classes_included', i.classes_included,
        'issue_date', i.issue_date,
        'due_date', i.due_date,
        'total', i.total,
        'amount_paid', i.amount_paid,
        'currency', i.currency,
        'paid_at', i.paid_at,
        'sent_at', i.sent_at,
        'source', i.source,
        'created_by', (select n.full_name from public.users n where n.id = i.created_by)
      ) order by i.issue_date desc, i.created_at desc)
      from invs i
    ), '[]'::jsonb) else '[]'::jsonb end,

    'payments', case when p_full then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'invoice_id', p.invoice_id,
        'invoice_number', i.invoice_number,
        'programme', i.programme,
        'currency', i.currency,
        'amount', p.amount,
        'method', p.method,
        'reference', p.reference,
        'paid_on', p.paid_on,
        'recorded_by', (select n.full_name from public.users n where n.id = p.recorded_by)
      ) order by p.paid_on, p.created_at)
      from public.invoice_payments p
      join invs i on i.id = p.invoice_id
    ), '[]'::jsonb) else '[]'::jsonb end,

    'sales', case when p_full then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'closed_at', s.closed_at,
        'plan', s.plan,
        'amount_kes', s.amount_kes,
        'marketer', (select n.full_name from public.users n where n.id = s.marketer_id),
        'recorded_by', (select n.full_name from public.users n where n.id = s.recorded_by)
      ) order by s.closed_at)
      from public.sales s
      where s.trial_booking_id in (select id from bks)
    ), '[]'::jsonb) else '[]'::jsonb end,

    'lessons', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'lesson', l.title,
        'phase', ph.title,
        'course', c.title,
        'status', p.status,
        'completed_at', p.completed_at
      ) order by p.completed_at desc nulls last)
      from public.student_lesson_progress p
      left join public.course_lessons l on l.id = p.lesson_id
      left join public.course_phases ph on ph.id = l.phase_id
      left join public.courses c on c.id = ph.course_id
      where p.student_id = p_student_id
    ), '[]'::jsonb),

    'quizzes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'quiz', q.title,
        'score', a.score,
        'passed', a.passed,
        'completed_at', a.completed_at
      ) order by a.completed_at desc nulls last)
      from public.student_quiz_attempts a
      left join public.quizzes q on q.id = a.quiz_id
      where a.student_id = p_student_id
    ), '[]'::jsonb),

    'exams', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'exam', e.title,
        'score', a.score,
        'total', (select sum(coalesce(q.marks, 1)) from public.questions q where q.exam_id = a.exam_id),
        'feedback', a.feedback,
        'marked_at', a.marked_at,
        'taken_at', a.start_time,
        'published', e.results_published
      ) order by a.start_time desc nulls last)
      from public.attempts a
      join public.exams e on e.id = a.exam_id
      where a.student_id = p_student_id
    ), '[]'::jsonb),

    'homework', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', h.id,
        'task', h.task_name,
        'category', h.category,
        'status', h.status,
        'grade', h.grade,
        'feedback', h.tutor_feedback,
        'link', h.submission_link,
        'created_at', h.created_at,
        'submitted_at', h.submitted_at,
        'tutor', (select n.full_name from public.users n where n.id = h.tutor_id)
      ) order by h.created_at desc)
      from public.student_assignments h
      where h.student_id = p_student_id
    ), '[]'::jsonb),

    'reports', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'tutor_id', r.tutor_id,
        'tutor', (select n.full_name from public.users n where n.id = r.tutor_id),
        'level', r.level,
        'summary', r.summary,
        'can_do', to_jsonb(r.can_do),
        'skills', to_jsonb(r.skills),
        'strengths', r.strengths,
        'improvements', r.improvements,
        'is_baseline', r.is_baseline,
        'shared_with_family', r.shared_with_family,
        'created_at', r.created_at
      ) order by r.created_at desc)
      from public.student_progress_reports r
      where r.student_id = p_student_id
    ), '[]'::jsonb),

    'badges', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'name', b.name,
        'icon', b.icon,
        'awarded_at', a.created_at,
        'awarded_by', (select n.full_name from public.users n where n.id = a.awarded_by)
      ) order by a.created_at desc)
      from public.classroom_badge_awards a
      join public.classroom_badges b on b.id = a.badge_id
      where a.student_id = p_student_id
    ), '[]'::jsonb),

    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'title', p.activity_title,
        'link', p.project_url,
        'note', p.note,
        'created_at', p.created_at,
        'class', (select coalesce(nullif(s.title, ''), s.page_title) from public.classroom_sessions s where s.id = p.session_id)
      ) order by p.created_at desc)
      from public.classroom_project_submissions p
      where p.student_id = p_student_id
    ), '[]'::jsonb),

    'portfolio', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'title', p.title,
        'link', p.link,
        'image_path', p.image_path,
        'is_public', p.is_public,
        'review_status', p.review_status,
        'completed_on', p.completed_on,
        'created_at', p.created_at
      ) order by p.created_at desc)
      from public.portfolio_projects p
      where p.student_id = p_student_id
    ), '[]'::jsonb),

    'profile', (
      select jsonb_build_object(
        'handle', p.handle,
        'wants_public', p.wants_public,
        'consent_at', p.consent_at,
        'review_status', p.review_status,
        'live', p.wants_public and p.consent_at is not null
          and p.published is not null and p.review_status <> 'hidden'
      )
      from public.student_profiles p
      where p.student_id = p_student_id
    ),

    'certificates', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'title', r.exam_title,
        'course', r.course_name,
        'date', r.exam_date,
        'score', r.overall_score,
        'passed', r.is_passed,
        'label', r.performance_label,
        'slug', r.slug,
        'tutor', r.tutor_name,
        'feedback', r.tutor_feedback
      ) order by r.exam_date desc nulls last)
      from public.student_results r
      where r.student_id = p_student_id
    ), '[]'::jsonb),

    'xp', (select coalesce(sum(x.xp), 0) from public.student_xp_rows(p_student_id) x),

    'messages', case when p_full then coalesce((
      select jsonb_agg(x.j order by x.at desc)
      from (
        select m.created_at as at, jsonb_build_object(
          'id', m.id,
          'at', m.created_at,
          'outgoing', m.sender_id = p_student_id,
          'with', (select n.full_name from public.users n
                   where n.id = case when m.sender_id = p_student_id then m.receiver_id else m.sender_id end),
          'text', left(m.content, 500)
        ) as j
        from public.messages m
        where m.sender_id = p_student_id or m.receiver_id = p_student_id
        order by m.created_at desc
        limit 100
      ) x
    ), '[]'::jsonb) else '[]'::jsonb end,

    'whatsapp', case when p_full then coalesce((
      select jsonb_agg(x.j order by x.at desc)
      from (
        select w.created_at as at, jsonb_build_object(
          'id', w.id,
          'at', w.created_at,
          'direction', w.direction,
          'status', w.status,
          'template', w.template,
          'text', left(w.body, 500)
        ) as j
        from public.whatsapp_messages w
        where w.lead_id in (select id from lds) or w.trial_booking_id in (select id from bks)
        order by w.created_at desc
        limit 100
      ) x
    ), '[]'::jsonb) else '[]'::jsonb end,

    'calls', case when p_full then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'at', c.created_at,
        'by', (select n.full_name from public.users n where n.id = c.caller_id),
        'method', c.method,
        'status', c.status,
        'outcome', c.outcome,
        'seconds', c.duration_seconds,
        'notes', c.notes
      ) order by c.created_at desc)
      from public.call_logs c
      where c.lead_id in (select id from lds) or c.trial_booking_id in (select id from bks)
    ), '[]'::jsonb) else '[]'::jsonb end,

    'follow_ups', case when p_full then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id,
        'title', f.title,
        'type', f.type,
        'status', f.status,
        'source', f.source,
        'due_at', f.due_at,
        'completed_at', f.completed_at,
        'outcome', f.outcome,
        'created_at', f.created_at,
        'owner', (select n.full_name from public.users n where n.id = coalesce(f.marketer_id, f.tutor_id)),
        'created_by', (select n.full_name from public.users n where n.id = f.created_by)
      ) order by f.due_at desc)
      from public.follow_ups f
      where f.student_user_id = p_student_id
         or f.lead_id in (select id from lds)
         or f.trial_booking_id in (select id from bks)
    ), '[]'::jsonb) else '[]'::jsonb end
  )
  where exists (select 1 from st)
$$;

revoke all on function public.student_360_data(uuid, boolean) from public, anon, authenticated;

create or replace function public.student_360(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_full boolean;
begin
  if auth.uid() is null then
    raise exception 'Sign in to see student records.' using errcode = '42501';
  end if;
  if public.classroom_is_admin() then
    v_full := true;
  elsif public.classroom_is_staff() and public.tutor_teaches_student(p_student_id) then
    v_full := false;
  else
    raise exception 'You can only open the records of students you teach.' using errcode = '42501';
  end if;
  return public.student_360_data(p_student_id, v_full);
end;
$$;

revoke all on function public.student_360(uuid) from public, anon;
grant execute on function public.student_360(uuid) to authenticated;
