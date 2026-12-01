-- Invoices and automatic payment reminders.
--
-- Builds on what already exists instead of starting a new billing system:
--   * the class balance on each student (users.classes_remaining /
--     total_classes), which tr_decrement_balance counts down whenever the
--     student is booked into a class. When it reaches 2 (billing_settings.
--     auto_invoice_at_classes), the next invoice is created and emailed.
--   * the notification engine (20261202130000) sends the emails, retries
--     them and keeps the delivery log; the server sends through the same
--     email setup the trial invites use (Resend or SMTP, keys stay on the
--     server).
--
--   billing_settings   one row: numbering, due days, payment instructions,
--                      and whether invoices go out automatically.
--   student_billing    per student: programme, classes per cycle, price and
--                      the parent's contact for invoices. Optional: without
--                      it the next invoice copies the student's last one.
--   invoices           one per bill. status: draft (not sent), pending
--                      (sent, not yet due), paid, unpaid (past its due date),
--                      void. kind 'enrolment' invoices carry a cycle number,
--                      and one cycle can only be billed once.
--   invoice_items, invoice_payments, invoice_events (the history).
--
-- Recording a payment that settles an enrolment invoice adds its classes to
-- the student's balance (unless the admin unticks that), which starts the
-- next cycle.

-- PART 1 ── tables -------------------------------------------------------------

create table if not exists public.billing_settings (
  id integer primary key default 1 check (id = 1),
  business_name text not null default 'Tech Talk Hub',
  invoice_prefix text not null default 'TTH' check (invoice_prefix ~ '^[A-Z0-9]{1,8}$'),
  currency text not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
  default_due_days integer not null default 7 check (default_due_days between 0 and 90),
  auto_invoice_enabled boolean not null default true,
  -- Create the next invoice when the student has this many classes left.
  auto_invoice_at_classes integer not null default 2 check (auto_invoice_at_classes between 0 and 20),
  -- Email automatic invoices straight away, or keep them as drafts to check.
  auto_send boolean not null default true,
  default_classes_per_cycle integer not null default 8 check (default_classes_per_cycle between 1 and 200),
  payment_instructions text not null default
    E'Pay by M-Pesa or bank transfer and use the invoice number as the reference.\nReply to this email if you have any questions.',
  footer_note text,
  updated_by uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.billing_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.student_billing (
  student_id uuid primary key references public.users(id) on delete cascade,
  programme text,
  course_id uuid references public.courses(id) on delete set null,
  classes_per_cycle integer check (classes_per_cycle between 1 and 200),
  amount numeric(12, 2) check (amount >= 0),
  currency text check (currency ~ '^[A-Z]{3}$'),
  due_days integer check (due_days between 0 and 90),
  parent_name text,
  parent_email text,
  parent_phone text,
  auto_invoice boolean not null default true,
  notes text,
  updated_by uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create sequence if not exists public.invoice_number_seq;

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique,
  kind text not null default 'enrolment' check (kind in ('enrolment', 'other')),
  student_id uuid not null references public.users(id) on delete restrict,
  lead_id uuid references public.leads(id) on delete set null,
  marketer_id uuid references public.users(id) on delete set null,
  student_name text not null,
  parent_name text,
  parent_email text,
  parent_phone text,
  programme text,
  course_id uuid references public.courses(id) on delete set null,
  cycle_no integer check (cycle_no > 0),
  classes_included integer not null default 0 check (classes_included >= 0),
  currency text not null default 'KES' check (currency ~ '^[A-Z]{3}$'),
  subtotal numeric(12, 2) not null default 0,
  discount numeric(12, 2) not null default 0 check (discount >= 0),
  total numeric(12, 2) not null default 0,
  amount_paid numeric(12, 2) not null default 0,
  status text not null default 'draft' check (status in ('draft', 'pending', 'paid', 'unpaid', 'void')),
  issue_date date not null default (now() at time zone 'Africa/Nairobi')::date,
  due_date date not null,
  notes text,
  source text not null default 'manual' check (source in ('manual', 'auto')),
  trigger_note text,
  sent_at timestamptz,
  last_sent_at timestamptz,
  send_count integer not null default 0,
  paid_at timestamptz,
  classes_credited_at timestamptz,
  voided_at timestamptz,
  void_reason text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_date >= issue_date)
);

-- One invoice per enrolment cycle (a voided one frees the cycle again).
create unique index if not exists invoices_one_per_cycle
  on public.invoices (student_id, cycle_no)
  where kind = 'enrolment' and status <> 'void' and cycle_no is not null;
create index if not exists invoices_student_idx on public.invoices (student_id, issue_date desc);
create index if not exists invoices_status_idx on public.invoices (status, due_date);

create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  position integer not null default 0,
  description text not null check (char_length(description) between 1 and 300),
  quantity numeric(10, 2) not null default 1 check (quantity > 0),
  unit_price numeric(12, 2) not null default 0 check (unit_price >= 0),
  amount numeric(12, 2) generated always as (round(quantity * unit_price, 2)) stored
);

create index if not exists invoice_items_invoice_idx on public.invoice_items (invoice_id, position);

create table if not exists public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  paid_on date not null,
  method text not null default 'mpesa' check (method in ('mpesa', 'bank', 'card', 'cash', 'other')),
  reference text,
  note text,
  recorded_by uuid references public.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists invoice_payments_invoice_idx on public.invoice_payments (invoice_id);
-- The same M-Pesa / bank reference can't be recorded twice.
create unique index if not exists invoice_payments_reference_unique
  on public.invoice_payments (upper(btrim(reference)))
  where reference is not null and btrim(reference) <> '';

create table if not exists public.invoice_events (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  kind text not null check (kind in (
    'created', 'edited', 'sent', 'emailed', 'email_failed', 'reminder', 'payment',
    'paid', 'unpaid', 'voided', 'credited', 'note'
  )),
  note text,
  actor_id uuid references public.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists invoice_events_invoice_idx on public.invoice_events (invoice_id, created_at);

-- Emails about an invoice point back to it (delivery log on the invoice).
alter table public.notification_jobs
  add column if not exists invoice_id uuid references public.invoices(id) on delete set null;
create index if not exists notification_jobs_invoice_idx on public.notification_jobs (invoice_id);

alter table public.follow_ups add column if not exists invoice_id uuid references public.invoices(id) on delete set null;


-- PART 2 ── access ---------------------------------------------------------------

-- Owners and operations admins handle money; every admin can look.
create or replace function public.billing_can_manage()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.users
    where id = auth.uid() and role in ('owner', 'operations_admin')
  );
$$;
revoke all on function public.billing_can_manage() from public, anon;
grant execute on function public.billing_can_manage() to authenticated;

create or replace function public.invoice_visible(p_invoice_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.invoices i
    where i.id = p_invoice_id
      and (
        public.classroom_is_admin()
        or (public.is_marketer() and i.marketer_id = auth.uid())
        or (i.student_id = auth.uid() and i.status <> 'draft')
      )
  );
$$;
revoke all on function public.invoice_visible(uuid) from public, anon;
grant execute on function public.invoice_visible(uuid) to authenticated;

alter table public.billing_settings enable row level security;
alter table public.student_billing enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.invoice_payments enable row level security;
alter table public.invoice_events enable row level security;

revoke all on public.billing_settings, public.student_billing, public.invoices, public.invoice_items,
  public.invoice_payments, public.invoice_events from public, anon;
grant select on public.billing_settings, public.student_billing, public.invoices, public.invoice_items,
  public.invoice_payments, public.invoice_events to authenticated;
grant all on public.billing_settings, public.student_billing, public.invoices, public.invoice_items,
  public.invoice_payments, public.invoice_events to service_role;
grant usage on sequence public.invoice_number_seq to service_role;

-- Payment instructions are shown to families, so anyone signed in can read them.
drop policy if exists "billing settings: signed-in read" on public.billing_settings;
create policy "billing settings: signed-in read" on public.billing_settings
  for select to authenticated using (true);

drop policy if exists "student billing: staff read" on public.student_billing;
create policy "student billing: staff read" on public.student_billing
  for select to authenticated using (public.classroom_is_admin() or student_id = auth.uid());

drop policy if exists "invoices: admins, the rep and the family read" on public.invoices;
create policy "invoices: admins, the rep and the family read" on public.invoices
  for select to authenticated using (
    public.classroom_is_admin()
    or (public.is_marketer() and marketer_id = auth.uid())
    or (student_id = auth.uid() and status <> 'draft')
  );

drop policy if exists "invoice items: with the invoice" on public.invoice_items;
create policy "invoice items: with the invoice" on public.invoice_items
  for select to authenticated using (public.invoice_visible(invoice_id));

drop policy if exists "invoice payments: with the invoice" on public.invoice_payments;
create policy "invoice payments: with the invoice" on public.invoice_payments
  for select to authenticated using (public.invoice_visible(invoice_id));

drop policy if exists "invoice events: staff read" on public.invoice_events;
create policy "invoice events: staff read" on public.invoice_events
  for select to authenticated using (
    public.invoice_visible(invoice_id) and (public.classroom_is_admin() or public.is_marketer())
  );


-- PART 3 ── email templates ------------------------------------------------------

insert into public.message_templates (key, channel, audience, name, description, category, subject, body) values
('invoice_issued', 'email', 'parent', 'Invoice: new invoice',
 'Sent with every new invoice, including the automatic one at 2 classes left.', 'service',
 'Invoice {{Invoice Number}} · {{Child Name}}',
 E'Hi @clientName,\n\nHere is {{Child Name}}''s invoice for {{Programme}}.\n\nInvoice: {{Invoice Number}}\nAmount due: {{Amount Due}}\nDue date: {{Due Date}}\n\n{{Payment Instructions}}\n\nYou can view and download the invoice from {{Child Name}}''s dashboard: {{Invoice Link}}\n\nThank you for learning with Tech Talk Hub! 🚀\n– Tech Talk Hub'),
('invoice_due_reminder', 'email', 'parent', 'Invoice: due tomorrow',
 'Sent the day before the due date if the invoice is still open.', 'service',
 'Reminder: invoice {{Invoice Number}} is due tomorrow',
 E'Hi @clientName,\n\nA friendly reminder that invoice {{Invoice Number}} for {{Child Name}} ({{Amount Due}}) is due tomorrow, {{Due Date}}.\n\n{{Payment Instructions}}\n\nIf you have already paid, thank you, and please ignore this email.\n\n– Tech Talk Hub'),
('invoice_overdue', 'email', 'parent', 'Invoice: overdue',
 'Sent the day after the due date, and again a week later, while the invoice is unpaid.', 'service',
 'Invoice {{Invoice Number}} is overdue',
 E'Hi @clientName,\n\nOur records show that invoice {{Invoice Number}} for {{Child Name}} ({{Amount Due}}) was due on {{Due Date}} and is still open.\n\n{{Payment Instructions}}\n\nTo keep {{Child Name}}''s classes going without a break, please settle it at your earliest convenience. If you have already paid, reply with the payment reference and we''ll update our records.\n\n– Tech Talk Hub')
on conflict (key) do nothing;


-- PART 4 ── helpers ------------------------------------------------------------------

create or replace function public.billing_today()
returns date
language sql
stable
as $$ select (now() at time zone 'Africa/Nairobi')::date $$;

create or replace function public.invoice_log(p_invoice_id uuid, p_kind text, p_note text default null)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.invoice_events (invoice_id, kind, note) values (p_invoice_id, p_kind, p_note);
$$;
revoke all on function public.invoice_log(uuid, text, text) from public, anon, authenticated;

create or replace function public.money_text(p_currency text, p_amount numeric)
returns text
language sql
immutable
as $$ select p_currency || ' ' || to_char(coalesce(p_amount, 0), 'FM999,999,999,990.00') $$;

-- Recomputes totals and status from the items and payments.
create or replace function public.invoice_recalc(p_invoice_id uuid)
returns public.invoices
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v public.invoices;
  v_subtotal numeric(12, 2);
  v_paid numeric(12, 2);
  v_last_paid date;
  v_status text;
begin
  select * into v from public.invoices where id = p_invoice_id for update;
  if not found then
    return null;
  end if;
  select coalesce(sum(amount), 0) into v_subtotal from public.invoice_items where invoice_id = v.id;
  select coalesce(sum(amount), 0), max(paid_on) into v_paid, v_last_paid
  from public.invoice_payments where invoice_id = v.id;

  v_status := case
    when v.status in ('draft', 'void') then v.status
    when greatest(v_subtotal - v.discount, 0) > 0 and v_paid >= greatest(v_subtotal - v.discount, 0) then 'paid'
    when v.due_date < public.billing_today() then 'unpaid'
    else 'pending'
  end;

  update public.invoices set
    subtotal = v_subtotal,
    total = greatest(v_subtotal - discount, 0),
    amount_paid = v_paid,
    status = v_status,
    paid_at = case when v_status = 'paid' then coalesce(paid_at, now()) else null end,
    updated_at = now()
  where id = v.id
  returning * into v;

  return v;
end;
$$;
revoke all on function public.invoice_recalc(uuid) from public, anon, authenticated;

-- Queues the invoice email (and tells the log).
create or replace function public.invoice_queue_email(p_invoice_id uuid, p_template text, p_key_suffix text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v public.invoices;
  v_job uuid;
begin
  select * into v from public.invoices where id = p_invoice_id;
  if not found or v.parent_email is null then
    return null;
  end if;
  v_job := public.notify_enqueue(
    'invoice:' || v.id || ':' || p_key_suffix, 'invoice.' || p_template, 'email', now(),
    p_template_key => p_template,
    p_recipient_email => v.parent_email, p_recipient_phone => v.parent_phone,
    p_recipient_name => v.parent_name,
    p_lead_id => v.lead_id, p_student_user_id => v.student_id, p_marketer_id => v.marketer_id,
    p_payload => jsonb_build_object('invoice_id', v.id));
  if v_job is not null then
    update public.notification_jobs set invoice_id = v.id where id = v_job;
  end if;
  return v_job;
end;
$$;
revoke all on function public.invoice_queue_email(uuid, text, text) from public, anon, authenticated;

-- In-app note to admins and the family's rep.
create or replace function public.invoice_notify_staff(p_invoice_id uuid, p_key text, p_body text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v public.invoices;
  v_staff uuid;
begin
  select * into v from public.invoices where id = p_invoice_id;
  if not found then
    return;
  end if;
  for v_staff in
    select u.id from public.users u
    where u.is_active is not false
      and (u.role in ('owner', 'operations_admin') or (u.role = 'marketer' and u.id = v.marketer_id))
  loop
    perform public.notify_enqueue(
      'invoice:' || v.id || ':' || p_key || ':' || v_staff, 'invoice.staff', 'in_app', now(),
      p_body => p_body, p_recipient_user_id => v_staff, p_lead_id => v.lead_id,
      p_student_user_id => v.student_id, p_marketer_id => v.marketer_id);
  end loop;
end;
$$;
revoke all on function public.invoice_notify_staff(uuid, text, text) from public, anon, authenticated;

-- Moves an invoice from draft to sent and queues the email.
create or replace function public.invoice_dispatch(p_invoice_id uuid, p_note text default null)
returns public.invoices
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v public.invoices;
  v_job uuid;
begin
  select * into v from public.invoices where id = p_invoice_id for update;
  if v.status = 'void' then
    raise exception 'This invoice was voided.';
  end if;
  if v.total <= 0 then
    raise exception 'Add at least one line with a price before sending.';
  end if;
  if v.parent_email is null then
    raise exception 'Add the parent''s email address before sending.';
  end if;
  if v.status = 'draft' then
    update public.invoices set status = 'pending', updated_at = now() where id = v.id;
    v := public.invoice_recalc(v.id);
  end if;
  update public.invoices set send_count = send_count + 1 where id = v.id returning * into v;
  v_job := public.invoice_queue_email(v.id, 'invoice_issued', 'send:' || v.send_count);
  perform public.invoice_log(v.id, 'sent', coalesce(p_note,
    case when v.send_count = 1 then 'Queued for email to ' else 'Sent again to ' end || v.parent_email
      || case when v_job is null then ' (the invoice email is switched off in Message templates).' else '.' end));
  return v;
end;
$$;
revoke all on function public.invoice_dispatch(uuid, text) from public, anon, authenticated;


-- PART 5 ── the automatic invoice at 2 classes left --------------------------------

-- Creates (and, with auto_send, emails) the student's next enrolment invoice.
-- Returns its id, or null when it can't or shouldn't: billing switched off,
-- an enrolment invoice is already open, or there is no price to bill.
create or replace function public.invoice_generate_next(p_student_id uuid, p_source text default 'auto')
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  s public.users;
  cfg public.billing_settings;
  plan public.student_billing;
  v_has_plan boolean;
  v_last public.invoices;
  v_lead public.leads;
  v_course_title text;
  v_cycle integer;
  v_amount numeric(12, 2);
  v_classes integer;
  v_programme text;
  v_currency text;
  v_email text;
  v_id uuid;
  v public.invoices;
  v_open text;
begin
  select * into s from public.users where id = p_student_id and role = 'student';
  if not found then
    return null;
  end if;
  select * into cfg from public.billing_settings where id = 1;
  select * into plan from public.student_billing where student_id = s.id;
  v_has_plan := found;
  if p_source = 'auto' and (not cfg.auto_invoice_enabled or (v_has_plan and not plan.auto_invoice)) then
    return null;
  end if;

  -- Serialise per student, so two bookings at once can't bill twice.
  perform pg_advisory_xact_lock(hashtext('invoice:' || s.id::text));

  select invoice_number into v_open from public.invoices
  where student_id = s.id and kind = 'enrolment' and status in ('draft', 'pending', 'unpaid')
  order by created_at desc limit 1;
  if v_open is not null then
    if p_source = 'auto' then
      return null;
    end if;
    raise exception 'Invoice % for this student is still open. Edit, send or void it first.', v_open;
  end if;

  select * into v_last from public.invoices
  where student_id = s.id and kind = 'enrolment' and status <> 'void'
  order by coalesce(cycle_no, 0) desc, created_at desc limit 1;
  select * into v_lead from public.leads
  where student_user_id = s.id
  order by created_at desc nulls last limit 1;
  select title into v_course_title from public.courses where id = coalesce(plan.course_id, s.assigned_course_id);

  v_cycle := coalesce((
    select max(cycle_no) from public.invoices
    where student_id = s.id and kind = 'enrolment' and status <> 'void'
  ), 0) + 1;
  v_amount := coalesce(plan.amount, v_last.total);
  v_classes := coalesce(plan.classes_per_cycle, nullif(v_last.classes_included, 0), nullif(s.total_classes, 0),
                        cfg.default_classes_per_cycle);
  v_programme := coalesce(nullif(btrim(plan.programme), ''), v_last.programme, v_course_title,
                          nullif(btrim(s.subscription_tier), ''), 'Coding classes');
  v_currency := coalesce(plan.currency, v_last.currency, cfg.currency);
  v_email := coalesce(nullif(btrim(plan.parent_email), ''), v_last.parent_email,
                      nullif(btrim(v_lead.email), ''), s.email);

  if v_amount is null or v_amount <= 0 then
    -- Nothing to bill from: ask the admins to set a price once.
    for v_id in
      select u.id from public.users u
      where u.is_active is not false and u.role in ('owner', 'operations_admin')
    loop
      perform public.notify_enqueue(
        'billing:noprice:' || s.id || ':' || v_cycle || ':' || v_id, 'invoice.no_price', 'in_app', now(),
        p_body => '🧾 ' || s.full_name || ' has ' || coalesce(s.classes_remaining, 0)
          || ' classes left, but no invoice could be made: set their price under Invoices → Student billing.',
        p_recipient_user_id => v_id, p_student_user_id => s.id);
    end loop;
    if p_source = 'auto' then
      return null;
    end if;
    raise exception 'Set this student''s price under Student billing first (no earlier invoice to copy).';
  end if;

  insert into public.invoices (
    invoice_number, kind, student_id, lead_id, marketer_id, student_name,
    parent_name, parent_email, parent_phone, programme, course_id, cycle_no, classes_included,
    currency, status, issue_date, due_date, source, trigger_note, created_by
  ) values (
    cfg.invoice_prefix || '-' || to_char(public.billing_today(), 'YYYY') || '-'
      || lpad(nextval('public.invoice_number_seq')::text, 4, '0'),
    'enrolment', s.id, v_lead.id, v_lead.marketer_id, s.full_name,
    coalesce(nullif(btrim(plan.parent_name), ''), v_last.parent_name, v_lead.parent_name),
    v_email,
    coalesce(nullif(btrim(plan.parent_phone), ''), v_last.parent_phone, v_lead.phone),
    v_programme, coalesce(plan.course_id, v_last.course_id, s.assigned_course_id), v_cycle, v_classes,
    v_currency, 'draft', public.billing_today(),
    public.billing_today() + coalesce(plan.due_days, cfg.default_due_days),
    case when p_source = 'auto' then 'auto' else 'manual' end,
    case when p_source = 'auto'
      then 'Created automatically: ' || coalesce(s.classes_remaining, 0) || ' classes left.'
      else 'Next cycle created by an admin.' end,
    auth.uid()
  )
  returning id into v_id;

  insert into public.invoice_items (invoice_id, position, description, quantity, unit_price)
  values (v_id, 0, v_programme || ' · ' || v_classes || ' classes (cycle ' || v_cycle || ')', 1, v_amount);

  v := public.invoice_recalc(v_id);
  perform public.invoice_log(v_id, 'created', v.trigger_note);

  if p_source = 'auto' and cfg.auto_send and v.parent_email is not null then
    v := public.invoice_dispatch(v_id, 'Emailed automatically to ' || v.parent_email || '.');
    perform public.invoice_notify_staff(v_id, 'auto',
      '🧾 ' || s.full_name || ' has ' || coalesce(s.classes_remaining, 0) || ' classes left: invoice '
        || v.invoice_number || ' (' || public.money_text(v.currency, v.total) || ') was emailed to '
        || v.parent_email || '.');
  elsif p_source = 'auto' then
    perform public.invoice_notify_staff(v_id, 'auto',
      '🧾 ' || s.full_name || ' has ' || coalesce(s.classes_remaining, 0) || ' classes left: draft invoice '
        || v.invoice_number || ' is ready to check and send'
        || case when v.parent_email is null then ' (no parent email on file).' else '.' end);
  end if;
  return v_id;
end;
$$;
revoke all on function public.invoice_generate_next(uuid, text) from public, anon, authenticated;

-- The class balance falling to the threshold creates the next invoice. It
-- never blocks the booking that caused it: a problem is logged instead.
create or replace function public.users_balance_invoice()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_at integer;
begin
  if new.role is distinct from 'student' or new.classes_remaining is null then
    return null;
  end if;
  select auto_invoice_at_classes into v_at from public.billing_settings where id = 1;
  v_at := coalesce(v_at, 2);
  if new.classes_remaining <= v_at and coalesce(old.classes_remaining, v_at + 1) > v_at then
    begin
      perform public.invoice_generate_next(new.id, 'auto');
    exception when others then
      raise warning 'Automatic invoice for % failed: %', new.id, sqlerrm;
    end;
  end if;
  return null;
end;
$$;

drop trigger if exists users_balance_invoice on public.users;
create trigger users_balance_invoice
  after update of classes_remaining on public.users
  for each row
  execute function public.users_balance_invoice();


-- PART 6 ── what the admin screens call -----------------------------------------------

create or replace function public.billing_settings_save(p jsonb)
returns public.billing_settings
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v public.billing_settings;
begin
  if not public.billing_can_manage() then
    raise exception 'Only owners and operations admins can change billing.' using errcode = '42501';
  end if;
  update public.billing_settings set
    business_name = coalesce(nullif(btrim(p->>'business_name'), ''), business_name),
    invoice_prefix = coalesce(upper(nullif(btrim(p->>'invoice_prefix'), '')), invoice_prefix),
    currency = coalesce(upper(nullif(btrim(p->>'currency'), '')), currency),
    default_due_days = coalesce((p->>'default_due_days')::integer, default_due_days),
    auto_invoice_enabled = coalesce((p->>'auto_invoice_enabled')::boolean, auto_invoice_enabled),
    auto_invoice_at_classes = coalesce((p->>'auto_invoice_at_classes')::integer, auto_invoice_at_classes),
    auto_send = coalesce((p->>'auto_send')::boolean, auto_send),
    default_classes_per_cycle = coalesce((p->>'default_classes_per_cycle')::integer, default_classes_per_cycle),
    payment_instructions = coalesce(nullif(btrim(p->>'payment_instructions'), ''), payment_instructions),
    footer_note = case when p ? 'footer_note' then nullif(btrim(p->>'footer_note'), '') else footer_note end,
    updated_by = auth.uid(),
    updated_at = now()
  where id = 1
  returning * into v;
  return v;
end;
$$;

create or replace function public.student_billing_save(p_student_id uuid, p jsonb)
returns public.student_billing
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v public.student_billing;
  v_email text := nullif(btrim(coalesce(p->>'parent_email', '')), '');
begin
  if not public.billing_can_manage() then
    raise exception 'Only owners and operations admins can change billing.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.users where id = p_student_id and role = 'student') then
    raise exception 'Pick a student.';
  end if;
  if v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'That parent email doesn''t look right.';
  end if;
  insert into public.student_billing (
    student_id, programme, course_id, classes_per_cycle, amount, currency, due_days,
    parent_name, parent_email, parent_phone, auto_invoice, notes, updated_by, updated_at
  ) values (
    p_student_id,
    nullif(btrim(coalesce(p->>'programme', '')), ''),
    nullif(p->>'course_id', '')::uuid,
    nullif(p->>'classes_per_cycle', '')::integer,
    nullif(p->>'amount', '')::numeric,
    upper(nullif(btrim(coalesce(p->>'currency', '')), '')),
    nullif(p->>'due_days', '')::integer,
    nullif(btrim(coalesce(p->>'parent_name', '')), ''),
    v_email,
    nullif(btrim(coalesce(p->>'parent_phone', '')), ''),
    coalesce((p->>'auto_invoice')::boolean, true),
    nullif(btrim(coalesce(p->>'notes', '')), ''),
    auth.uid(), now()
  )
  on conflict (student_id) do update set
    programme = excluded.programme,
    course_id = excluded.course_id,
    classes_per_cycle = excluded.classes_per_cycle,
    amount = excluded.amount,
    currency = excluded.currency,
    due_days = excluded.due_days,
    parent_name = excluded.parent_name,
    parent_email = excluded.parent_email,
    parent_phone = excluded.parent_phone,
    auto_invoice = excluded.auto_invoice,
    notes = excluded.notes,
    updated_by = auth.uid(),
    updated_at = now()
  returning * into v;
  return v;
end;
$$;

-- Creates (p_id null) or edits an invoice. p: student_id, kind, programme,
-- course_id, classes_included, currency, discount, issue_date, due_date,
-- notes, parent_name/email/phone, items [{description, quantity,
-- unit_price}], send (true = email it now).
create or replace function public.invoice_save(p_id uuid, p jsonb)
returns public.invoices
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v public.invoices;
  cfg public.billing_settings;
  s public.users;
  v_lead public.leads;
  v_kind text := coalesce(nullif(p->>'kind', ''), 'enrolment');
  v_issue date := coalesce(nullif(p->>'issue_date', '')::date, public.billing_today());
  v_due date;
  v_email text := nullif(btrim(coalesce(p->>'parent_email', '')), '');
  v_item jsonb;
  v_pos integer := 0;
  v_open text;
  v_cycle integer;
begin
  if not public.billing_can_manage() then
    raise exception 'Only owners and operations admins can create or edit invoices.' using errcode = '42501';
  end if;
  if v_kind not in ('enrolment', 'other') then
    raise exception 'Unknown invoice type.';
  end if;
  if v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'That parent email doesn''t look right.';
  end if;
  if p ? 'items' then
    if jsonb_typeof(p->'items') <> 'array' or jsonb_array_length(p->'items') = 0 then
      raise exception 'Add at least one line to the invoice.';
    end if;
    if jsonb_array_length(p->'items') > 50 then
      raise exception 'An invoice can have up to 50 lines.';
    end if;
  end if;
  select * into cfg from public.billing_settings where id = 1;

  if p_id is null then
    select * into s from public.users where id = nullif(p->>'student_id', '')::uuid and role = 'student';
    if not found then
      raise exception 'Pick the student this invoice is for.';
    end if;
    if not (p ? 'items') then
      raise exception 'Add at least one line to the invoice.';
    end if;
    v_due := coalesce(nullif(p->>'due_date', '')::date, v_issue + cfg.default_due_days);
    if v_due < v_issue then
      raise exception 'The due date can''t be before the invoice date.';
    end if;
    perform pg_advisory_xact_lock(hashtext('invoice:' || s.id::text));
    if v_kind = 'enrolment' then
      select invoice_number into v_open from public.invoices
      where student_id = s.id and kind = 'enrolment' and status in ('draft', 'pending', 'unpaid')
      limit 1;
      if v_open is not null then
        raise exception 'Enrolment invoice % for % is still open. Edit, send or void it instead of making a second one.',
          v_open, s.full_name;
      end if;
      v_cycle := coalesce((
        select max(cycle_no) from public.invoices
        where student_id = s.id and kind = 'enrolment' and status <> 'void'
      ), 0) + 1;
    end if;
    select * into v_lead from public.leads where student_user_id = s.id order by created_at desc nulls last limit 1;

    insert into public.invoices (
      invoice_number, kind, student_id, lead_id, marketer_id, student_name, parent_name, parent_email, parent_phone,
      programme, course_id, cycle_no, classes_included, currency, discount, issue_date, due_date, notes,
      source, created_by
    ) values (
      cfg.invoice_prefix || '-' || to_char(v_issue, 'YYYY') || '-'
        || lpad(nextval('public.invoice_number_seq')::text, 4, '0'),
      v_kind, s.id, v_lead.id, v_lead.marketer_id, s.full_name,
      coalesce(nullif(btrim(p->>'parent_name'), ''), v_lead.parent_name),
      coalesce(v_email, nullif(btrim(v_lead.email), ''), s.email),
      coalesce(nullif(btrim(p->>'parent_phone'), ''), v_lead.phone),
      nullif(btrim(coalesce(p->>'programme', '')), ''),
      nullif(p->>'course_id', '')::uuid,
      v_cycle,
      coalesce(nullif(p->>'classes_included', '')::integer, 0),
      coalesce(upper(nullif(btrim(p->>'currency'), '')), cfg.currency),
      coalesce(nullif(p->>'discount', '')::numeric, 0),
      v_issue, v_due,
      nullif(btrim(coalesce(p->>'notes', '')), ''),
      'manual', auth.uid()
    )
    returning * into v;
    perform public.invoice_log(v.id, 'created', null);
  else
    select * into v from public.invoices where id = p_id for update;
    if not found then
      raise exception 'That invoice was not found.';
    end if;
    if v.status in ('paid', 'void') then
      raise exception 'A % invoice can''t be edited.', v.status;
    end if;
    v_due := coalesce(nullif(p->>'due_date', '')::date, v.due_date);
    if v_due < coalesce(nullif(p->>'issue_date', '')::date, v.issue_date) then
      raise exception 'The due date can''t be before the invoice date.';
    end if;
    update public.invoices set
      parent_name = case when p ? 'parent_name' then nullif(btrim(p->>'parent_name'), '') else parent_name end,
      parent_email = case when p ? 'parent_email' then v_email else parent_email end,
      parent_phone = case when p ? 'parent_phone' then nullif(btrim(p->>'parent_phone'), '') else parent_phone end,
      programme = case when p ? 'programme' then nullif(btrim(p->>'programme'), '') else programme end,
      course_id = case when p ? 'course_id' then nullif(p->>'course_id', '')::uuid else course_id end,
      classes_included = coalesce(nullif(p->>'classes_included', '')::integer, classes_included),
      currency = coalesce(upper(nullif(btrim(p->>'currency'), '')), currency),
      discount = coalesce(nullif(p->>'discount', '')::numeric, discount),
      issue_date = coalesce(nullif(p->>'issue_date', '')::date, issue_date),
      due_date = v_due,
      notes = case when p ? 'notes' then nullif(btrim(p->>'notes'), '') else notes end,
      updated_at = now()
    where id = v.id
    returning * into v;
    perform public.invoice_log(v.id, 'edited', null);
  end if;

  if p ? 'items' then
    delete from public.invoice_items where invoice_id = v.id;
    for v_item in select * from jsonb_array_elements(p->'items') loop
      if nullif(btrim(coalesce(v_item->>'description', '')), '') is null then
        raise exception 'Every line needs a description.';
      end if;
      insert into public.invoice_items (invoice_id, position, description, quantity, unit_price)
      values (v.id, v_pos, btrim(v_item->>'description'),
              coalesce(nullif(v_item->>'quantity', '')::numeric, 1),
              coalesce(nullif(v_item->>'unit_price', '')::numeric, 0));
      v_pos := v_pos + 1;
    end loop;
  end if;

  v := public.invoice_recalc(v.id);
  if coalesce((p->>'send')::boolean, false) then
    v := public.invoice_dispatch(v.id);
  end if;
  return v;
end;
$$;

-- Email it (first time) or again.
create or replace function public.invoice_send(p_id uuid)
returns public.invoices
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.billing_can_manage() then
    raise exception 'Only owners and operations admins can send invoices.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.invoices where id = p_id) then
    raise exception 'That invoice was not found.';
  end if;
  return public.invoice_dispatch(p_id);
end;
$$;

create or replace function public.invoice_record_payment(
  p_id uuid,
  p_amount numeric,
  p_paid_on date,
  p_method text default 'mpesa',
  p_reference text default null,
  p_note text default null,
  p_credit_classes boolean default true
)
returns public.invoices
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v public.invoices;
  v_was text;
  v_balance integer;
begin
  if not public.billing_can_manage() then
    raise exception 'Only owners and operations admins can record payments.' using errcode = '42501';
  end if;
  select * into v from public.invoices where id = p_id for update;
  if not found then
    raise exception 'That invoice was not found.';
  end if;
  if v.status = 'void' then
    raise exception 'This invoice was voided.';
  end if;
  if v.status = 'draft' then
    raise exception 'Send the invoice before recording a payment.';
  end if;
  if coalesce(p_amount, 0) <= 0 then
    raise exception 'Enter the amount received.';
  end if;
  if p_paid_on is null or p_paid_on > public.billing_today() + 1 then
    raise exception 'Enter the date the payment was received.';
  end if;
  if nullif(btrim(coalesce(p_reference, '')), '') is not null and exists (
    select 1 from public.invoice_payments where upper(btrim(reference)) = upper(btrim(p_reference))
  ) then
    raise exception 'Payment reference % has already been recorded.', upper(btrim(p_reference));
  end if;
  v_was := v.status;

  insert into public.invoice_payments (invoice_id, amount, paid_on, method, reference, note)
  values (v.id, round(p_amount, 2), p_paid_on, coalesce(nullif(p_method, ''), 'mpesa'),
          nullif(btrim(coalesce(p_reference, '')), ''), nullif(btrim(coalesce(p_note, '')), ''));
  perform public.invoice_log(v.id, 'payment',
    public.money_text(v.currency, p_amount) || ' via ' || coalesce(nullif(p_method, ''), 'mpesa')
      || coalesce(' · ref ' || nullif(btrim(coalesce(p_reference, '')), ''), '')
      || ' on ' || to_char(p_paid_on, 'DD Mon YYYY') || '.');

  v := public.invoice_recalc(v.id);
  if v.status = 'paid' and v_was <> 'paid' then
    update public.invoices set paid_at = (p_paid_on::timestamp at time zone 'Africa/Nairobi') where id = v.id;
    perform public.invoice_log(v.id, 'paid', 'Paid in full.');
    -- Open reminders about this invoice are no longer needed.
    perform public.notify_cancel(array(
      select id from public.notification_jobs
      where invoice_id = v.id and status = 'pending' and event <> 'invoice.invoice_issued'
    ), 'Invoice paid');
    with closed as (
      update public.follow_ups
      set status = 'completed', completed_at = now(), completed_by = auth.uid(),
          outcome = 'Invoice paid.', updated_at = now()
      where invoice_id = v.id and status in ('upcoming', 'rescheduled')
      returning id
    )
    insert into public.follow_up_events (follow_up_id, kind, note)
    select id, 'completed', 'Closed automatically: invoice paid.' from closed;

    if p_credit_classes and v.kind = 'enrolment' and v.classes_included > 0 and v.classes_credited_at is null then
      update public.users
      set classes_remaining = coalesce(classes_remaining, 0) + v.classes_included,
          total_classes = coalesce(classes_remaining, 0) + v.classes_included
      where id = v.student_id
      returning classes_remaining into v_balance;
      update public.invoices set classes_credited_at = now() where id = v.id;
      perform public.invoice_log(v.id, 'credited',
        v.classes_included || ' classes added to ' || v.student_name || '''s balance (now ' || v_balance || ').');
    end if;
    perform public.invoice_notify_staff(v.id, 'paid',
      '✅ Invoice ' || v.invoice_number || ' for ' || v.student_name || ' is paid ('
        || public.money_text(v.currency, v.amount_paid) || ').');
  end if;
  select * into v from public.invoices where id = v.id;
  return v;
end;
$$;

create or replace function public.invoice_void(p_id uuid, p_reason text)
returns public.invoices
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v public.invoices;
begin
  if not public.billing_can_manage() then
    raise exception 'Only owners and operations admins can void invoices.' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'Say why the invoice is being voided.';
  end if;
  select * into v from public.invoices where id = p_id for update;
  if not found then
    raise exception 'That invoice was not found.';
  end if;
  if v.status = 'void' then
    return v;
  end if;
  if v.amount_paid > 0 then
    raise exception 'Payments are recorded on this invoice, so it can''t be voided.';
  end if;
  update public.invoices
  set status = 'void', voided_at = now(), void_reason = btrim(p_reason), updated_at = now()
  where id = v.id
  returning * into v;
  perform public.notify_cancel(array(
    select id from public.notification_jobs where invoice_id = v.id and status = 'pending'
  ), 'Invoice voided');
  update public.follow_ups
  set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(),
      cancel_reason = 'Invoice voided', updated_at = now()
  where invoice_id = v.id and status in ('upcoming', 'rescheduled');
  perform public.invoice_log(v.id, 'voided', btrim(p_reason));
  return v;
end;
$$;

-- "Create next invoice" in the admin screen: same as the automatic one.
create or replace function public.invoice_create_next(p_student_id uuid)
returns public.invoices
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v public.invoices;
begin
  if not public.billing_can_manage() then
    raise exception 'Only owners and operations admins can create invoices.' using errcode = '42501';
  end if;
  v_id := public.invoice_generate_next(p_student_id, 'manual');
  if v_id is null then
    raise exception 'No invoice was created for this student.';
  end if;
  select * into v from public.invoices where id = v_id;
  return v;
end;
$$;

create or replace function public.invoice_add_note(p_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.classroom_is_admin() then
    raise exception 'Only admins can add notes to invoices.' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception 'Write a note first.';
  end if;
  if not exists (select 1 from public.invoices where id = p_id) then
    raise exception 'That invoice was not found.';
  end if;
  perform public.invoice_log(p_id, 'note', btrim(p_note));
end;
$$;

revoke all on function public.billing_settings_save(jsonb) from public, anon;
revoke all on function public.student_billing_save(uuid, jsonb) from public, anon;
revoke all on function public.invoice_save(uuid, jsonb) from public, anon;
revoke all on function public.invoice_send(uuid) from public, anon;
revoke all on function public.invoice_record_payment(uuid, numeric, date, text, text, text, boolean) from public, anon;
revoke all on function public.invoice_void(uuid, text) from public, anon;
revoke all on function public.invoice_create_next(uuid) from public, anon;
revoke all on function public.invoice_add_note(uuid, text) from public, anon;
grant execute on function public.billing_settings_save(jsonb) to authenticated;
grant execute on function public.student_billing_save(uuid, jsonb) to authenticated;
grant execute on function public.invoice_save(uuid, jsonb) to authenticated;
grant execute on function public.invoice_send(uuid) to authenticated;
grant execute on function public.invoice_record_payment(uuid, numeric, date, text, text, text, boolean) to authenticated;
grant execute on function public.invoice_void(uuid, text) to authenticated;
grant execute on function public.invoice_create_next(uuid) to authenticated;
grant execute on function public.invoice_add_note(uuid, text) to authenticated;


-- PART 7 ── email delivery back on the invoice ----------------------------------------

create or replace function public.notification_jobs_invoice_log()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.invoice_id is null or new.status is not distinct from old.status then
    return null;
  end if;
  if new.status = 'sent' then
    if new.event = 'invoice.invoice_issued' then
      update public.invoices
      set sent_at = coalesce(sent_at, now()), last_sent_at = now()
      where id = new.invoice_id;
    end if;
    perform public.invoice_log(new.invoice_id,
      case when new.event = 'invoice.invoice_issued' then 'emailed' else 'reminder' end,
      'Email delivered to the mail server for ' || coalesce(new.recipient_email, 'the parent')
        || coalesce(' via ' || new.provider, '') || '.');
  elsif new.status = 'failed' then
    perform public.invoice_log(new.invoice_id, 'email_failed',
      coalesce(new.last_error, 'The email could not be sent.'));
  end if;
  return null;
end;
$$;

drop trigger if exists notification_jobs_invoice_log on public.notification_jobs;
create trigger notification_jobs_invoice_log
  after update of status on public.notification_jobs
  for each row
  execute function public.notification_jobs_invoice_log();


-- PART 8 ── every minute (called by notification_db_tick) ------------------------------

create or replace function public.invoice_db_tick()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v public.invoices;
  v_today date := public.billing_today();
  v_hour integer := extract(hour from now() at time zone 'Africa/Nairobi')::integer;
  v_overdue integer := 0;
  v_reminders integer := 0;
  v_follow uuid;
begin
  -- Past their due date: unpaid. The family hears about it during the day.
  for v in
    select * from public.invoices
    where status = 'pending' and due_date < v_today
    for update skip locked
  loop
    v := public.invoice_recalc(v.id);
    if v.status = 'unpaid' then
      perform public.invoice_log(v.id, 'unpaid', 'Past its due date (' || to_char(v.due_date, 'DD Mon YYYY') || ').');
      perform public.invoice_notify_staff(v.id, 'overdue',
        '⚠️ Invoice ' || v.invoice_number || ' for ' || v.student_name || ' ('
          || public.money_text(v.currency, v.total - v.amount_paid) || ') is overdue.');
      insert into public.follow_ups (
        lead_id, student_user_id, parent_name, parent_phone, parent_email, student_name, marketer_id,
        type, title, due_at, important, source, dedupe_key, invoice_id
      ) values (
        v.lead_id, v.student_id, v.parent_name, v.parent_phone, v.parent_email, v.student_name, v.marketer_id,
        'fee_reminder', 'Overdue invoice ' || v.invoice_number || ': ' || v.student_name,
        (v_today::timestamp + interval '10 hours') at time zone 'Africa/Nairobi', true, 'auto',
        'invoice:' || v.id || ':fu:overdue', v.id
      )
      on conflict (dedupe_key) do nothing
      returning id into v_follow;
      if v_follow is not null then
        insert into public.follow_up_events (follow_up_id, kind, note, actor_id)
        values (v_follow, 'created', 'Created automatically: the invoice is past its due date.', null);
      end if;
      v_overdue := v_overdue + 1;
    end if;
  end loop;

  -- Reminder emails go out between 09:00 and 18:00 Nairobi time.
  if v_hour between 9 and 17 then
    for v in
      select * from public.invoices
      where status = 'pending' and due_date = v_today + 1 and parent_email is not null
    loop
      if public.invoice_queue_email(v.id, 'invoice_due_reminder', 'due1d:' || v.due_date) is not null then
        v_reminders := v_reminders + 1;
      end if;
    end loop;
    for v in
      select * from public.invoices
      where status = 'unpaid' and parent_email is not null
        and (due_date = v_today - 1 or due_date = v_today - 7)
    loop
      if public.invoice_queue_email(v.id, 'invoice_overdue',
           'overdue:' || (v_today - v.due_date) || ':' || v.due_date) is not null then
        v_reminders := v_reminders + 1;
      end if;
    end loop;
  end if;

  return jsonb_build_object('invoices_overdue', v_overdue, 'invoice_reminders', v_reminders);
end;
$$;
revoke all on function public.invoice_db_tick() from public, anon, authenticated;
grant execute on function public.invoice_db_tick() to service_role;
