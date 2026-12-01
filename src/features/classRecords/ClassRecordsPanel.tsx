import { useMemo, useState } from 'react'
import { Download, History, Search } from 'lucide-react'
import { EmptyState } from '../../components/ui/EmptyState'
import { oneOf } from '../../lib/oneOf'
import {
  STATUS_LABEL,
  STATUS_TONE,
  TYPE_LABEL,
  toRecordStatus,
  useClassRecords,
  type ClassRecord,
  type RecordStatus,
} from './api'

/**
 * Class records under the schedule: pull up cancelled, rescheduled, held
 * and not-held classes (trial, regular or make-up) for any period, and
 * download them as a spreadsheet. Admins see every tutor; tutors their own.
 */

const RANGES = ['7', '30', 'month', 'last-month', 'next-30', 'custom'] as const
type Range = (typeof RANGES)[number]
const CLASS_TYPES = ['all', 'trial', 'regular', 'makeup'] as const
type StatusFilter = 'all' | RecordStatus | 'rescheduled'

const DAY = 86_400_000

function rangeDates(
  range: Range,
  customFrom: string,
  customTo: string,
): [Date, Date] {
  const now = new Date()
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  )
  const today = startOfToday.getTime()
  const ranges: Record<Range, () => [Date, Date]> = {
    '7': () => [new Date(today - 7 * DAY), new Date(today + DAY)],
    '30': () => [new Date(today - 30 * DAY), new Date(today + DAY)],
    month: () => [
      new Date(now.getFullYear(), now.getMonth(), 1),
      new Date(now.getFullYear(), now.getMonth() + 1, 1),
    ],
    'last-month': () => [
      new Date(now.getFullYear(), now.getMonth() - 1, 1),
      new Date(now.getFullYear(), now.getMonth(), 1),
    ],
    'next-30': () => [startOfToday, new Date(today + 31 * DAY)],
    custom: () => [
      customFrom
        ? new Date(`${customFrom}T00:00:00`)
        : new Date(today - 30 * DAY),
      customTo
        ? new Date(new Date(`${customTo}T00:00:00`).getTime() + DAY)
        : new Date(today + DAY),
    ],
  }
  return ranges[range]()
}

const when = (iso: string) =>
  new Date(iso).toLocaleString([], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })

function csvCell(value: string | number | null | undefined) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function downloadCsv(records: ClassRecord[]) {
  const header = [
    'Start',
    'End',
    'Class',
    'Student',
    'Type',
    'Tutor',
    'Status',
    'Times moved',
    'Originally',
    'Cancelled at',
    'Reason / outcome',
  ]
  const rows = records.map((record) => [
    record.start_time,
    record.end_time,
    record.title,
    record.student_name,
    TYPE_LABEL[record.class_type ?? ''] ?? record.class_type,
    record.tutor_name,
    STATUS_LABEL[toRecordStatus(record.status)],
    record.reschedule_count,
    record.reschedule_count > 0 ? record.first_start : '',
    record.cancelled_at,
    record.cancel_reason ?? record.outcome,
  ])
  const csv = [header, ...rows]
    .map((row) => row.map(csvCell).join(','))
    .join('\n')
  const url = URL.createObjectURL(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = `class-records-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

export function ClassRecordsPanel({ showTutor }: { showTutor: boolean }) {
  const [range, setRange] = useState<Range>('30')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [type, setType] = useState<(typeof CLASS_TYPES)[number]>('all')
  const [tutor, setTutor] = useState('all')
  const [search, setSearch] = useState('')
  const [from, to] = useMemo(
    () => rangeDates(range, customFrom, customTo),
    [range, customFrom, customTo],
  )
  const records = useClassRecords(from, to)
  const all = useMemo(() => records.data ?? [], [records.data])

  const tutors = useMemo(
    () =>
      [
        ...new Map(
          all.flatMap((r) =>
            r.tutor_id ? [[r.tutor_id, r.tutor_name ?? 'Tutor'] as const] : [],
          ),
        ).entries(),
      ].toSorted((a, b) => a[1].localeCompare(b[1])),
    [all],
  )
  const counts = useMemo(() => {
    const result: Record<StatusFilter, number> = {
      all: all.length,
      held: 0,
      not_held: 0,
      cancelled: 0,
      live: 0,
      upcoming: 0,
      rescheduled: 0,
    }
    for (const record of all) {
      result[toRecordStatus(record.status)] += 1
      if (record.reschedule_count > 0) result.rescheduled += 1
    }
    return result
  }, [all])

  const shown = all.filter((record) => {
    if (
      status === 'rescheduled'
        ? record.reschedule_count === 0
        : status !== 'all' && record.status !== status
    )
      return false
    if (type !== 'all' && record.class_type !== type) return false
    if (tutor !== 'all' && record.tutor_id !== tutor) return false
    if (search.trim()) {
      const needle = search.trim().toLowerCase()
      if (
        ![record.title, record.student_name, record.tutor_name].some((value) =>
          value?.toLowerCase().includes(needle),
        )
      )
        return false
    }
    return true
  })

  const chip = (value: StatusFilter, label: string) => (
    <button
      key={value}
      type="button"
      aria-pressed={status === value}
      onClick={() => setStatus(value)}
      className={`rounded-full px-3 py-1.5 text-xs font-extrabold transition-colors ${
        status === value
          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-300'
      }`}
    >
      {label} <span className="opacity-60">{counts[value]}</span>
    </button>
  )
  const selectClass =
    'rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-slate-800'

  return (
    <section
      aria-labelledby="class-records-heading"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs md:p-5 dark:border-white/10 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="class-records-heading"
          className="flex items-center gap-2 text-base font-black text-slate-900 dark:text-white"
        >
          <History size={18} className="text-indigo-500" aria-hidden /> Class
          records
        </h2>
        <button
          type="button"
          disabled={shown.length === 0}
          onClick={() => downloadCsv(shown)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
        >
          <Download size={14} aria-hidden /> Download CSV
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <select
          aria-label="Period"
          value={range}
          onChange={(event) =>
            setRange(oneOf(event.target.value, RANGES, '30'))
          }
          className={selectClass}
        >
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="month">This month</option>
          <option value="last-month">Last month</option>
          <option value="next-30">Next 30 days</option>
          <option value="custom">Custom dates…</option>
        </select>
        {range === 'custom' && (
          <>
            <input
              aria-label="From"
              type="date"
              value={customFrom}
              onChange={(event) => setCustomFrom(event.target.value)}
              className={selectClass}
            />
            <input
              aria-label="To"
              type="date"
              value={customTo}
              onChange={(event) => setCustomTo(event.target.value)}
              className={selectClass}
            />
          </>
        )}
        <select
          aria-label="Class type"
          value={type}
          onChange={(event) =>
            setType(oneOf(event.target.value, CLASS_TYPES, 'all'))
          }
          className={selectClass}
        >
          <option value="all">All types</option>
          <option value="trial">Trial</option>
          <option value="regular">Regular</option>
          <option value="makeup">Make-up</option>
        </select>
        {showTutor && (
          <select
            aria-label="Tutor"
            value={tutor}
            onChange={(event) => setTutor(event.target.value)}
            className={selectClass}
          >
            <option value="all">All tutors</option>
            {tutors.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        <label className="relative min-w-48 flex-1">
          <span className="sr-only">Search classes</span>
          <Search
            size={14}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Student, class or tutor"
            className={`${selectClass} w-full pl-8`}
          />
        </label>
      </div>
      <fieldset className="mt-3 flex flex-wrap gap-1.5">
        <legend className="sr-only">Filter by what happened</legend>
        {chip('all', 'All')}
        {chip('held', 'Held')}
        {chip('not_held', 'Not held')}
        {chip('cancelled', 'Cancelled')}
        {chip('rescheduled', 'Rescheduled')}
        {chip('live', 'Live')}
        {chip('upcoming', 'Upcoming')}
      </fieldset>

      <div className="mt-4">
        {records.isPending ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Loading class records…
          </p>
        ) : records.isError ? (
          <p
            role="alert"
            className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-200"
          >
            {records.error instanceof Error
              ? records.error.message
              : 'Couldn’t load class records.'}
          </p>
        ) : shown.length === 0 ? (
          <EmptyState
            size="sm"
            title="No classes match"
            description="Try another period or filter."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold tracking-wide text-slate-500 uppercase dark:border-white/10">
                  <th className="py-2 pr-3">When</th>
                  <th className="py-2 pr-3">Class</th>
                  <th className="py-2 pr-3">Type</th>
                  {showTutor && <th className="py-2 pr-3">Tutor</th>}
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Details</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((record) => {
                  const recordStatus = toRecordStatus(record.status)
                  return (
                    <tr
                      key={record.record_key}
                      className="border-b border-slate-100 align-top last:border-0 dark:border-white/5"
                    >
                      <td className="py-2.5 pr-3 whitespace-nowrap text-slate-700 dark:text-slate-200">
                        {when(record.start_time)}
                      </td>
                      <td className="py-2.5 pr-3">
                        <p className="font-bold text-slate-900 dark:text-white">
                          {record.student_name ?? record.title ?? 'Class'}
                        </p>
                        {record.student_name &&
                          record.title &&
                          record.title !== record.student_name && (
                            <p className="text-xs text-slate-500">
                              {record.title}
                            </p>
                          )}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                        {TYPE_LABEL[record.class_type ?? ''] ?? '—'}
                      </td>
                      {showTutor && (
                        <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                          {record.tutor_name ?? '—'}
                        </td>
                      )}
                      <td className="py-2.5 pr-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-extrabold ${STATUS_TONE[recordStatus] ?? STATUS_TONE.upcoming}`}
                        >
                          {STATUS_LABEL[recordStatus] ?? record.status}
                        </span>
                        {record.reschedule_count > 0 && (
                          <span className="ml-1 inline-flex rounded-full bg-violet-50 px-2 py-0.5 text-xs font-extrabold text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
                            Moved {record.reschedule_count}×
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 text-xs leading-5 text-slate-500">
                        {record.reschedule_count > 0 && record.first_start && (
                          <p>Originally {when(record.first_start)}</p>
                        )}
                        {record.cancelled_at && (
                          <p>Cancelled {when(record.cancelled_at)}</p>
                        )}
                        {(record.cancel_reason ?? record.outcome) && (
                          <p>{record.cancel_reason ?? record.outcome}</p>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
