import { useId, useState } from 'react'
import { ChevronDown, Repeat } from 'lucide-react'
import { Modal } from '../../components/ui/Modal'
import { useNow } from '../../hooks/useNow'
import { supabase } from '../../supabase'
import {
  MAX_SLOTS,
  parseSeriesResult,
  seriesStarts,
  type SeriesResult,
  type SkipReason,
} from './series'

/**
 * "Create available slots": one 60-minute slot, or many at once by
 * repeating it on chosen weekdays until an end date. The database checks
 * each slot (15-minute break around booked time, no overlaps) and skips the
 * ones that clash, saying why.
 *
 * Times are the tutor's own clock (this browser's time zone).
 */

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]
const SLOT_MINUTES = 60
/** Start times offered, every 15 minutes within the calendar's hours. */
const START_TIMES = Array.from({ length: (20 - 7) * 4 + 1 }, (_, index) => {
  const minutes = 7 * 60 + index * 15
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
})

const SKIP_TEXT: Record<SkipReason, string> = {
  past: 'already in the past',
  too_far: 'more than a year ahead',
  conflict: 'clashes with another slot or class (15-minute break)',
}

const dateValue = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

const timeValue = (date: Date) => {
  const rounded =
    Math.round((date.getHours() * 60 + date.getMinutes()) / 15) * 15
  const clamped = Math.min(Math.max(rounded, 7 * 60), 20 * 60)
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`
}

const parseLocal = (day: string, time: string) => {
  const [y, m, d] = day.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  return new Date(y, m - 1, d, hh, mm, 0, 0)
}

const clock = (date: Date) =>
  date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const shortDay = (date: Date) =>
  date.toLocaleDateString([], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })

export function AvailabilitySeriesModal({
  initialStart,
  tutors,
  defaultTutorId,
  onClose,
  onCreated,
}: {
  /** Where the calendar was clicked; defaults to the next hour. */
  initialStart?: Date | null
  /** Admins pick the tutor; tutors create their own (pass null). */
  tutors: { id: string; name: string }[] | null
  defaultTutorId?: string | null
  onClose: () => void
  /** After slots were created; reload the calendar. */
  onCreated: (result: SeriesResult) => void
}) {
  const uid = useId()
  // The dialog opens fresh each time, so its first value is all it needs.
  const [start0] = useState(() => {
    if (initialStart && initialStart.getTime() > Date.now()) return initialStart
    const next = new Date()
    next.setHours(next.getHours() + 1, 0, 0, 0)
    return next
  })
  const now = useNow(30_000)
  const [tutorId, setTutorId] = useState(
    defaultTutorId ?? tutors?.[0]?.id ?? '',
  )
  const [day, setDay] = useState(dateValue(start0))
  const [time, setTime] = useState(timeValue(start0))
  const [repeatOpen, setRepeatOpen] = useState(false)
  const [days, setDays] = useState<number[]>([start0.getDay()])
  const [endDay, setEndDay] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<SeriesResult | null>(null)

  const first = parseLocal(day, time)
  const firstEnd = new Date(first.getTime() + SLOT_MINUTES * 60_000)
  const repeating = repeatOpen && days.length > 0 && Boolean(endDay)
  const starts = seriesStarts(
    first,
    repeating ? days : [],
    repeating ? endDay : null,
  )
  const maxEnd = dateValue(
    new Date(first.getFullYear() + 1, first.getMonth(), first.getDate()),
  )
  const inPast = first.getTime() <= now
  const tooMany = starts.length > MAX_SLOTS
  const selectedDayNames = days
    .toSorted((a, b) => a - b)
    .map((value) => DAY_NAMES[value])

  const summary = inPast
    ? 'Pick a time in the future.'
    : !repeating
      ? `Creates 1 slot: ${shortDay(first)}, ${clock(first)} – ${clock(firstEnd)}.`
      : tooMany
        ? `That’s more than ${MAX_SLOTS} slots. Pick an earlier end date.`
        : starts.length === 0
          ? 'None of the chosen days fall before the end date.'
          : `Creates ${starts.length} slot${starts.length === 1 ? '' : 's'}: every ${selectedDayNames.join(', ')} at ${clock(first)}, ${shortDay(starts[0])} – ${shortDay(starts[starts.length - 1])}.`

  const save = async () => {
    setError(null)
    if (tutors && !tutorId) {
      setError('Pick the tutor.')
      return
    }
    setSaving(true)
    const { data, error: rpcError } = await supabase.rpc(
      'create_tutor_availability_series',
      {
        p_starts: starts.map((start) => start.toISOString()),
        ...(tutors ? { p_tutor_id: tutorId } : {}),
      },
    )
    setSaving(false)
    if (rpcError) {
      setError(rpcError.message)
      return
    }
    const outcome = parseSeriesResult(data)
    onCreated(outcome)
    if (outcome.skipped.length === 0) onClose()
    else setResult(outcome)
  }

  if (result) {
    return (
      <Modal
        size="wide"
        closeLabel="Close"
        title="Slots created"
        onClose={onClose}
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          <strong>{result.created}</strong> slot
          {result.created === 1 ? '' : 's'} created. {result.skipped.length}{' '}
          skipped:
        </p>
        <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5">
          {result.skipped.map((skip) => (
            <li key={skip.start} className="flex justify-between gap-3">
              <span className="font-semibold">
                {shortDay(new Date(skip.start))}, {clock(new Date(skip.start))}
              </span>
              <span className="text-slate-500">
                {SKIP_TEXT[skip.reason] ?? skip.reason}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-extrabold text-white hover:bg-indigo-700"
          >
            Done
          </button>
        </div>
      </Modal>
    )
  }

  const inputClass =
    'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-800'

  return (
    <Modal
      size="wide"
      closeLabel="Close"
      title="Create available slots"
      onClose={onClose}
    >
      <div className="space-y-4">
        {tutors && (
          <label className="block text-sm font-bold text-slate-700 dark:text-slate-200">
            Tutor
            <select
              value={tutorId}
              onChange={(event) => setTutorId(event.target.value)}
              className={inputClass}
            >
              {tutors.map((tutor) => (
                <option key={tutor.id} value={tutor.id}>
                  {tutor.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
          <label className="block text-sm font-bold text-slate-700 dark:text-slate-200">
            Date
            <input
              type="date"
              value={day}
              min={dateValue(new Date(now))}
              onChange={(event) => {
                setDay(event.target.value)
                const next = parseLocal(event.target.value, time)
                if (!Number.isNaN(next.getTime()) && days.length <= 1)
                  setDays([next.getDay()])
              }}
              className={inputClass}
            />
          </label>
          <label className="block text-sm font-bold text-slate-700 dark:text-slate-200">
            Starts at
            <select
              value={time}
              onChange={(event) => setTime(event.target.value)}
              className={inputClass}
            >
              {START_TIMES.map((value) => (
                <option key={value} value={value}>
                  {clock(parseLocal('2026-01-05', value))}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-xs text-slate-500">
          Ends {clock(firstEnd)} · 60 minutes. A 15-minute break before and
          after is kept free.
        </p>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10">
          <button
            type="button"
            aria-expanded={repeatOpen}
            aria-controls={`${uid}-repeat`}
            onClick={() => setRepeatOpen((open) => !open)}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-extrabold text-slate-800 dark:text-slate-100"
          >
            <span className="inline-flex items-center gap-2">
              <Repeat size={15} className="text-indigo-500" aria-hidden /> Set
              repeating event
            </span>
            <ChevronDown
              size={16}
              className={`transition-transform ${repeatOpen ? 'rotate-180' : ''}`}
              aria-hidden
            />
          </button>
          {repeatOpen && (
            <div
              id={`${uid}-repeat`}
              className="space-y-4 border-t border-slate-200 px-4 py-4 dark:border-white/10"
            >
              <fieldset>
                <legend className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  Repeats on
                </legend>
                <div className="mt-2 flex gap-1.5">
                  {DAY_LETTERS.map((letter, index) => {
                    const on = days.includes(index)
                    return (
                      <button
                        key={DAY_NAMES[index]}
                        type="button"
                        aria-pressed={on}
                        aria-label={DAY_NAMES[index]}
                        onClick={() =>
                          setDays((current) =>
                            on
                              ? current.filter((value) => value !== index)
                              : [...current, index],
                          )
                        }
                        className={`size-10 rounded-full text-sm font-extrabold transition-colors ${
                          on
                            ? 'bg-indigo-600 text-white'
                            : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5'
                        }`}
                      >
                        {letter}
                      </button>
                    )
                  })}
                </div>
              </fieldset>
              <label className="block text-sm font-bold text-slate-700 dark:text-slate-200">
                Ends on
                <input
                  type="date"
                  value={endDay}
                  min={day}
                  max={maxEnd}
                  onChange={(event) => setEndDay(event.target.value)}
                  className={inputClass}
                />
              </label>
              <p className="text-xs leading-5 text-slate-500">
                Optional: create many slots at once by picking days and an end
                date. Leave the end date empty to create a single slot.
              </p>
            </div>
          )}
        </div>

        <p
          className={`rounded-xl px-3 py-2.5 text-sm font-semibold ${
            inPast || tooMany || starts.length === 0
              ? 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200'
              : 'bg-indigo-50 text-indigo-900 dark:bg-indigo-500/10 dark:text-indigo-100'
          }`}
          aria-live="polite"
        >
          {summary}
        </p>
        {error && (
          <p role="alert" className="text-sm font-semibold text-rose-600">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold dark:border-white/10"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || inPast || tooMany || starts.length === 0}
            onClick={() => void save()}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-extrabold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving
              ? 'Saving…'
              : starts.length > 1
                ? `Save ${starts.length} slots`
                : 'Save slot'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
