import { useState } from 'react'
import { toast } from 'react-hot-toast'
import { ExternalLink, Pencil, Trash2 } from 'lucide-react'
import { errorText } from '../followUps/format'
import { Pill, smallButton } from '../followUps/ui'
import { balanceOf, money, STATUS_TEXT, STATUS_TONE } from '../invoices/api'
import { useReportActions } from './api'
import {
  ATTENDANCE_TEXT,
  ATTENDANCE_TONE,
  bookingSourceText,
  classStart,
  durationSince,
  isReportAuthor,
  leadSourceLabel,
  levelLabel,
  type Summary,
} from './model'
import type { ProgressReport, Student360 } from './types'
import { Card, Empty, Row, Stat, Table } from './ui'
import { cell, clock, day, dayTime, moneyList } from './format'

const safeLink = (value: string | null | undefined) =>
  value && /^https?:\/\//i.test(value) ? value : null

function LinkOut({ href, label }: { href: string | null; label: string }) {
  const url = safeLink(href)
  if (!url) return null
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 font-bold text-indigo-600 hover:underline dark:text-indigo-300"
    >
      {label} <ExternalLink size={12} aria-hidden />
    </a>
  )
}

const quiet = 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'

// Classes ------------------------------------------------------------------------

export function ClassesTab({
  data,
  summary,
}: {
  data: Student360
  summary: Summary
}) {
  const [showAll, setShowAll] = useState(false)
  const rows = summary.classes
  const shown = showAll ? rows : rows.slice(0, 40)
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Stat label="Booked" value={rows.length} />
        <Stat label="Attended" value={summary.attended} tone="good" />
        <Stat
          label="Missed"
          value={summary.missed}
          tone={summary.missed ? 'warn' : 'default'}
        />
        <Stat label="Cancelled" value={summary.cancelled} />
        <Stat label="Rescheduled" value={summary.rescheduled} />
        <Stat label="Make-up" value={summary.makeup} />
        <Stat label="Coming up" value={summary.upcoming} />
      </div>
      {summary.unmarked > 0 && (
        <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
          {summary.unmarked} past class
          {summary.unmarked === 1 ? ' has' : 'es have'} no attendance recorded.
        </p>
      )}
      {rows.length === 0 ? (
        <Empty>No classes yet.</Empty>
      ) : (
        <Table
          label="Classes"
          head={['Date', 'Class', 'Tutor', 'Attendance', 'Times', 'Notes']}
        >
          {shown.map((row) => {
            const covered = row.covered ?? []
            return (
              <tr key={`${row.kind}-${row.id}`}>
                <td className={`${cell} whitespace-nowrap tabular-nums`}>
                  {day(classStart(row))}
                </td>
                <td className={cell}>
                  {row.title ?? 'Class'}
                  <span className="mt-0.5 flex flex-wrap gap-1">
                    {row.trial && <Pill tone={quiet}>Trial</Pill>}
                    {row.class_type === 'makeup' && (
                      <Pill tone={quiet}>Make-up</Pill>
                    )}
                  </span>
                </td>
                <td className={cell}>{row.tutor ?? '—'}</td>
                <td className={cell}>
                  <Pill tone={ATTENDANCE_TONE[row.attendance]}>
                    {ATTENDANCE_TEXT[row.attendance]}
                  </Pill>
                  {row.end_reason && (
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {row.end_reason.replace('-', ' ')}
                    </span>
                  )}
                </td>
                <td className={`${cell} text-xs whitespace-nowrap`}>
                  {row.started_at
                    ? `${clock(row.started_at)} – ${clock(row.ended_at) ?? '…'}`
                    : row.scheduled_at
                      ? `Booked ${clock(row.scheduled_at)}`
                      : '—'}
                </td>
                <td className={`${cell} max-w-[280px] text-xs`}>
                  {row.notes && <p className="break-words">{row.notes}</p>}
                  {covered.length > 0 && (
                    <p className="mt-0.5 text-slate-500">
                      Covered: {covered.join('; ')}
                    </p>
                  )}
                </td>
              </tr>
            )
          })}
        </Table>
      )}
      {rows.length > shown.length && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className={smallButton}
        >
          Show all {rows.length} classes
        </button>
      )}
      {data.changes.length > 0 && (
        <Card title="Reschedules, cancellations and tutor changes">
          <ul className="space-y-2 text-sm">
            {data.changes.map((change) => (
              <li key={change.id}>
                <span className="font-bold capitalize">
                  {change.change.replace('_', ' ')}
                </span>{' '}
                <span className="text-slate-500">
                  {dayTime(change.changed_at)}
                  {change.changed_by && ` by ${change.changed_by}`}
                </span>
                {change.old_start && change.new_start && (
                  <span className="block text-slate-600 dark:text-slate-300">
                    {dayTime(change.old_start)} → {dayTime(change.new_start)}
                  </span>
                )}
                {change.previous_tutor && change.tutor && (
                  <span className="block text-slate-600 dark:text-slate-300">
                    {change.previous_tutor} → {change.tutor}
                  </span>
                )}
                {change.reason && (
                  <span className="block text-slate-500">{change.reason}</span>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}

// Enrolment ----------------------------------------------------------------------

const HISTORY_LABEL: Record<Student360['history'][number]['kind'], string> = {
  tutor: 'Tutor',
  course: 'Course',
  account: 'Account',
  programme: 'Programme',
  package: 'Package',
}

export function EnrolmentTab({
  data,
  summary,
  now,
}: {
  data: Student360
  summary: Summary
  now: number
}) {
  const full = data.scope === 'full'
  const parent = data.student.parent
  const billing = data.billing
  const lead = data.leads[0]
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Enrolment">
        <dl>
          <Row label="Officially joined">{day(summary.joinedAt)}</Row>
          <Row label="With us for">
            {durationSince(summary.joinedAt ?? data.student.created_at, now)}
          </Row>
          <Row label="Account created">{day(data.student.created_at)}</Row>
          <Row label="Programme">{billing?.programme ?? null}</Row>
          <Row label="Course">
            {data.student.course?.title ?? billing?.course ?? null}
          </Row>
          <Row label="Level">{levelLabel(summary.level)}</Row>
          {full && billing && (
            <Row label="Package">
              {[
                billing.classes_per_cycle &&
                  `${billing.classes_per_cycle} classes`,
                billing.amount !== null &&
                  money(billing.amount, billing.currency ?? 'KES'),
                billing.auto_invoice ? 'invoiced automatically' : null,
              ]
                .filter(Boolean)
                .join(' · ') || null}
            </Row>
          )}
          <Row label="Classes left">{data.student.classes_remaining}</Row>
          <Row label="Classes a week">{data.student.classes_per_week}</Row>
          <Row label="Assigned tutor">{data.student.tutor?.name ?? null}</Row>
          <Row label="Lead source">
            {lead?.source
              ? leadSourceLabel(lead.source)
              : data.bookings[0]
                ? bookingSourceText(data.bookings[0].source)
                : null}
          </Row>
        </dl>
      </Card>
      {full && (
        <Card title="Parent or guardian">
          <dl>
            <Row label="Name">
              {parent?.name ??
                billing?.parent_name ??
                lead?.parent_name ??
                null}
            </Row>
            <Row label="Phone">
              {parent?.phone ?? billing?.parent_phone ?? lead?.phone ?? null}
            </Row>
            <Row label="Email">
              {parent?.email ?? billing?.parent_email ?? lead?.email ?? null}
            </Row>
            <Row label="Student email">{data.student.email}</Row>
            <Row label="Time zone">{data.student.time_zone}</Row>
          </dl>
        </Card>
      )}
      <Card title="Courses">
        {data.enrolments.length ? (
          <ul className="space-y-2 text-sm">
            {data.enrolments.map((row) => (
              <li key={row.id} className="flex justify-between gap-3">
                <span className="font-bold">{row.course ?? 'Course'}</span>
                <span className="text-right text-slate-500">
                  {day(row.enrolled_at)}
                  {row.completed_at && ` – ${day(row.completed_at)}`}
                  {row.status && ` · ${row.status}`}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No course enrolments.</Empty>
        )}
      </Card>
      {full && (
        <Card title="Changes over time">
          {data.history.length ? (
            <ul className="space-y-2 text-sm">
              {data.history.map((row) => (
                <li key={row.id}>
                  <span className="font-bold">{HISTORY_LABEL[row.kind]}:</span>{' '}
                  {row.old ? `${row.old} → ` : ''}
                  {row.new ?? 'removed'}
                  <span className="block text-xs text-slate-500">
                    {dayTime(row.at)} · {row.by ?? 'System'}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>
              Tutor, course, programme and package changes are kept from now on.
            </Empty>
          )}
        </Card>
      )}
    </div>
  )
}

// Payments ------------------------------------------------------------------------

export function PaymentsTab({
  data,
  summary,
}: {
  data: Student360
  summary: Summary
}) {
  const first = summary.firstPayment
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label="First payment"
          value={first ? money(first.amount, first.currency) : '—'}
          hint={
            first
              ? [day(first.paid_on), first.method, first.reference]
                  .filter(Boolean)
                  .join(' · ')
              : null
          }
          tone={first ? 'good' : 'default'}
        />
        <Stat
          label="Total paid"
          value={moneyList(summary.totalsByCurrency) ?? '—'}
          hint={`${summary.payments.length} payment${summary.payments.length === 1 ? '' : 's'}`}
        />
        <Stat
          label="Outstanding"
          value={moneyList(summary.outstandingByCurrency) ?? 'Nothing due'}
          tone={summary.outstandingByCurrency.size ? 'warn' : 'default'}
        />
      </div>
      <Card title="Invoices">
        {data.invoices.length ? (
          <Table
            label="Invoices"
            head={[
              'Invoice',
              'Programme',
              'Issued',
              'Due',
              'Status',
              'Total',
              'Balance',
            ]}
          >
            {data.invoices.map((row) => (
              <tr key={row.id}>
                <td className={`${cell} font-bold`}>{row.number}</td>
                <td className={cell}>
                  {row.programme ?? '—'}
                  {row.cycle_no && row.cycle_no > 1 ? (
                    <span className="block text-xs text-slate-500">
                      Renewal {row.cycle_no}
                    </span>
                  ) : null}
                </td>
                <td className={`${cell} whitespace-nowrap`}>
                  {day(row.issue_date)}
                </td>
                <td className={`${cell} whitespace-nowrap`}>
                  {day(row.due_date)}
                </td>
                <td className={cell}>
                  <Pill tone={STATUS_TONE[row.status] ?? STATUS_TONE.pending}>
                    {STATUS_TEXT[row.status] ?? row.status}
                  </Pill>
                </td>
                <td className={`${cell} tabular-nums`}>
                  {money(row.total, row.currency)}
                </td>
                <td className={`${cell} tabular-nums`}>
                  {money(
                    balanceOf({
                      total: row.total,
                      amount_paid: row.amount_paid,
                    }),
                    row.currency,
                  )}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>No invoices.</Empty>
        )}
      </Card>
      <Card title="Payments">
        {summary.payments.length ? (
          <Table
            label="Payments"
            head={[
              'Date',
              'Amount',
              'Method',
              'Reference',
              'Invoice',
              'Recorded by',
            ]}
          >
            {summary.payments.map((row, index) => (
              <tr key={row.id}>
                <td className={`${cell} whitespace-nowrap`}>
                  {day(row.paid_on)}
                  {index === 0 && (
                    <Pill tone="ml-1.5 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                      First
                    </Pill>
                  )}
                </td>
                <td className={`${cell} tabular-nums`}>
                  {money(row.amount, row.currency)}
                </td>
                <td className={cell}>{row.method ?? '—'}</td>
                <td className={cell}>{row.reference ?? '—'}</td>
                <td className={cell}>
                  {row.invoice_number}
                  {row.programme && (
                    <span className="block text-xs text-slate-500">
                      {row.programme}
                    </span>
                  )}
                </td>
                <td className={cell}>{row.recorded_by ?? '—'}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>No payments recorded.</Empty>
        )}
      </Card>
      {data.sales.length > 0 && (
        <Card title="Sales">
          <ul className="space-y-1 text-sm">
            {data.sales.map((sale) => (
              <li key={sale.id}>
                {day(sale.closed_at)} · {sale.plan ?? 'Plan'}
                {sale.amount_kes !== null &&
                  ` · ${money(sale.amount_kes, 'KES')}`}
                {sale.marketer && ` · ${sale.marketer}`}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}

// Learning --------------------------------------------------------------------------

export function LearningTab({
  data,
  summary,
  viewerId,
  onWrite,
  onEdit,
}: {
  data: Student360
  summary: Summary
  viewerId: string
  onWrite: () => void
  onEdit: (report: ProgressReport) => void
}) {
  const { remove } = useReportActions(data.student.id)
  const full = data.scope === 'full'
  const byCourse = new Map<string, number>()
  for (const row of data.lessons) {
    if (!row.completed_at) continue
    const key = row.course ?? 'Other lessons'
    byCourse.set(key, (byCourse.get(key) ?? 0) + 1)
  }
  const latest = summary.latestReport
  const deleteReport = (report: ProgressReport) => {
    if (!window.confirm('Delete this progress report?')) return
    remove.mutate(report.id, {
      onSuccess: () => toast.success('Report deleted'),
      onError: (error) => toast.error(errorText(error)),
    })
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card
        className="lg:col-span-2"
        title="Tutor progress reports"
        action={
          <button type="button" onClick={onWrite} className={smallButton}>
            <Pencil size={13} aria-hidden /> Write a report
          </button>
        }
      >
        {summary.reports.length ? (
          <ul className="space-y-3">
            {summary.reports.map((report) => (
              <li
                key={report.id}
                className="rounded-2xl border border-slate-200 p-4 dark:border-white/10"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-black">
                    {report.is_baseline ? 'Starting point' : 'Progress report'}
                    {report.level && ` · ${levelLabel(report.level)}`}
                  </p>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    {report.tutor ?? 'Tutor'} · {day(report.created_at)}
                    {!report.shared_with_family && (
                      <Pill tone={quiet}>Staff only</Pill>
                    )}
                    {(full || isReportAuthor(report, viewerId)) && (
                      <>
                        <button
                          type="button"
                          onClick={() => onEdit(report)}
                          className="rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-white/10"
                          aria-label="Edit report"
                        >
                          <Pencil size={14} aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteReport(report)}
                          className="rounded-lg p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                          aria-label="Delete report"
                        >
                          <Trash2 size={14} aria-hidden />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <p className="mt-1 text-sm">{report.summary}</p>
                {report.can_do.length > 0 && (
                  <ul className="mt-2 list-disc pl-5 text-sm">
                    {report.can_do.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
                <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                  {report.strengths && (
                    <p>
                      <span className="font-bold">Strengths: </span>
                      {report.strengths}
                    </p>
                  )}
                  {report.improvements && (
                    <p>
                      <span className="font-bold">To work on: </span>
                      {report.improvements}
                    </p>
                  )}
                </div>
                {report.skills.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {report.skills.map((skill) => (
                      <Pill key={skill} tone={quiet}>
                        {skill}
                      </Pill>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No progress reports yet.</Empty>
        )}
      </Card>

      <Card title="Lessons completed">
        {byCourse.size ? (
          <ul className="space-y-1 text-sm">
            {[...byCourse.entries()].map(([course, count]) => (
              <li key={course} className="flex justify-between gap-3">
                <span>{course}</span>
                <span className="font-bold tabular-nums">{count}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No lessons completed yet.</Empty>
        )}
        {data.lessons.some((row) => row.completed_at) && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-bold text-indigo-600 dark:text-indigo-300">
              Every lesson
            </summary>
            <ul className="mt-2 space-y-1">
              {data.lessons
                .filter((row) => row.completed_at)
                .map((row) => (
                  <li key={row.id} className="flex justify-between gap-3">
                    <span>
                      {row.lesson ?? 'Lesson'}
                      {row.phase && (
                        <span className="text-slate-500"> · {row.phase}</span>
                      )}
                    </span>
                    <span className="shrink-0 text-slate-500">
                      {day(row.completed_at)}
                    </span>
                  </li>
                ))}
            </ul>
          </details>
        )}
      </Card>

      <Card title="Assessments">
        {data.exams.length || data.quizzes.length ? (
          <ul className="space-y-2 text-sm">
            {data.exams.map((exam) => (
              <li key={exam.id} className="flex justify-between gap-3">
                <span>
                  <span className="font-bold">Exam:</span> {exam.exam}
                  {exam.feedback && (
                    <span className="block text-xs text-slate-500">
                      {exam.feedback}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  {exam.score === null
                    ? 'Not marked'
                    : exam.total
                      ? `${exam.score} / ${exam.total}`
                      : exam.score}
                  <span className="block text-xs text-slate-500">
                    {day(exam.marked_at ?? exam.taken_at)}
                  </span>
                </span>
              </li>
            ))}
            {data.quizzes.map((quiz) => (
              <li key={quiz.id} className="flex justify-between gap-3">
                <span>
                  <span className="font-bold">Quiz:</span> {quiz.quiz ?? 'Quiz'}
                </span>
                <span className="shrink-0 text-right">
                  {quiz.score !== null && `${quiz.score}% `}
                  <Pill
                    tone={
                      quiz.passed
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                        : quiet
                    }
                  >
                    {quiz.passed ? 'Passed' : 'Not passed'}
                  </Pill>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No assessments yet.</Empty>
        )}
      </Card>

      <Card title="Homework" className="lg:col-span-2">
        {data.homework.length ? (
          <Table
            label="Homework"
            head={['Set', 'Task', 'Status', 'Grade', 'Feedback']}
          >
            {data.homework.map((row) => (
              <tr key={row.id}>
                <td className={`${cell} whitespace-nowrap`}>
                  {day(row.created_at)}
                </td>
                <td className={cell}>
                  {row.task ?? 'Task'}
                  {row.link && (
                    <span className="block">
                      <LinkOut href={row.link} label="Submission" />
                    </span>
                  )}
                </td>
                <td className={cell}>{row.status ?? '—'}</td>
                <td className={cell}>{row.grade ?? '—'}</td>
                <td className={`${cell} max-w-[280px]`}>
                  {row.feedback ?? '—'}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>No homework yet.</Empty>
        )}
      </Card>
      {latest && (latest.strengths || latest.improvements) && (
        <Card title="Strengths and areas to improve" className="lg:col-span-2">
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <p>
              <span className="font-bold">Strengths: </span>
              {latest.strengths ?? '—'}
            </p>
            <p>
              <span className="font-bold">To work on: </span>
              {latest.improvements ?? '—'}
            </p>
          </div>
        </Card>
      )}
    </div>
  )
}

// Projects & certificates --------------------------------------------------------------

const REVIEW_TEXT = {
  draft: 'Private',
  pending: 'Waiting for review',
  approved: 'Approved',
  hidden: 'Hidden by admin',
} as const

export function ProjectsTab({ data }: { data: Student360 }) {
  const profile = data.profile
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Projects handed in during class">
        {data.projects.length ? (
          <ul className="space-y-2 text-sm">
            {data.projects.map((row) => (
              <li key={row.id}>
                <span className="font-bold">{row.title ?? 'Project'}</span>{' '}
                <LinkOut href={row.link} label="Open" />
                <span className="block text-xs text-slate-500">
                  {day(row.created_at)}
                  {row.class && ` · ${row.class}`}
                </span>
                {row.note && (
                  <span className="block text-slate-600 dark:text-slate-300">
                    {row.note}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No class projects yet.</Empty>
        )}
      </Card>
      <Card
        title="Portfolio"
        action={
          profile?.live ? (
            <a
              href={`/u/${profile.handle}`}
              target="_blank"
              rel="noopener noreferrer"
              className={smallButton}
            >
              Public profile <ExternalLink size={12} aria-hidden />
            </a>
          ) : null
        }
      >
        {profile && (
          <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
            Profile <span className="font-bold">/u/{profile.handle}</span>:{' '}
            {profile.live
              ? 'public'
              : !profile.wants_public
                ? 'private'
                : !profile.consent_at
                  ? 'waiting for a parent’s consent'
                  : 'waiting for admin review'}
          </p>
        )}
        {data.portfolio.length ? (
          <ul className="space-y-2 text-sm">
            {data.portfolio.map((row) => (
              <li key={row.id} className="flex justify-between gap-3">
                <span>
                  <span className="font-bold">{row.title}</span>{' '}
                  <LinkOut href={row.link} label="Open" />
                </span>
                <Pill tone={quiet}>
                  {row.is_public ? REVIEW_TEXT[row.review_status] : 'Private'}
                </Pill>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Nothing in the portfolio yet.</Empty>
        )}
      </Card>
      <Card title="Certificates and results">
        {data.certificates.length ? (
          <ul className="space-y-2 text-sm">
            {data.certificates.map((row) => (
              <li key={row.id} className="flex justify-between gap-3">
                <span>
                  <span className="font-bold">
                    {row.title ?? row.course ?? 'Result'}
                  </span>
                  {row.slug && (
                    <>
                      {' '}
                      <a
                        href={`/results/${encodeURIComponent(row.slug)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold text-indigo-600 hover:underline dark:text-indigo-300"
                      >
                        View
                      </a>
                    </>
                  )}
                  <span className="block text-xs text-slate-500">
                    {[row.course, day(row.date), row.tutor]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  {row.score !== null && `${row.score}% `}
                  <Pill
                    tone={
                      row.passed
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                        : quiet
                    }
                  >
                    {row.label ?? (row.passed ? 'Passed' : 'Not passed')}
                  </Pill>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>
            No certificates yet. Results are added in Upload results.
          </Empty>
        )}
      </Card>
      <Card title="Badges">
        {data.badges.length ? (
          <ul className="space-y-1 text-sm">
            {data.badges.map((badge) => (
              <li key={badge.id} className="flex justify-between gap-3">
                <span>
                  {badge.icon && <span aria-hidden>{badge.icon} </span>}
                  <span className="font-bold">{badge.name}</span>
                </span>
                <span className="text-xs text-slate-500">
                  {day(badge.awarded_at)}
                  {badge.awarded_by && ` · ${badge.awarded_by}`}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No badges yet.</Empty>
        )}
      </Card>
    </div>
  )
}

// Communication ---------------------------------------------------------------------

type Channel =
  'all' | 'messages' | 'whatsapp' | 'calls' | 'reminders' | 'follow-ups'

export function CommunicationTab({ data }: { data: Student360 }) {
  const [channel, setChannel] = useState<Channel>('all')
  type Item = {
    key: string
    at: string
    channel: Exclude<Channel, 'all'>
    title: string
    text?: string | null
    by?: string | null
  }
  const items: Item[] = [
    ...data.messages.map((row) => ({
      key: `m${row.id}`,
      at: row.at,
      channel: 'messages' as const,
      title: row.outgoing
        ? `Student → ${row.with ?? 'someone'}`
        : `${row.with ?? 'Someone'} → student`,
      text: row.text,
    })),
    ...data.whatsapp.map((row) => ({
      key: `w${row.id}`,
      at: row.at,
      channel: 'whatsapp' as const,
      title: `WhatsApp ${row.direction === 'inbound' ? 'from the family' : 'to the family'} · ${row.status}`,
      text: row.text ?? row.template,
    })),
    ...data.calls.map((row) => ({
      key: `c${row.id}`,
      at: row.at,
      channel: 'calls' as const,
      title: `Call${row.outcome ? `: ${row.outcome.replace(/_/g, ' ')}` : ''}${row.seconds ? ` · ${Math.round(row.seconds / 60)} min` : ''}`,
      text: row.notes,
      by: row.by,
    })),
    ...data.reminders.map((row) => ({
      key: `r${row.id}`,
      at: row.sent_at ?? row.scheduled_for ?? '',
      channel: 'reminders' as const,
      title: `${row.channel} reminder · ${row.status}${row.needs_manual ? ' · needs a manual send' : ''}`,
      text: [
        row.subject ?? row.template,
        row.recipient && `to ${row.recipient}`,
        row.error,
      ]
        .filter(Boolean)
        .join(' · '),
      by: row.created_by ?? 'System',
    })),
    ...data.follow_ups.map((row) => ({
      key: `f${row.id}`,
      at: row.completed_at ?? row.due_at,
      channel: 'follow-ups' as const,
      title: `Follow-up: ${row.title ?? row.type ?? 'task'} · ${row.status}`,
      text: [row.outcome, row.source === 'auto' ? 'automatic' : null]
        .filter(Boolean)
        .join(' · '),
      by: row.owner ?? row.created_by,
    })),
  ]
    .filter((item) => item.at)
    .toSorted((a, b) => b.at.localeCompare(a.at))
  const shown = items.filter(
    (item) => channel === 'all' || item.channel === channel,
  )
  const tabs: { id: Channel; label: string; count: number }[] = [
    { id: 'all', label: 'Everything', count: items.length },
    { id: 'messages', label: 'Messages', count: data.messages.length },
    { id: 'whatsapp', label: 'WhatsApp', count: data.whatsapp.length },
    { id: 'calls', label: 'Calls', count: data.calls.length },
    { id: 'reminders', label: 'Reminders', count: data.reminders.length },
    { id: 'follow-ups', label: 'Follow-ups', count: data.follow_ups.length },
  ]
  return (
    <Card>
      <fieldset className="mb-4 flex flex-wrap gap-1.5">
        <legend className="sr-only">Show</legend>
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={channel === item.id}
            onClick={() => setChannel(item.id)}
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              channel === item.id
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300'
            }`}
          >
            {item.label}{' '}
            <span className="tabular-nums opacity-70">{item.count}</span>
          </button>
        ))}
      </fieldset>
      {shown.length ? (
        <ul className="divide-y divide-slate-100 dark:divide-white/5">
          {shown.map((item) => (
            <li key={item.key} className="py-2.5 text-sm">
              <p className="font-bold">{item.title}</p>
              {item.text && (
                <p className="break-words whitespace-pre-line text-slate-600 dark:text-slate-300">
                  {item.text}
                </p>
              )}
              <p className="text-xs text-slate-500">
                {dayTime(item.at)}
                {item.by && ` · ${item.by}`}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Nothing here.</Empty>
      )}
    </Card>
  )
}
