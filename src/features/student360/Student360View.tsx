import { useMemo, useState, type KeyboardEvent } from 'react'
import {
  ArrowLeft,
  Award,
  BookOpenCheck,
  FolderGit2,
  Pencil,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import {
  Pill,
  primaryButton,
  secondaryButton,
  smallButton,
} from '../followUps/ui'
import { NotSetUpError, useStudent360 } from './api'
import {
  bookingSourceText,
  buildTimeline,
  durationSince,
  leadSourceLabel,
  levelLabel,
  summarize,
  type Summary,
  type TimelineGroup,
} from './model'
import { ProgressReportDialog } from './ProgressReportDialog'
import {
  ClassesTab,
  CommunicationTab,
  EnrolmentTab,
  LearningTab,
  PaymentsTab,
  ProjectsTab,
} from './Student360Sections'
import type { ProgressReport, Student360 } from './types'
import { Card, Empty, Row, Stat } from './ui'
import { day, moneyList } from './format'

type TabId =
  | 'overview'
  | 'journey'
  | 'classes'
  | 'enrolment'
  | 'payments'
  | 'learning'
  | 'projects'
  | 'communication'

const TABS: { id: TabId; label: string; full?: boolean }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'journey', label: 'Journey timeline' },
  { id: 'classes', label: 'Classes & attendance' },
  { id: 'enrolment', label: 'Enrolment' },
  { id: 'payments', label: 'Payments & invoices', full: true },
  { id: 'learning', label: 'Learning progress' },
  { id: 'projects', label: 'Projects & certificates' },
  { id: 'communication', label: 'Communication', full: true },
]

/**
 * Student 360: one student's whole story, for admins (everything) and their
 * tutors (the teaching parts). Read from the records that already exist; see
 * supabase/migrations/20261209140000_student_360.sql.
 */
export default function Student360View({
  studentId,
  viewerId,
  onBack,
  backLabel,
}: {
  studentId: string
  viewerId: string
  onBack: () => void
  backLabel: string
}) {
  const query = useStudent360(studentId)
  const [tab, setTab] = useState<TabId>('overview')
  const [editing, setEditing] = useState<ProgressReport | 'new' | null>(null)
  const [now] = useState(() => Date.now())
  const data = query.data
  const summary = useMemo(
    () => (data ? summarize(data, now) : null),
    [data, now],
  )

  const back = (
    <button type="button" onClick={onBack} className={secondaryButton}>
      <ArrowLeft size={16} aria-hidden /> {backLabel}
    </button>
  )

  if (query.isLoading) {
    return (
      <div className="space-y-4">
        {back}
        <p className="text-sm text-slate-500">Loading the student’s record…</p>
      </div>
    )
  }
  if (query.error || !data || !summary) {
    return (
      <div className="space-y-4">
        {back}
        <p
          role="alert"
          className="rounded-2xl bg-rose-50 p-4 text-sm font-bold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {query.error instanceof NotSetUpError
            ? `${query.error.message} Apply migrations 20261209120000 to 20261209140000.`
            : (query.error?.message ?? 'This student wasn’t found.')}
        </p>
      </div>
    )
  }

  const full = data.scope === 'full'
  const tabs = TABS.filter((item) => full || !item.full)
  const name = data.student.full_name ?? 'Student'
  const openReport = () => setEditing('new')

  const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step =
      event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const index = tabs.findIndex((item) => item.id === tab)
    const next = tabs[(index + step + tabs.length) % tabs.length]
    setTab(next.id)
    document.getElementById(`s360-tab-${next.id}`)?.focus()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {back}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void query.refetch()}
            className={secondaryButton}
            aria-label="Refresh"
          >
            <RefreshCw
              size={16}
              aria-hidden
              className={query.isFetching ? 'animate-spin' : ''}
            />
          </button>
          <button type="button" onClick={openReport} className={primaryButton}>
            <Pencil size={16} aria-hidden /> Progress report
          </button>
        </div>
      </div>

      <header className="flex flex-wrap items-center gap-4">
        <Avatar
          name={name}
          src={data.student.avatar_url}
          userRole="student"
          size={64}
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-black tracking-wider text-indigo-600 uppercase dark:text-indigo-300">
            Student 360°
          </p>
          <h1 className="text-2xl font-black break-words text-slate-900 dark:text-white">
            {name}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
            <Pill
              tone={
                data.student.is_active
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                  : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400'
              }
            >
              {data.student.is_active ? 'Active' : 'Inactive'}
            </Pill>
            {data.student.username && <span>@{data.student.username}</span>}
            {data.student.country && <span>{data.student.country}</span>}
            {!full && (
              <span>
                Teaching view: contact and payment details are for admins.
              </span>
            )}
          </div>
        </div>
      </header>

      <OverviewStats data={data} summary={summary} now={now} />

      <div>
        <div
          role="tablist"
          aria-label="Student record sections"
          tabIndex={-1}
          onKeyDown={onTabKey}
          className="mb-5 flex flex-wrap gap-1 rounded-2xl border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-white/5"
        >
          {tabs.map((item) => (
            <button
              key={item.id}
              id={`s360-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              aria-controls="s360-panel"
              tabIndex={tab === item.id ? 0 : -1}
              onClick={() => setTab(item.id)}
              className={`rounded-xl px-3.5 py-2 text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-indigo-500 ${
                tab === item.id
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-white/10'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div
          id="s360-panel"
          role="tabpanel"
          aria-labelledby={`s360-tab-${tab}`}
        >
          {tab === 'overview' && (
            <OverviewTab
              data={data}
              summary={summary}
              onWriteReport={openReport}
            />
          )}
          {tab === 'journey' && <JourneyTab data={data} summary={summary} />}
          {tab === 'classes' && <ClassesTab data={data} summary={summary} />}
          {tab === 'enrolment' && (
            <EnrolmentTab data={data} summary={summary} now={now} />
          )}
          {tab === 'payments' && full && (
            <PaymentsTab data={data} summary={summary} />
          )}
          {tab === 'learning' && (
            <LearningTab
              data={data}
              summary={summary}
              viewerId={viewerId}
              onWrite={openReport}
              onEdit={(report) => setEditing(report)}
            />
          )}
          {tab === 'projects' && <ProjectsTab data={data} />}
          {tab === 'communication' && full && <CommunicationTab data={data} />}
        </div>
      </div>

      {editing && (
        <ProgressReportDialog
          studentId={studentId}
          studentName={name}
          report={editing === 'new' ? null : editing}
          firstReport={data.reports.length === 0}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function OverviewStats({
  data,
  summary,
  now,
}: {
  data: Student360
  summary: Summary
  now: number
}) {
  const full = data.scope === 'full'
  const parent =
    data.student.parent?.name ??
    data.billing?.parent_name ??
    data.leads.find((lead) => lead.parent_name)?.parent_name ??
    null
  const joined = summary.joinedAt ?? data.student.created_at
  const paid = moneyList(summary.totalsByCurrency)
  const owed = moneyList(summary.outstandingByCurrency)
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {full && <Stat label="Parent / guardian" value={parent ?? '—'} />}
      <Stat
        label="Joined"
        value={day(joined)}
        hint={summary.joinedAt ? 'Enrolled' : 'Account created'}
      />
      <Stat label="With us for" value={durationSince(joined, now) ?? '—'} />
      <Stat
        label="Classes completed"
        value={summary.attended}
        hint={
          summary.missed
            ? `${summary.missed} missed`
            : summary.upcoming
              ? `${summary.upcoming} coming up`
              : null
        }
      />
      <Stat
        label="Programme"
        value={data.billing?.programme ?? data.student.course?.title ?? '—'}
      />
      {full && <Stat label="Total paid" value={paid ?? '—'} />}
      {full && (
        <Stat
          label="Outstanding"
          value={owed ?? 'Nothing due'}
          tone={owed ? 'warn' : 'default'}
        />
      )}
      <Stat label="Current tutor" value={data.student.tutor?.name ?? '—'} />
      <Stat
        label="Level"
        value={levelLabel(summary.level) ?? 'No report yet'}
        hint={`${data.xp.toLocaleString()} XP`}
      />
      <Stat
        label="Latest achievement"
        value={summary.achievements[0]?.title ?? '—'}
        hint={summary.achievements[0] ? day(summary.achievements[0].at) : null}
      />
    </div>
  )
}

function OverviewTab({
  data,
  summary,
  onWriteReport,
}: {
  data: Student360
  summary: Summary
  onWriteReport: () => void
}) {
  const full = data.scope === 'full'
  const lead = data.leads[0] ?? null
  const booking = data.bookings[0] ?? null
  const sale = data.sales[0] ?? null
  const latest = summary.latestReport
  const baseline = summary.baseline
  const gained = latest
    ? latest.can_do.filter((item) => !baseline?.can_do.includes(item))
    : []
  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <Card
        className="lg:col-span-3"
        title="Current capabilities"
        action={
          <button type="button" onClick={onWriteReport} className={smallButton}>
            <Pencil size={13} aria-hidden /> Write a report
          </button>
        }
      >
        <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
          What can {data.student.full_name?.split(' ')[0] ?? 'they'} do today
          that they couldn’t when they joined? From tutor reports, lessons and
          assessments, never from attendance alone.
        </p>
        {latest ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl bg-slate-50 p-4 dark:bg-white/5">
              <p className="text-xs font-black tracking-wide text-slate-500 uppercase">
                When they joined
              </p>
              {baseline ? (
                <>
                  <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                    {baseline.summary}
                  </p>
                  {baseline.can_do.length > 0 && (
                    <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm">
                      {baseline.can_do.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-2 text-xs text-slate-500">
                    {levelLabel(baseline.level) ?? 'No level'} ·{' '}
                    {day(baseline.created_at)}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-sm text-slate-500">
                  No starting point was recorded. Tick “This is where they
                  started” on the first report next time.
                </p>
              )}
            </div>
            <div className="rounded-2xl bg-indigo-50 p-4 dark:bg-indigo-500/10">
              <p className="text-xs font-black tracking-wide text-indigo-700 uppercase dark:text-indigo-300">
                Now · {levelLabel(latest.level) ?? 'no level'}
              </p>
              <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                {latest.summary}
              </p>
              {latest.can_do.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm">
                  {latest.can_do.map((item) => (
                    <li key={item} className="flex gap-2">
                      <Sparkles
                        size={14}
                        aria-hidden
                        className={`mt-0.5 shrink-0 ${gained.includes(item) ? 'text-indigo-600' : 'text-slate-400'}`}
                      />
                      <span>
                        {item}
                        {gained.includes(item) && baseline && (
                          <span className="sr-only"> (new since joining)</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-slate-500">
                {latest.tutor ?? 'Tutor'} · {day(latest.created_at)}
              </p>
            </div>
          </div>
        ) : (
          <Empty>
            No progress reports yet. A tutor’s report is what this section is
            built from.
          </Empty>
        )}
        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-slate-200 p-2 dark:border-white/10">
            <BookOpenCheck
              size={16}
              aria-hidden
              className="mx-auto text-indigo-600"
            />
            <dt className="text-xs text-slate-500">Lessons completed</dt>
            <dd className="text-lg font-black">{summary.lessonsDone}</dd>
          </div>
          <div className="rounded-xl border border-slate-200 p-2 dark:border-white/10">
            <Award size={16} aria-hidden className="mx-auto text-indigo-600" />
            <dt className="text-xs text-slate-500">Assessments passed</dt>
            <dd className="text-lg font-black">{summary.assessmentsPassed}</dd>
          </div>
          <div className="rounded-xl border border-slate-200 p-2 dark:border-white/10">
            <FolderGit2
              size={16}
              aria-hidden
              className="mx-auto text-indigo-600"
            />
            <dt className="text-xs text-slate-500">Projects</dt>
            <dd className="text-lg font-black">{summary.projectCount}</dd>
          </div>
        </dl>
        {latest && latest.skills.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {latest.skills.map((skill) => (
              <Pill
                key={skill}
                tone="bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200"
              >
                {skill}
              </Pill>
            ))}
          </div>
        )}
      </Card>

      <div className="space-y-4 lg:col-span-2">
        <Card title="How they joined">
          <dl>
            <Row label="First contact">{day(summary.firstContact)}</Row>
            <Row label="Lead source">
              {lead?.source
                ? `${leadSourceLabel(lead.source)}${leadSourceLabel(lead.source) === lead.source ? '' : ` (${lead.source})`}`
                : booking
                  ? bookingSourceText(booking.source)
                  : null}
            </Row>
            <Row label="Trial booked by">
              {booking
                ? (booking.booked_by ??
                  (booking.source === 'website'
                    ? 'The website (automatic)'
                    : null))
                : null}
            </Row>
            <Row label="Booking">
              {booking ? bookingSourceText(booking.source) : null}
            </Row>
            {full && (
              <Row label="Salesperson">
                {booking?.marketer ?? lead?.marketer ?? sale?.marketer ?? null}
              </Row>
            )}
            <Row label="Trial">
              {booking?.start_time
                ? `${day(booking.start_time)}${booking.tutor ? ` with ${booking.tutor}` : ''}`
                : null}
            </Row>
            {full && (
              <Row label="Enrolled by">
                {sale
                  ? `${sale.marketer ?? sale.recorded_by ?? '—'} · ${day(sale.closed_at)}`
                  : null}
              </Row>
            )}
          </dl>
        </Card>
        <Card title="Tutors who have taught them">
          {summary.tutors.length ? (
            <ul className="space-y-2 text-sm">
              {summary.tutors.map((stint) => (
                <li key={stint.name} className="flex justify-between gap-3">
                  <span className="font-bold">
                    {stint.name}
                    {stint.current && (
                      <span className="ml-1.5 text-xs font-medium text-indigo-600">
                        current
                      </span>
                    )}
                  </span>
                  <span className="text-right text-slate-500">
                    {stint.classes} class{stint.classes === 1 ? '' : 'es'} ·{' '}
                    {day(stint.first)} – {day(stint.last)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No attended classes yet.</Empty>
          )}
        </Card>
      </div>
    </div>
  )
}

const GROUPS: { id: TimelineGroup | 'all'; label: string }[] = [
  { id: 'all', label: 'Everything' },
  { id: 'journey', label: 'Journey' },
  { id: 'classes', label: 'Classes' },
  { id: 'learning', label: 'Learning' },
  { id: 'payments', label: 'Payments' },
  { id: 'reminders', label: 'Reminders' },
]

const GROUP_DOT: Record<TimelineGroup, string> = {
  journey: 'bg-indigo-500',
  classes: 'bg-sky-500',
  learning: 'bg-emerald-500',
  payments: 'bg-amber-500',
  reminders: 'bg-slate-400',
}

function JourneyTab({ data, summary }: { data: Student360; summary: Summary }) {
  const [group, setGroup] = useState<TimelineGroup | 'all'>('all')
  const [newestFirst, setNewestFirst] = useState(false)
  const events = useMemo(() => buildTimeline(data, summary), [data, summary])
  const shown = events.filter(
    (event) => group === 'all' || event.group === group,
  )
  const ordered = newestFirst ? shown.toReversed() : shown
  const groups = GROUPS.filter(
    (item) =>
      item.id === 'all' || events.some((event) => event.group === item.id),
  )
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <fieldset className="flex flex-wrap gap-1.5">
          <legend className="sr-only">Show</legend>
          {groups.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={group === item.id}
              onClick={() => setGroup(item.id)}
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                group === item.id
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </fieldset>
        <button
          type="button"
          onClick={() => setNewestFirst((value) => !value)}
          className={smallButton}
        >
          {newestFirst ? 'Oldest first' : 'Newest first'}
        </button>
      </div>
      {ordered.length === 0 ? (
        <Empty>Nothing recorded here yet.</Empty>
      ) : (
        <ol className="relative space-y-4 border-l border-slate-200 pl-5 dark:border-white/10">
          {ordered.map((event) => (
            <li key={event.key} className="relative">
              <span
                aria-hidden
                className={`absolute top-1.5 -left-[25px] size-2.5 rounded-full ring-4 ring-white dark:ring-slate-900 ${GROUP_DOT[event.group]}`}
              />
              <p className="text-xs text-slate-500 tabular-nums">
                {day(event.at)}
                {event.by && <span> · {event.by}</span>}
              </p>
              <p
                className={`text-sm ${event.highlight ? 'font-black text-slate-900 dark:text-white' : 'font-bold text-slate-700 dark:text-slate-200'}`}
              >
                {event.title}
              </p>
              {event.detail && (
                <p className="text-sm break-words text-slate-500 dark:text-slate-400">
                  {event.detail}
                </p>
              )}
            </li>
          ))}
          {summary.level && (
            <li className="relative">
              <span
                aria-hidden
                className="absolute top-1.5 -left-[25px] size-2.5 rounded-full bg-indigo-600 ring-4 ring-white dark:ring-slate-900"
              />
              <p className="text-xs text-slate-500">Now</p>
              <p className="text-sm font-black">
                {levelLabel(summary.level)} · {data.xp.toLocaleString()} XP
              </p>
            </li>
          )}
        </ol>
      )}
    </Card>
  )
}
