import type { ProgressLevel, ReviewStatus } from '../showcase/types'

/**
 * What public.student_360 returns
 * (supabase/migrations/20261209140000_student_360.sql). Teaching scope (a
 * tutor) leaves contact details, payments, reminders and messages empty.
 */
export type Student360 = {
  scope: 'full' | 'teaching'
  student: {
    id: string
    full_name: string | null
    username: string | null
    avatar_url: string | null
    email: string | null
    phone: string | null
    country: string | null
    time_zone: string | null
    created_at: string | null
    is_active: boolean
    classes_remaining: number | null
    total_classes: number | null
    classes_per_week: number | null
    tutor: { id: string; name: string | null } | null
    course: { id: string; title: string | null } | null
    parent: {
      name: string | null
      email: string | null
      phone: string | null
    } | null
  }
  leads: {
    id: string
    created_at: string | null
    source: string | null
    status: string | null
    parent_name: string | null
    phone: string | null
    email: string | null
    country: string | null
    grade: string | null
    notes: string | null
    marketer: string | null
  }[]
  bookings: {
    id: string
    created_at: string
    /** website · sales_call · whatsapp · privyr */
    source: string
    status: string
    booked_by: string | null
    marketer: string | null
    tutor: string | null
    start_time: string | null
    removed_at: string | null
    removal_reason: string | null
    invite_email_status: string | null
    invite_email_sent_at: string | null
  }[]
  reminders: {
    id: string
    template: string | null
    category: string | null
    event: string | null
    channel: string
    status: string
    scheduled_for: string | null
    sent_at: string | null
    delivered_at: string | null
    failed_at: string | null
    error: string | null
    sent_via: string | null
    recipient: string | null
    subject: string | null
    /** Empty: sent by the system. */
    created_by: string | null
    needs_manual: boolean | null
  }[]
  changes: {
    id: string
    change: string
    changed_at: string
    changed_by: string | null
    class_type: string | null
    title: string | null
    old_start: string | null
    new_start: string | null
    reason: string | null
    previous_tutor: string | null
    tutor: string | null
  }[]
  classes: Class360[]
  enrolments: {
    id: string
    course: string | null
    enrolled_at: string | null
    status: string | null
    completed_at: string | null
  }[]
  billing: {
    programme: string | null
    course: string | null
    amount: number | null
    currency: string | null
    classes_per_cycle: number | null
    auto_invoice: boolean
    parent_name: string | null
    parent_email: string | null
    parent_phone: string | null
  } | null
  history: {
    id: number
    kind: 'tutor' | 'course' | 'account' | 'programme' | 'package'
    old: string | null
    new: string | null
    by: string | null
    at: string
  }[]
  invoices: {
    id: string
    number: string
    kind: string
    status: string
    programme: string | null
    cycle_no: number | null
    classes_included: number
    issue_date: string
    due_date: string
    total: number
    amount_paid: number
    currency: string
    paid_at: string | null
    sent_at: string | null
    source: string
    created_by: string | null
  }[]
  payments: {
    id: string
    invoice_id: string
    invoice_number: string
    programme: string | null
    currency: string
    amount: number
    method: string | null
    reference: string | null
    paid_on: string
    recorded_by: string | null
  }[]
  sales: {
    id: string
    closed_at: string | null
    plan: string | null
    amount_kes: number | null
    marketer: string | null
    recorded_by: string | null
  }[]
  lessons: {
    id: string
    lesson: string | null
    phase: string | null
    course: string | null
    status: string | null
    completed_at: string | null
  }[]
  quizzes: {
    id: string
    quiz: string | null
    score: number | null
    passed: boolean | null
    completed_at: string | null
  }[]
  exams: {
    id: string
    exam: string
    score: number | null
    total: number | null
    feedback: string | null
    marked_at: string | null
    taken_at: string | null
    published: boolean
  }[]
  homework: {
    id: string
    task: string | null
    category: string | null
    status: string | null
    grade: string | null
    feedback: string | null
    link: string | null
    created_at: string | null
    submitted_at: string | null
    tutor: string | null
  }[]
  reports: ProgressReport[]
  badges: {
    id: string
    name: string
    icon: string | null
    awarded_at: string
    awarded_by: string | null
  }[]
  projects: {
    id: string
    title: string | null
    link: string | null
    note: string | null
    created_at: string
    class: string | null
  }[]
  portfolio: {
    id: string
    title: string
    link: string | null
    image_path: string | null
    is_public: boolean
    review_status: ReviewStatus
    completed_on: string | null
    created_at: string
  }[]
  profile: {
    handle: string
    wants_public: boolean
    consent_at: string | null
    review_status: ReviewStatus
    live: boolean
  } | null
  certificates: {
    id: string
    title: string | null
    course: string | null
    date: string | null
    score: number | null
    passed: boolean | null
    label: string | null
    slug: string | null
    tutor: string | null
    feedback: string | null
  }[]
  xp: number
  messages: {
    id: string
    at: string
    outgoing: boolean
    with: string | null
    text: string | null
  }[]
  whatsapp: {
    id: string
    at: string
    direction: string
    status: string
    template: string | null
    text: string | null
  }[]
  calls: {
    id: string
    at: string
    by: string | null
    method: string | null
    status: string | null
    outcome: string | null
    seconds: number | null
    notes: string | null
  }[]
  follow_ups: {
    id: string
    title: string | null
    type: string | null
    status: string
    source: string | null
    due_at: string
    completed_at: string | null
    outcome: string | null
    created_at: string
    owner: string | null
    created_by: string | null
  }[]
}

export type Class360 = {
  /** session: a classroom session; event: a calendar event; class: a class record. */
  kind: 'session' | 'event' | 'class'
  id: string
  title: string | null
  class_type: string | null
  trial: boolean
  scheduled_at: string | null
  started_at: string | null
  ended_at: string | null
  duration_minutes: number | null
  status: string | null
  end_reason?: string | null
  notes?: string | null
  covered?: string[] | null
  attended?: boolean | null
  tutor_id: string | null
  tutor: string | null
}

export type ProgressReport = {
  id: string
  tutor_id: string | null
  tutor: string | null
  level: ProgressLevel | null
  summary: string
  can_do: string[]
  skills: string[]
  strengths: string | null
  improvements: string | null
  is_baseline: boolean
  shared_with_family: boolean
  created_at: string
}
