import { useMemo, useState } from 'react'
import { useNow } from '../../hooks/useNow'
import { oneOf } from '../../lib/oneOf'
import {
  AlertTriangle,
  BellRing,
  CalendarCheck2,
  CheckCircle2,
  Plus,
  Search,
  Star,
} from 'lucide-react'
import { Tabs } from '../../components/ui/Tabs'
import {
  FOLLOW_UP_TYPES,
  STATUS_TEXT,
  STATUS_TONE,
  shownStatus,
  typeLabel,
  useFollowUps,
  useFollowUpTutors,
  useSalesStaff,
  type FollowUp,
  type ShownStatus,
} from './api'
import { FollowUpDetails, NewFollowUpDialog } from './FollowUpDialogs'
import { MessagesLog } from './MessagesLog'
import { TemplatesPanel } from './TemplatesPanel'
import { ChannelSetup } from './ChannelSetup'
import { ContactButtons } from './CallControls'
import { Pill, primaryButton, selectClass } from './ui'
import { relativeTime } from './format'

type Tab = 'follow-ups' | 'messages' | 'templates' | 'setup'
const PERIODS = ['today', 'tomorrow', 'week', 'month', 'custom'] as const
type Period = (typeof PERIODS)[number]
type StatusFilter = 'open' | ShownStatus | 'all'

const DAY = 86_400_000

/** Local midnight at the start of `now`'s day. */
function dayStart(now: number): number {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  return start.getTime()
}

function periodRange(
  period: Period,
  customFrom: string,
  customTo: string,
  today: number,
): [Date, Date] {
  if (period === 'custom') {
    const from = customFrom ? new Date(`${customFrom}T00:00`) : new Date(today)
    const to = customTo ? new Date(`${customTo}T00:00`) : from
    return [from, new Date(to.getTime() + DAY)]
  }
  const [before, after] = {
    today: [0, 1],
    tomorrow: [-1, 2],
    week: [7, 7],
    month: [30, 30],
  }[period]
  return [new Date(today - before * DAY), new Date(today + after * DAY)]
}

/**
 * Reminders & Follow-ups, for admins and the sales team. Automatic
 * follow-ups (after trials, missed trials, unpaid invoices, parents replying
 * YES) appear here next to the ones people add; reps see their own families,
 * admins see everyone's.
 */
export default function FollowUpsView({
  userId,
  isAdmin,
}: {
  userId: string
  isAdmin: boolean
}) {
  const [tab, setTab] = useState<Tab>('follow-ups')
  const tabs: { value: Tab; label: string }[] = [
    { value: 'follow-ups', label: 'Follow-ups' },
    { value: 'messages', label: 'Messages' },
    ...(isAdmin ? [{ value: 'templates' as const, label: 'Templates' }] : []),
    { value: 'setup', label: 'Channels & calls' },
  ]
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">
          Reminders & Follow-ups
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Every trial message, reminder and follow-up in one place. Automatic
          ones are created for you; add your own any time.
        </p>
      </header>
      <Tabs
        id="follow-ups"
        label="Reminders and follow-ups"
        tabs={tabs}
        value={tab}
        onChange={setTab}
      >
        {tab === 'follow-ups' && (
          <FollowUpsList userId={userId} isAdmin={isAdmin} />
        )}
        {tab === 'messages' && <MessagesLog />}
        {tab === 'templates' && isAdmin && <TemplatesPanel />}
        {tab === 'setup' && <ChannelSetup userId={userId} />}
      </Tabs>
    </div>
  )
}

function FollowUpsList({
  userId,
  isAdmin,
}: {
  userId: string
  isAdmin: boolean
}) {
  const [period, setPeriod] = useState<Period>('week')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open')
  const [type, setType] = useState('all')
  const [rep, setRep] = useState(isAdmin ? 'all' : userId)
  const [tutor, setTutor] = useState('all')
  const [importantOnly, setImportantOnly] = useState(false)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)

  const now = useNow(30_000)
  const today = dayStart(now)
  const [from, to] = useMemo(
    () => periodRange(period, customFrom, customTo, today),
    [period, customFrom, customTo, today],
  )
  const list = useFollowUps(from, to)
  const staff = useSalesStaff()
  const staffName = (id: string | null) =>
    id
      ? (staff.data?.find((member) => member.id === id)?.full_name ??
        'Team member')
      : 'Unassigned'

  const all = list.data ?? []
  const tutorDirectory = useFollowUpTutors(
    all.flatMap((item) =>
      !item.tutor_id && item.student_user_id ? [item.student_user_id] : [],
    ),
  )
  /** The follow-up's tutor, or the student's assigned tutor. */
  const tutorOf = (item: FollowUp) =>
    item.tutor_id ??
    (item.student_user_id
      ? (tutorDirectory.data?.assigned.get(item.student_user_id) ?? null)
      : null)
  const tutorName = (id: string | null) =>
    id
      ? (tutorDirectory.data?.tutors.find((t) => t.id === id)?.full_name ??
        null)
      : null
  const inWindow = (item: FollowUp) => {
    const at = Date.parse(item.due_at)
    return at >= from.getTime() && at < to.getTime()
  }
  const mine = all
    .filter(
      (item) =>
        rep === 'all' ||
        (rep === 'none' ? !item.marketer_id : item.marketer_id === rep),
    )
    .filter(
      (item) =>
        tutor === 'all' ||
        (tutor === 'none' ? !tutorOf(item) : tutorOf(item) === tutor),
    )

  const endOfToday = today + DAY
  const counts = {
    overdue: mine.filter((item) => shownStatus(item, now) === 'overdue').length,
    today: mine.filter(
      (item) =>
        shownStatus(item, now) !== 'completed' &&
        shownStatus(item, now) !== 'cancelled' &&
        Date.parse(item.due_at) >= now &&
        Date.parse(item.due_at) < endOfToday,
    ).length,
    upcoming: mine.filter(
      (item) =>
        shownStatus(item, now) === 'upcoming' ||
        shownStatus(item, now) === 'rescheduled',
    ).length,
    completed: mine.filter(
      (item) => item.status === 'completed' && inWindow(item),
    ).length,
  }

  const needle = search.trim().toLowerCase()
  const shown = mine
    .filter((item) => {
      const status = shownStatus(item, now)
      if (statusFilter === 'open') {
        // Open ones: overdue always shows; the rest when due in the period.
        if (status === 'overdue') return true
        if (status !== 'upcoming' && status !== 'rescheduled') return false
        return inWindow(item)
      }
      if (!inWindow(item) && status !== 'overdue') return false
      return statusFilter === 'all' || status === statusFilter
    })
    .filter((item) => type === 'all' || item.type === type)
    .filter((item) => !importantOnly || item.important)
    .filter(
      (item) =>
        !needle ||
        [
          item.title,
          item.parent_name,
          item.parent_phone,
          item.student_name,
          item.parent_email,
          tutorName(tutorOf(item)),
        ].some((value) => value?.toLowerCase().includes(needle)),
    )
    .toSorted((a, b) => {
      const overdueFirst =
        Number(shownStatus(b, now) === 'overdue') -
        Number(shownStatus(a, now) === 'overdue')
      return overdueFirst || Date.parse(a.due_at) - Date.parse(b.due_at)
    })

  const selected = all.find((item) => item.id === openId) ?? null
  const chip = (value: StatusFilter, label: string) => (
    <button
      key={value}
      type="button"
      aria-pressed={statusFilter === value}
      onClick={() => setStatusFilter(value)}
      className={`rounded-full px-3 py-1.5 text-xs font-extrabold ${
        statusFilter === value
          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300'
      }`}
    >
      {label}
    </button>
  )

  return (
    <div className="space-y-5 pt-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          icon={AlertTriangle}
          tone="text-rose-600 bg-rose-50 dark:bg-rose-500/10"
          label="Overdue"
          value={counts.overdue}
          onClick={() => setStatusFilter('overdue')}
        />
        <SummaryCard
          icon={BellRing}
          tone="text-amber-600 bg-amber-50 dark:bg-amber-500/10"
          label="Still due today"
          value={counts.today}
          onClick={() => {
            setPeriod('today')
            setStatusFilter('open')
          }}
        />
        <SummaryCard
          icon={CalendarCheck2}
          tone="text-indigo-600 bg-indigo-50 dark:bg-indigo-500/10"
          label="Upcoming (all open)"
          value={counts.upcoming}
          onClick={() => setStatusFilter('upcoming')}
        />
        <SummaryCard
          icon={CheckCircle2}
          tone="text-emerald-600 bg-emerald-50 dark:bg-emerald-500/10"
          label="Completed in period"
          value={counts.completed}
          onClick={() => setStatusFilter('completed')}
        />
      </div>

      <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Period"
            value={period}
            onChange={(event) =>
              setPeriod(oneOf(event.target.value, PERIODS, 'week'))
            }
            className={selectClass}
          >
            <option value="today">Today</option>
            <option value="tomorrow">Tomorrow</option>
            <option value="week">This week (±7 days)</option>
            <option value="month">This month (±30 days)</option>
            <option value="custom">Custom dates</option>
          </select>
          {period === 'custom' && (
            <>
              <input
                type="date"
                aria-label="From"
                value={customFrom}
                onChange={(event) => setCustomFrom(event.target.value)}
                className={selectClass}
              />
              <input
                type="date"
                aria-label="To"
                value={customTo}
                onChange={(event) => setCustomTo(event.target.value)}
                className={selectClass}
              />
            </>
          )}
          <select
            aria-label="Type"
            value={type}
            onChange={(event) => setType(event.target.value)}
            className={selectClass}
          >
            <option value="all">All types</option>
            {FOLLOW_UP_TYPES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {isAdmin && (
            <select
              aria-label="Sales rep"
              value={rep}
              onChange={(event) => setRep(event.target.value)}
              className={selectClass}
            >
              <option value="all">All reps</option>
              <option value="none">Unassigned</option>
              {(staff.data ?? [])
                .filter((member) => member.role === 'marketer')
                .map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.full_name}
                  </option>
                ))}
            </select>
          )}
          <select
            aria-label="Tutor"
            value={tutor}
            onChange={(event) => setTutor(event.target.value)}
            className={selectClass}
          >
            <option value="all">All tutors</option>
            <option value="none">No tutor</option>
            {(tutorDirectory.data?.tutors ?? []).map((member) => (
              <option key={member.id} value={member.id}>
                {member.full_name}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={importantOnly}
              onChange={(event) => setImportantOnly(event.target.checked)}
              className="size-3.5 accent-amber-500"
            />
            Important only
          </label>
          <div className="relative ml-auto min-w-48 flex-1 sm:flex-none">
            <Search
              size={14}
              className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
              aria-hidden
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search parent, child, phone…"
              className={`${selectClass} w-full pl-8`}
            />
          </div>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className={primaryButton}
          >
            <Plus size={15} aria-hidden /> New follow-up
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {chip('open', 'Open')}
          {chip('overdue', 'Overdue')}
          {chip('upcoming', 'Upcoming')}
          {chip('rescheduled', 'Rescheduled')}
          {chip('completed', 'Completed')}
          {chip('cancelled', 'Cancelled')}
          {chip('all', 'All')}
        </div>
      </div>

      {list.error ? (
        <p
          role="alert"
          className="rounded-2xl bg-rose-50 p-4 text-sm font-bold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {list.error.message}
        </p>
      ) : list.isLoading ? (
        <p className="p-4 text-sm text-slate-500">Loading follow-ups…</p>
      ) : shown.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-white/10">
          Nothing here for these filters.{' '}
          {statusFilter === 'open' && 'You are all caught up.'}
        </div>
      ) : (
        <ul className="space-y-2">
          {shown.map((item) => {
            const status = shownStatus(item, now)
            return (
              <li
                key={item.id}
                className={`flex flex-col gap-3 rounded-2xl border bg-white p-4 lg:flex-row lg:items-center dark:bg-slate-900 ${
                  status === 'overdue'
                    ? 'border-rose-200 dark:border-rose-500/30'
                    : 'border-slate-200 dark:border-white/10'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setOpenId(item.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {item.important && (
                      <Star
                        size={14}
                        className="fill-amber-400 text-amber-500"
                        aria-label="Important"
                      />
                    )}
                    <span className="truncate font-extrabold text-slate-900 dark:text-white">
                      {item.title}
                    </span>
                    <Pill tone={STATUS_TONE[status]}>
                      {STATUS_TEXT[status]}
                    </Pill>
                    <Pill tone="bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300">
                      {typeLabel(item.type)}
                    </Pill>
                    {item.source === 'auto' && (
                      <Pill tone="bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
                        Auto
                      </Pill>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {[
                      item.parent_name,
                      item.student_name && `child: ${item.student_name}`,
                      tutorName(tutorOf(item)) &&
                        `tutor: ${tutorName(tutorOf(item))}`,
                      isAdmin && staffName(item.marketer_id),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p
                    className={`mt-0.5 text-xs font-bold ${status === 'overdue' ? 'text-rose-600' : 'text-slate-500'}`}
                  >
                    {status === 'completed' || status === 'cancelled'
                      ? `Was due ${relativeTime(item.due_at, now)}`
                      : `Due ${relativeTime(item.due_at, now)}`}
                    {item.reschedule_count > 0 &&
                      ` · rescheduled ${item.reschedule_count}×`}
                  </p>
                </button>
                <ContactButtons
                  phone={item.parent_phone}
                  name={item.parent_name}
                  followUpId={item.id}
                  leadId={item.lead_id}
                />
              </li>
            )
          })}
        </ul>
      )}

      {creating && (
        <NewFollowUpDialog
          staff={staff.data ?? []}
          isAdmin={isAdmin}
          onClose={() => setCreating(false)}
        />
      )}
      {selected && (
        <FollowUpDetails
          followUp={selected}
          staffName={staffName}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  )
}

function SummaryCard({
  icon: Icon,
  tone,
  label,
  value,
  onClick,
}: {
  icon: typeof Star
  tone: string
  label: string
  value: number
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-slate-300 dark:border-white/10 dark:bg-slate-900"
    >
      <span
        className={`flex size-10 items-center justify-center rounded-xl ${tone}`}
      >
        <Icon size={18} aria-hidden />
      </span>
      <span>
        <span className="block text-2xl font-black text-slate-900 tabular-nums dark:text-white">
          {value}
        </span>
        <span className="text-xs font-bold text-slate-500">{label}</span>
      </span>
    </button>
  )
}
