import { useId, useState, type FormEvent } from 'react'
import { CalendarClock, CircleSlash, Loader2, X } from 'lucide-react'
import { toast } from 'react-hot-toast'

import { Modal } from '../../components/ui/Modal'
import { useNow } from '../../hooks/useNow'
import { browserTimeZone, dateTimeIn } from '../../lib/timeZones'
import {
  StatusNotSetUpError,
  useSetAvailable,
  useSetUnavailable,
  useUnavailablePeriods,
} from './api'
import {
  PRESETS,
  currentPeriod,
  localInputValue,
  periodText,
  untilText,
  upcomingPeriods,
  type PresetId,
} from './tutorStatus'

const message = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1)

/** A "how long" choice, pressed or not. */
const chip = (selected: boolean) =>
  `min-h-10 rounded-xl border px-3 text-sm font-bold transition-colors ${
    selected
      ? 'border-indigo-600 bg-indigo-600 text-white'
      : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5'
  }`

/**
 * The tutor's own status, like Slack's: Available, or Unavailable for a
 * while. While they're unavailable nobody can book them (sales, admins, the
 * website, students) and their open slots are paused; when they're back,
 * the slots are bookable again.
 */
export function TutorStatusControl({ tutorId }: { tutorId: string }) {
  const now = useNow(30_000)
  const [zone] = useState(browserTimeZone)
  const [open, setOpen] = useState(false)
  const periods = useUnavailablePeriods(tutorId)
  const setAvailable = useSetAvailable()

  const list = periods.data ?? []
  const current = currentPeriod(list, tutorId, now)
  const next = current ? null : (upcomingPeriods(list, tutorId, now)[0] ?? null)

  const backNow = () =>
    setAvailable.mutate(
      {},
      {
        onSuccess: () =>
          toast.success('You’re available. Your open slots can be booked.'),
        onError: (error) =>
          toast.error(message(error, 'Couldn’t save your status.')),
      },
    )

  return (
    <div className="min-w-0">
      <p className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
        <span
          aria-hidden
          className={`size-2.5 shrink-0 rounded-full ${
            current
              ? 'bg-rose-500'
              : 'bg-emerald-500 shadow-[0_0_0_3px] shadow-emerald-500/20'
          }`}
        />
        {periods.isPending
          ? 'Checking your status…'
          : current
            ? 'Unavailable'
            : 'Available for bookings'}
      </p>
      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
        {current ? (
          <>
            {capitalize(untilText(current.endsAt, zone, now))}
            {current.note && <> · {current.note}</>}. Nobody can book you.
          </>
        ) : next ? (
          <>Unavailable {periodText(next, zone)}.</>
        ) : (
          'Sales and the website can book your free time.'
        )}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {current && (
          <button
            type="button"
            disabled={setAvailable.isPending}
            onClick={backNow}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {setAvailable.isPending && (
              <Loader2 size={12} className="animate-spin" aria-hidden />
            )}
            I’m available now
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={periods.isPending}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-extrabold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
        >
          <CircleSlash size={13} aria-hidden />
          {current ? 'Change' : 'Set unavailable'}
        </button>
      </div>
      {periods.isError && (
        <p className="mt-2 text-xs font-semibold text-rose-600">
          {message(periods.error, 'Couldn’t load your status.')}
        </p>
      )}
      {open && (
        <StatusDialog
          tutorId={tutorId}
          zone={zone}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  )
}

function StatusDialog({
  tutorId,
  zone,
  onClose,
}: {
  tutorId: string
  zone: string
  onClose: () => void
}) {
  const now = useNow(30_000)
  const noteId = useId()
  const fromId = useId()
  const toId = useId()
  const [preset, setPreset] = useState<PresetId | 'custom'>('1h')
  const [from, setFrom] = useState(() => localInputValue(Date.now()))
  const [to, setTo] = useState(() => localInputValue(Date.now() + 3_600_000))
  const [note, setNote] = useState('')
  const periods = useUnavailablePeriods(tutorId)
  const setUnavailable = useSetUnavailable()
  const setAvailable = useSetAvailable()
  const upcoming = upcomingPeriods(periods.data ?? [], tutorId, now)

  // What the choice means, in the tutor's own clock.
  const range = (() => {
    if (preset !== 'custom') {
      const end = PRESETS.find((option) => option.id === preset)?.endsAt(
        now,
        zone,
      )
      return { start: now, end: end ?? null, problem: null }
    }
    const start = new Date(from).getTime()
    const end = new Date(to).getTime()
    if (Number.isNaN(start) || Number.isNaN(end))
      return { start, end, problem: 'Pick a start and an end.' }
    if (end <= start)
      return { start, end, problem: 'The end has to be after the start.' }
    if (end <= now) return { start, end, problem: 'That time has passed.' }
    return { start: Math.max(start, now), end, problem: null }
  })()

  const startsNow = range.start <= now + 60_000
  const summary =
    range.problem ??
    `Nobody can book you ${
      startsNow ? 'from now' : `from ${dateTimeIn(range.start, zone)}`
    } ${untilText(
      range.end === null ? null : new Date(range.end).toISOString(),
      zone,
      now,
    )}. Your open slots then are paused.`

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (range.problem) return
    setUnavailable.mutate(
      {
        startsAt: startsNow ? undefined : new Date(range.start).toISOString(),
        endsAt: range.end === null ? null : new Date(range.end).toISOString(),
        note,
      },
      {
        onSuccess: ({ booked }) => {
          toast.success('Saved. Nobody can book you then.')
          if (booked > 0) {
            toast(
              `You already have ${booked} ${
                booked === 1 ? 'class' : 'classes'
              } booked then. ${
                booked === 1 ? 'It stays' : 'They stay'
              } booked; the admins have been told so they can move ${
                booked === 1 ? 'it' : 'them'
              }.`,
              { icon: '⚠️', duration: 8000 },
            )
          }
          onClose()
        },
        onError: (error) =>
          toast.error(
            error instanceof StatusNotSetUpError
              ? error.message
              : message(error, 'Couldn’t save your status.'),
          ),
      },
    )
  }

  const remove = (periodId: string) =>
    setAvailable.mutate(
      { periodId },
      {
        onSuccess: () => toast.success('Removed.'),
        onError: (error) =>
          toast.error(message(error, 'Couldn’t save your status.')),
      },
    )

  return (
    <Modal
      title="Set yourself unavailable"
      closeLabel="Close availability status"
      size="compact"
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-5">
        <fieldset>
          <legend className="text-sm font-extrabold">For how long?</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {PRESETS.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={preset === option.id}
                onClick={() => setPreset(option.id)}
                className={chip(preset === option.id)}
              >
                {option.label}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={preset === 'custom'}
              onClick={() => setPreset('custom')}
              className={chip(preset === 'custom')}
            >
              <CalendarClock size={14} className="mr-1 inline" aria-hidden />
              Choose dates and times
            </button>
          </div>
        </fieldset>

        {preset === 'custom' && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label htmlFor={fromId} className="text-xs font-bold">
              From
              <input
                id={fromId}
                type="datetime-local"
                value={from}
                min={localInputValue(now)}
                onChange={(event) => setFrom(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold dark:border-white/10 dark:bg-slate-950"
              />
            </label>
            <label htmlFor={toId} className="text-xs font-bold">
              To
              <input
                id={toId}
                type="datetime-local"
                value={to}
                min={from}
                onChange={(event) => setTo(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold dark:border-white/10 dark:bg-slate-950"
              />
            </label>
          </div>
        )}

        <label htmlFor={noteId} className="block text-sm font-extrabold">
          Status{' '}
          <span className="font-semibold text-slate-500">(optional)</span>
          <input
            id={noteId}
            value={note}
            maxLength={100}
            placeholder="e.g. In a workshop"
            onChange={(event) => setNote(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold dark:border-white/10 dark:bg-slate-950"
          />
          <span className="mt-1 block text-xs font-semibold text-slate-500">
            Sales and admins see it when they try to book you.
          </span>
        </label>

        <p
          className={`rounded-xl px-3 py-2 text-sm font-semibold ${
            range.problem
              ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300'
              : 'bg-slate-50 text-slate-700 dark:bg-white/5 dark:text-slate-200'
          }`}
          aria-live="polite"
        >
          {summary}
        </p>

        <button
          type="submit"
          disabled={Boolean(range.problem) || setUnavailable.isPending}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-sm font-extrabold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {setUnavailable.isPending && (
            <Loader2 size={14} className="animate-spin" aria-hidden />
          )}
          Set unavailable
        </button>
      </form>

      {upcoming.length > 0 && (
        <section className="mt-6 border-t border-slate-200 pt-4 dark:border-white/10">
          <h3 className="text-sm font-extrabold">Your unavailable times</h3>
          <ul className="mt-2 space-y-2">
            {upcoming.map((period) => {
              const running = new Date(period.startsAt).getTime() <= now
              return (
                <li
                  key={period.id}
                  className="flex items-start gap-3 rounded-xl bg-slate-50 px-3 py-2 dark:bg-white/5"
                >
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-bold">
                      {running
                        ? `Now ${untilText(period.endsAt, zone, now)}`
                        : periodText(period, zone)}
                    </p>
                    {period.note && (
                      <p className="truncate text-xs text-slate-500">
                        {period.note}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={setAvailable.isPending}
                    onClick={() => remove(period.id)}
                    className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-extrabold text-slate-600 hover:bg-slate-200 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-white/10"
                  >
                    <X size={13} aria-hidden />
                    {running ? 'End now' : 'Remove'}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </Modal>
  )
}
