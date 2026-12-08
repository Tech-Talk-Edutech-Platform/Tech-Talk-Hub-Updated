import type { ProgressLevel } from '../showcase/types'
import type { Class360, ProgressReport, Student360 } from './types'

/** Student 360's rules: sources, attendance, the summary and the timeline. */

export const LEVELS: {
  value: ProgressLevel
  label: string
  hint: string
}[] = [
  {
    value: 'beginner',
    label: 'Beginner',
    hint: 'New to coding or this course',
  },
  { value: 'developing', label: 'Developing', hint: 'Builds with some help' },
  { value: 'confident', label: 'Confident', hint: 'Builds on their own' },
  {
    value: 'advanced',
    label: 'Advanced',
    hint: 'Plans and builds their own projects',
  },
]

export const levelLabel = (level: ProgressLevel | null | undefined) =>
  LEVELS.find((option) => option.value === level)?.label ?? null

export type ReportDraft = {
  level: ProgressLevel | null
  summary: string
  canDo: string[]
  skills: string[]
  strengths: string
  improvements: string
  isBaseline: boolean
  sharedWithFamily: boolean
}

// Lead source -----------------------------------------------------------------

/** The brief's lead sources, matched from what staff typed. */
export const LEAD_SOURCES = [
  'Website',
  'WhatsApp',
  'Instagram',
  'Facebook',
  'Referral',
  'School',
  'Other',
] as const

const SOURCE_RULES: [RegExp, (typeof LEAD_SOURCES)[number]][] = [
  [/insta|^ig$/i, 'Instagram'],
  [/face|^fb$|meta|privyr/i, 'Facebook'],
  [/whats|^wa$/i, 'WhatsApp'],
  [/refer|friend|word of mouth|parent/i, 'Referral'],
  [/school/i, 'School'],
  [/web|site|google|search|online/i, 'Website'],
]

export function leadSourceLabel(raw: string | null | undefined) {
  const value = raw?.trim()
  if (!value) return null
  return SOURCE_RULES.find(([pattern]) => pattern.test(value))?.[1] ?? 'Other'
}

const BOOKING_SOURCES: Record<string, string> = {
  website: 'Booked on the website (automatic)',
  sales_call: 'Booked by the sales team',
  whatsapp: 'Booked over WhatsApp',
  privyr: 'Ad lead (Privyr)',
}
export const bookingSourceText = (source: string) =>
  BOOKING_SOURCES[source] ?? source

// Classes -------------------------------------------------------------------------

export type Attendance =
  'attended' | 'missed' | 'cancelled' | 'upcoming' | 'unmarked'

export const ATTENDANCE_TEXT: Record<Attendance, string> = {
  attended: 'Attended',
  missed: 'Missed',
  cancelled: 'Cancelled',
  upcoming: 'Upcoming',
  unmarked: 'Not marked',
}

export const ATTENDANCE_TONE: Record<Attendance, string> = {
  attended:
    'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  missed: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
  cancelled: 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400',
  upcoming:
    'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300',
  unmarked:
    'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
}

export const classStart = (row: Class360) => row.started_at ?? row.scheduled_at

export function attendanceOf(row: Class360, now: number): Attendance {
  if (row.status === 'cancelled') return 'cancelled'
  const start = classStart(row)
  const future = start ? new Date(start).getTime() > now : false
  if (row.kind === 'session') {
    if (row.attended) return 'attended'
    if (row.status === 'completed' || row.status === 'not_completed')
      return 'missed'
    return future ? 'upcoming' : 'unmarked'
  }
  if (row.status === 'completed') return 'attended'
  if (row.status === 'missed' || row.status === 'no_show') return 'missed'
  return future ? 'upcoming' : 'unmarked'
}

// Summary -------------------------------------------------------------------------

const time = (value: string | null | undefined) =>
  value ? new Date(value).getTime() : Number.NaN

const earliest = (values: (string | null | undefined)[]) => {
  const times = values.map(time).filter((value) => !Number.isNaN(value))
  return times.length ? new Date(Math.min(...times)).toISOString() : null
}

/** "1 year, 3 months" from a date to now. */
export function durationSince(iso: string | null, now: number): string | null {
  if (!iso) return null
  const start = new Date(iso)
  const end = new Date(now)
  let months =
    (end.getFullYear() - start.getFullYear()) * 12 +
    (end.getMonth() - start.getMonth())
  if (end.getDate() < start.getDate()) months -= 1
  if (months < 1) {
    const days = Math.max(0, Math.floor((now - start.getTime()) / 86_400_000))
    return days === 1 ? '1 day' : `${days} days`
  }
  const years = Math.floor(months / 12)
  const rest = months % 12
  return [
    years ? `${years} year${years === 1 ? '' : 's'}` : null,
    rest ? `${rest} month${rest === 1 ? '' : 's'}` : null,
  ]
    .filter(Boolean)
    .join(', ')
}

export type Achievement = {
  key: string
  at: string
  kind: 'badge' | 'certificate' | 'project'
  title: string
}

export type TutorStint = {
  name: string
  classes: number
  first: string | null
  last: string | null
  current: boolean
}

export function summarize(data: Student360, now: number) {
  const classes = data.classes.map((row) => ({
    ...row,
    attendance: attendanceOf(row, now),
  }))
  const count = (attendance: Attendance) =>
    classes.filter((row) => row.attendance === attendance).length
  const payments = data.payments.toSorted(
    (a, b) => time(a.paid_on) - time(b.paid_on),
  )
  const totalsByCurrency = new Map<string, number>()
  for (const payment of payments) {
    totalsByCurrency.set(
      payment.currency,
      (totalsByCurrency.get(payment.currency) ?? 0) + payment.amount,
    )
  }
  const outstandingByCurrency = new Map<string, number>()
  for (const invoice of data.invoices) {
    if (invoice.status !== 'pending' && invoice.status !== 'unpaid') continue
    outstandingByCurrency.set(
      invoice.currency,
      (outstandingByCurrency.get(invoice.currency) ?? 0) +
        Math.max(0, invoice.total - invoice.amount_paid),
    )
  }
  const reports = data.reports.toSorted(
    (a, b) => time(b.created_at) - time(a.created_at),
  )
  const latestReport = reports[0] ?? null
  const baseline =
    reports.find((report) => report.is_baseline) ?? reports.at(-1) ?? null
  const level = reports.find((report) => report.level)?.level ?? null

  // Officially joined: the sale, first enrolment or first payment, whichever
  // came first; first contact: the enquiry or booking.
  const joinedAt = earliest([
    ...data.sales.map((sale) => sale.closed_at),
    ...data.enrolments.map((row) => row.enrolled_at),
    payments[0]?.paid_on,
  ])
  const firstContact = earliest([
    ...data.leads.map((lead) => lead.created_at),
    ...data.bookings.map((booking) => booking.created_at),
    data.student.created_at,
  ])

  const stints = new Map<string, TutorStint>()
  for (const row of classes) {
    if (row.attendance !== 'attended' || !row.tutor) continue
    const at = classStart(row)
    const stint = stints.get(row.tutor) ?? {
      name: row.tutor,
      classes: 0,
      first: at,
      last: at,
      current: row.tutor_id === data.student.tutor?.id,
    }
    stint.classes += 1
    if (at && (!stint.first || time(at) < time(stint.first))) stint.first = at
    if (at && (!stint.last || time(at) > time(stint.last))) stint.last = at
    stints.set(row.tutor, stint)
  }

  const achievements: Achievement[] = [
    ...data.badges.map((badge) => ({
      key: `b${badge.id}`,
      at: badge.awarded_at,
      kind: 'badge' as const,
      title: `${badge.name} badge`,
    })),
    ...data.certificates
      .filter((row) => row.passed && row.date)
      .map((row) => ({
        key: `c${row.id}`,
        at: row.date ?? '',
        kind: 'certificate' as const,
        title: row.title ?? row.course ?? 'Certificate',
      })),
    ...data.projects.map((row) => ({
      key: `p${row.id}`,
      at: row.created_at,
      kind: 'project' as const,
      title: row.title ?? 'Project',
    })),
  ].toSorted((a, b) => time(b.at) - time(a.at))

  const assessmentsPassed =
    data.quizzes.filter((quiz) => quiz.passed).length +
    data.exams.filter(
      (exam) =>
        exam.score !== null && exam.total && exam.score / exam.total >= 0.5,
    ).length +
    data.certificates.filter((row) => row.passed).length

  return {
    classes,
    attended: count('attended'),
    missed: count('missed'),
    cancelled: count('cancelled'),
    upcoming: count('upcoming'),
    unmarked: count('unmarked'),
    makeup: classes.filter((row) => row.class_type === 'makeup').length,
    trials: classes.filter((row) => row.trial).length,
    rescheduled: data.changes.filter((row) => row.change === 'rescheduled')
      .length,
    payments,
    firstPayment: payments[0] ?? null,
    totalsByCurrency,
    outstandingByCurrency,
    reports,
    latestReport,
    baseline: baseline && baseline.id !== latestReport?.id ? baseline : null,
    level,
    joinedAt,
    firstContact,
    tutors: [...stints.values()].toSorted(
      (a, b) => time(b.last) - time(a.last),
    ),
    achievements,
    lessonsDone: data.lessons.filter((row) => row.completed_at).length,
    assessmentsPassed,
    projectCount: data.projects.length + data.portfolio.length,
  }
}

export type Summary = ReturnType<typeof summarize>

// Journey timeline ----------------------------------------------------------------

export type TimelineGroup =
  'journey' | 'classes' | 'payments' | 'learning' | 'reminders'

export type TimelineEvent = {
  key: string
  at: string
  group: TimelineGroup
  title: string
  detail?: string | null
  /** Who did it; "System" for automatic steps. */
  by?: string | null
  highlight?: boolean
}

const monthKey = (iso: string) => iso.slice(0, 7)
const monthName = (key: string) =>
  new Date(`${key}-15T12:00:00`).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  })

const CHANGE_TEXT: Record<string, string> = {
  rescheduled: 'Class rescheduled',
  cancelled: 'Class cancelled',
  tutor_changed: 'Tutor changed for a class',
  restored: 'Class restored',
}

const HISTORY_TEXT: Record<Student360['history'][number]['kind'], string> = {
  tutor: 'Tutor changed',
  course: 'Course changed',
  account: 'Account',
  programme: 'Programme',
  package: 'Package',
}

export function buildTimeline(
  data: Student360,
  summary: Summary,
): TimelineEvent[] {
  const events: TimelineEvent[] = []
  const push = (event: TimelineEvent | null) => {
    if (event && event.at) events.push(event)
  }
  for (const lead of data.leads) {
    push({
      key: `lead-${lead.id}`,
      at: lead.created_at ?? '',
      group: 'journey',
      title: 'First enquiry received',
      detail: [
        leadSourceLabel(lead.source) &&
          `Source: ${leadSourceLabel(lead.source)}`,
        lead.source && leadSourceLabel(lead.source) !== lead.source
          ? `(“${lead.source}”)`
          : null,
      ]
        .filter(Boolean)
        .join(' '),
      by: lead.marketer,
      highlight: true,
    })
  }
  if (data.student.created_at) {
    push({
      key: 'account',
      at: data.student.created_at,
      group: 'journey',
      title: 'Student account created',
    })
  }
  for (const booking of data.bookings) {
    push({
      key: `booking-${booking.id}`,
      at: booking.created_at,
      group: 'journey',
      title: 'Trial booked',
      detail: [
        bookingSourceText(booking.source),
        booking.start_time &&
          `for ${new Date(booking.start_time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`,
        booking.tutor && `with ${booking.tutor}`,
      ]
        .filter(Boolean)
        .join(' · '),
      by: booking.booked_by ?? (booking.source === 'website' ? 'System' : null),
      highlight: true,
    })
    if (booking.removed_at) {
      push({
        key: `booking-removed-${booking.id}`,
        at: booking.removed_at,
        group: 'journey',
        title: 'Trial booking removed',
        detail: booking.removal_reason,
      })
    }
  }
  for (const reminder of data.reminders) {
    push({
      key: `reminder-${reminder.id}`,
      at: reminder.sent_at ?? reminder.scheduled_for ?? '',
      group: 'reminders',
      title: `${reminder.sent_at ? 'Reminder sent' : 'Reminder planned'}: ${(reminder.subject ?? reminder.template ?? reminder.event ?? 'message').replace(/_/g, ' ')}`,
      detail: [
        reminder.channel,
        reminder.recipient && `to ${reminder.recipient}`,
        reminder.status,
        reminder.error,
      ]
        .filter(Boolean)
        .join(' · '),
      by: reminder.created_by ?? 'System',
    })
  }
  for (const change of data.changes) {
    push({
      key: `change-${change.id}`,
      at: change.changed_at,
      group: 'classes',
      title: CHANGE_TEXT[change.change] ?? change.change,
      detail: [
        change.title,
        change.old_start &&
          change.new_start &&
          `${new Date(change.old_start).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} → ${new Date(change.new_start).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`,
        change.previous_tutor &&
          change.tutor &&
          `${change.previous_tutor} → ${change.tutor}`,
        change.reason,
      ]
        .filter(Boolean)
        .join(' · '),
      by: change.changed_by,
    })
  }
  for (const row of summary.classes.filter((item) => item.trial)) {
    const at = classStart(row)
    if (!at || row.attendance === 'upcoming') continue
    push({
      key: `trial-${row.id}`,
      at,
      group: 'journey',
      title:
        row.attendance === 'attended'
          ? 'Trial class attended'
          : `Trial class: ${row.attendance}`,
      detail: row.tutor ? `with ${row.tutor}` : null,
      by: row.tutor,
      highlight: row.attendance === 'attended',
    })
  }
  // Regular classes, a line a month.
  const months = new Map<
    string,
    { attended: number; missed: number; cancelled: number; at: string }
  >()
  for (const row of summary.classes) {
    const at = classStart(row)
    if (
      !at ||
      row.trial ||
      row.attendance === 'upcoming' ||
      row.attendance === 'unmarked'
    )
      continue
    const key = monthKey(at)
    const month = months.get(key) ?? {
      attended: 0,
      missed: 0,
      cancelled: 0,
      at,
    }
    if (row.attendance === 'attended') month.attended += 1
    else if (row.attendance === 'missed') month.missed += 1
    else if (row.attendance === 'cancelled') month.cancelled += 1
    if (at > month.at) month.at = at
    months.set(key, month)
  }
  for (const [key, month] of months) {
    if (!month.attended && !month.missed && !month.cancelled) continue
    push({
      key: `month-${key}`,
      at: month.at,
      group: 'classes',
      title: `${monthName(key)}: ${
        month.attended
          ? `${month.attended} class${month.attended === 1 ? '' : 'es'} attended`
          : 'no classes attended'
      }`,
      detail: [
        month.missed && `${month.missed} missed`,
        month.cancelled && `${month.cancelled} cancelled`,
      ]
        .filter(Boolean)
        .join(' · '),
    })
  }
  for (const sale of data.sales) {
    push({
      key: `sale-${sale.id}`,
      at: sale.closed_at ?? '',
      group: 'journey',
      title: 'Enrolled',
      detail: [sale.plan, sale.amount_kes && `KES ${sale.amount_kes}`]
        .filter(Boolean)
        .join(' · '),
      by: sale.marketer ?? sale.recorded_by,
      highlight: true,
    })
  }
  for (const row of data.enrolments) {
    push({
      key: `enrol-${row.id}`,
      at: row.enrolled_at ?? '',
      group: 'journey',
      title: `Started ${row.course ?? 'a course'}`,
      detail: row.status,
    })
  }
  for (const row of data.history) {
    push({
      key: `history-${row.id}`,
      at: row.at,
      group: 'journey',
      title: HISTORY_TEXT[row.kind],
      detail: [row.old, row.new].every(Boolean)
        ? `${row.old} → ${row.new}`
        : (row.new ?? (row.old ? `${row.old} removed` : null)),
      by: row.by ?? 'System',
    })
  }
  summary.payments.forEach((payment, index) => {
    push({
      key: `pay-${payment.id}`,
      at: payment.paid_on,
      group: 'payments',
      title: index === 0 ? 'First payment received' : 'Payment received',
      detail: [
        `${payment.currency} ${payment.amount.toLocaleString()}`,
        payment.method,
        payment.reference && `ref ${payment.reference}`,
        payment.invoice_number,
      ]
        .filter(Boolean)
        .join(' · '),
      by: payment.recorded_by,
      highlight: index === 0,
    })
  })
  for (const invoice of data.invoices) {
    if (invoice.status === 'draft' || invoice.status === 'void') continue
    push({
      key: `inv-${invoice.id}`,
      at: invoice.issue_date,
      group: 'payments',
      title: `Invoice ${invoice.number} issued`,
      detail: [
        invoice.programme,
        invoice.cycle_no &&
          invoice.cycle_no > 1 &&
          `renewal ${invoice.cycle_no}`,
        `${invoice.currency} ${invoice.total.toLocaleString()}`,
        invoice.status,
      ]
        .filter(Boolean)
        .join(' · '),
      by: invoice.source === 'auto' ? 'System' : invoice.created_by,
    })
  }
  // Lessons, a line a month.
  const lessonMonths = new Map<string, { n: number; at: string }>()
  for (const row of data.lessons) {
    if (!row.completed_at) continue
    const key = monthKey(row.completed_at)
    const month = lessonMonths.get(key) ?? { n: 0, at: row.completed_at }
    month.n += 1
    if (row.completed_at > month.at) month.at = row.completed_at
    lessonMonths.set(key, month)
  }
  for (const [key, month] of lessonMonths) {
    push({
      key: `lessons-${key}`,
      at: month.at,
      group: 'learning',
      title: `${monthName(key)}: ${month.n} lesson${month.n === 1 ? '' : 's'} completed`,
    })
  }
  for (const report of data.reports) {
    push({
      key: `report-${report.id}`,
      at: report.created_at,
      group: 'learning',
      title: report.is_baseline ? 'Starting point recorded' : 'Progress report',
      detail: [levelLabel(report.level), report.summary]
        .filter(Boolean)
        .join(' · '),
      by: report.tutor,
      highlight: true,
    })
  }
  for (const exam of data.exams) {
    if (exam.score === null) continue
    push({
      key: `exam-${exam.id}`,
      at: exam.marked_at ?? exam.taken_at ?? '',
      group: 'learning',
      title: `Exam: ${exam.exam}`,
      detail: exam.total ? `${exam.score} / ${exam.total}` : String(exam.score),
    })
  }
  for (const quiz of data.quizzes) {
    if (!quiz.passed) continue
    push({
      key: `quiz-${quiz.id}`,
      at: quiz.completed_at ?? '',
      group: 'learning',
      title: `Quiz passed: ${quiz.quiz ?? 'quiz'}`,
      detail: quiz.score === null ? null : `${quiz.score}%`,
    })
  }
  for (const item of summary.achievements) {
    push({
      key: `ach-${item.key}`,
      at: item.at,
      group: 'learning',
      title:
        item.kind === 'badge'
          ? `Earned the ${item.title}`
          : item.kind === 'certificate'
            ? `Certificate: ${item.title}`
            : `Project: ${item.title}`,
      highlight: item.kind === 'certificate',
    })
  }
  return events.toSorted((a, b) => time(a.at) - time(b.at))
}

export const isReportAuthor = (report: ProgressReport, userId: string) =>
  report.tutor_id === userId
