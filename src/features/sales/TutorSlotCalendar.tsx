import { useMemo, useState } from 'react'
import FullCalendar from '@fullcalendar/react'
import timeGridPlugin from '@fullcalendar/timegrid'
import type { DatesSetArg, EventClickArg, EventInput } from '@fullcalendar/core'
import { CircleSlash } from 'lucide-react'

import { dateKeyIn, sameClock, timeKeyIn, zonePlace } from '../../lib/timeZones'
import { tutorColor } from '../../lib/tutorColors'
import {
  currentPeriod,
  untilText,
  type UnavailablePeriod,
} from '../availability/tutorStatus'
import type { Mentor, TrialSlot, TutorClass } from './types'

/** The latest a slot can be booked before it starts. */
export const NOTICE_MS = 15 * 60_000
/** How far ahead the calendar goes: as far as the open slots are loaded. */
const DAYS_AHEAD = 60
const DAY_MS = 86_400_000
/** Text on a tutor's colour: dark, so it's readable on every one of them. */
const ON_COLOR = '#0f172a'
const FREE_BG = '#f1f5f9'
const FREE_TEXT = '#334155'

const msOf = (iso: string) => new Date(iso).getTime()
const pad = (value: number) => String(value).padStart(2, '0')

/**
 * `ms` as the wall-clock time in `zone`, without an offset: the calendar shows
 * it as is, so it can show any zone's clock (not only this browser's).
 */
const wallClock = (ms: number, zone: string) =>
  `${dateKeyIn(ms, zone)}T${timeKeyIn(ms, zone)}:00`

/** The calendar's own (wall-clock) date, in the same form. */
const wallOf = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:00`

const hourOf = (wall: string) =>
  Number(wall.slice(11, 13)) + Number(wall.slice(14, 16)) / 60

const firstName = (name: string) => name.split(/\s+/)[0] || name

type Booked = {
  id: string
  mentorId: string
  start: string
  end: string
  title: string
}

/**
 * The tutors' calendars, the way the tutors see theirs: an open ("Free")
 * slot is an empty box with the tutor's colour down its side, a booked
 * session is filled in. Only free slots can be clicked, so a trial only goes
 * where a tutor opened time. The cards on top show each tutor's free and
 * booked count for the days shown; picking one shows only their calendar.
 */
export function TutorSlotCalendar({
  mentors,
  slots,
  classes,
  trialTitles,
  periods,
  now,
  familyZone,
  viewerZone,
  focusMs,
  onPick,
}: {
  /** The tutors for the student's program. */
  mentors: readonly Mentor[]
  /** Upcoming sessions: open (`bookingId` null) and booked trials. */
  slots: readonly TrialSlot[]
  /** Every booked session, trials and other classes. */
  classes: readonly TutorClass[]
  /** "Trial: Ruth Wanjiru", by booking id. */
  trialTitles: ReadonlyMap<string, string>
  periods: readonly UnavailablePeriod[]
  now: number
  familyZone: string
  viewerZone: string
  /** Open on this day (the time a website parent asked for, say). */
  focusMs: number | null
  onPick: (slot: TrialSlot) => void
}) {
  const [tutorId, setTutorId] = useState<string | null>(null)
  const [familyClock, setFamilyClock] = useState(false)
  const [range, setRange] = useState<{ start: string; end: string } | null>(
    null,
  )
  const [phone] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(max-width: 639px)').matches,
  )

  const zonesDiffer = !sameClock(now, familyZone, viewerZone)
  const zone = familyClock && zonesDiffer ? familyZone : viewerZone
  // The chosen tutor, while they still teach the program.
  const shown = mentors.some((mentor) => mentor.id === tutorId) ? tutorId : null
  const names = useMemo(
    () => new Map(mentors.map((mentor) => [mentor.id, mentor.name])),
    [mentors],
  )

  const free = useMemo(
    () =>
      slots
        .filter(
          (slot) =>
            !slot.bookingId &&
            names.has(slot.mentorId) &&
            msOf(slot.start) > now + NOTICE_MS,
        )
        .toSorted((a, b) => msOf(a.start) - msOf(b.start)),
    [slots, names, now],
  )
  const freeById = useMemo(
    () => new Map(free.map((slot) => [slot.id, slot])),
    [free],
  )

  // Booked trials, then the tutors' other classes (the trials are in both).
  const booked = useMemo(() => {
    const list: Booked[] = []
    const seen = new Set<string>()
    for (const slot of slots) {
      if (!slot.bookingId || !names.has(slot.mentorId)) continue
      seen.add(slot.id)
      list.push({
        id: slot.id,
        mentorId: slot.mentorId,
        start: slot.start,
        end: slot.end,
        title: trialTitles.get(slot.bookingId) ?? 'Trial',
      })
    }
    for (const item of classes) {
      if (seen.has(item.id) || !names.has(item.mentorId)) continue
      list.push(item)
    }
    return list
  }, [slots, classes, names, trialTitles])

  const events = useMemo<EventInput[]>(() => {
    const visible = (mentorId: string) => shown === null || mentorId === shown
    return [
      ...free
        .filter((slot) => visible(slot.mentorId))
        .map((slot) => {
          const color = tutorColor(slot.mentorId)
          return {
            id: slot.id,
            title: `Free - ${names.get(slot.mentorId) ?? 'Tutor'}`,
            start: wallClock(msOf(slot.start), zone),
            end: wallClock(msOf(slot.end), zone),
            backgroundColor: FREE_BG,
            borderColor: color,
            textColor: FREE_TEXT,
            classNames: ['tt-free-slot'],
            interactive: true,
          }
        }),
      ...booked
        .filter((item) => visible(item.mentorId))
        .map((item) => {
          const color = tutorColor(item.mentorId)
          return {
            id: `booked-${item.id}`,
            title: shown
              ? item.title
              : `${item.title} · ${firstName(names.get(item.mentorId) ?? '')}`,
            start: wallClock(msOf(item.start), zone),
            end: wallClock(msOf(item.end), zone),
            backgroundColor: color,
            borderColor: color,
            textColor: ON_COLOR,
            classNames: ['tt-booked-slot'],
            interactive: false,
          }
        }),
      // The chosen tutor's unavailable time, shaded (their slots are paused).
      ...periods
        .filter((period) => shown !== null && period.tutorId === shown)
        .map((period) => ({
          id: `away-${period.id}`,
          start: wallClock(Math.max(msOf(period.startsAt), now), zone),
          end: wallClock(
            period.endsAt
              ? msOf(period.endsAt)
              : now + (DAYS_AHEAD + 1) * DAY_MS,
            zone,
          ),
          display: 'background',
          backgroundColor: '#94a3b8',
        })),
    ]
  }, [free, booked, periods, shown, names, zone, now])

  // Free and booked for the days shown, per tutor.
  const counts = useMemo(() => {
    const result = new Map<string, { free: number; booked: number }>()
    const inRange = (iso: string) => {
      if (!range) return false
      const wall = wallClock(msOf(iso), zone)
      return wall >= range.start && wall < range.end
    }
    const bump = (mentorId: string, key: 'free' | 'booked') => {
      const count = result.get(mentorId) ?? { free: 0, booked: 0 }
      count[key] += 1
      result.set(mentorId, count)
    }
    for (const slot of free)
      if (inRange(slot.start)) bump(slot.mentorId, 'free')
    for (const item of booked) {
      if (inRange(item.start)) bump(item.mentorId, 'booked')
    }
    return result
  }, [free, booked, range, zone])

  const freeShown = [...counts.entries()]
    .filter(([mentorId]) => shown === null || mentorId === shown)
    .reduce((sum, [, count]) => sum + count.free, 0)

  // Start early or end late enough for every session in the calendar.
  const { slotMin, slotMax } = useMemo(() => {
    let min = 7
    let max = 21
    for (const event of events) {
      if (typeof event.start !== 'string' || typeof event.end !== 'string') {
        continue
      }
      if (event.display === 'background') continue
      min = Math.min(min, Math.floor(hourOf(event.start)))
      const crossesMidnight =
        event.end.slice(0, 10) !== event.start.slice(0, 10)
      max = Math.max(max, crossesMidnight ? 24 : Math.ceil(hourOf(event.end)))
    }
    return { slotMin: `${pad(min)}:00:00`, slotMax: `${pad(max)}:00:00` }
  }, [events])

  const onEventClick = (info: EventClickArg) => {
    info.jsEvent.preventDefault()
    const slot = freeById.get(info.event.id)
    if (slot) onPick(slot)
  }

  const onDatesSet = (info: DatesSetArg) => {
    const next = { start: wallOf(info.start), end: wallOf(info.end) }
    setRange((current) =>
      current?.start === next.start && current.end === next.end
        ? current
        : next,
    )
  }

  const shownName = shown ? (names.get(shown) ?? 'this tutor') : null

  return (
    <div className="mt-5">
      {mentors.length > 0 && (
        <>
          <p className="mb-2 text-xs font-bold text-slate-500 dark:text-slate-400">
            Tutors · tap one to see only their calendar. Counts are for the days
            shown.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {mentors.map((mentor) => {
              const count = counts.get(mentor.id) ?? { free: 0, booked: 0 }
              const away = currentPeriod(periods, mentor.id, now)
              const active = shown === mentor.id
              return (
                <button
                  key={mentor.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTutorId(active ? null : mentor.id)}
                  style={{
                    backgroundColor: tutorColor(mentor.id),
                    color: ON_COLOR,
                  }}
                  className={`rounded-xl p-3 text-left shadow-sm transition-[opacity,box-shadow,scale] duration-150 active:scale-[0.98] ${
                    active
                      ? 'ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-900'
                      : shown
                        ? 'opacity-55 hover:opacity-80'
                        : 'hover:shadow-md'
                  }`}
                >
                  <span className="block truncate font-bold">
                    {mentor.name}
                  </span>
                  <span className="block text-xs font-semibold tabular-nums">
                    Free: {count.free} | Booked: {count.booked}
                  </span>
                  {away && (
                    <span className="mt-1 flex items-center gap-1 text-xs font-bold">
                      <CircleSlash size={12} aria-hidden />
                      Unavailable{' '}
                      {untilText(away.endsAt, viewerZone, now, 'they')}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="h-3.5 w-5 rounded-sm border-l-4 border-l-emerald-500 bg-slate-100 dark:bg-slate-800"
            />
            Free slot: click to book
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-3.5 w-5 rounded-sm bg-emerald-500" />
            Booked
          </span>
          {shown && (
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className="h-3.5 w-5 rounded-sm bg-slate-400/40"
              />
              Unavailable
            </span>
          )}
        </div>
        {zonesDiffer && (
          <fieldset className="inline-flex min-w-0 rounded-xl border border-slate-200 bg-white p-1 text-xs font-extrabold dark:border-white/10 dark:bg-slate-950">
            <legend className="sr-only">Show the calendar in</legend>
            {[
              { family: false, label: `Your time · ${zonePlace(viewerZone)}` },
              {
                family: true,
                label: `Family’s time · ${zonePlace(familyZone)}`,
              },
            ].map((option) => (
              <button
                key={option.label}
                type="button"
                aria-pressed={familyClock === option.family}
                onClick={() => setFamilyClock(option.family)}
                className={`rounded-lg px-2.5 py-1.5 transition-colors ${
                  familyClock === option.family
                    ? 'bg-violet-900 text-white dark:bg-violet-300 dark:text-slate-950'
                    : 'text-slate-600 hover:text-violet-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {option.label}
              </button>
            ))}
          </fieldset>
        )}
      </div>

      <div className="tt-booking-calendar mt-3 rounded-2xl border border-slate-200 p-2 text-sm sm:p-3 dark:border-white/10">
        <FullCalendar
          plugins={[timeGridPlugin]}
          initialView={phone ? 'timeGridThreeDay' : 'timeGridWeek'}
          initialDate={
            focusMs !== null && focusMs > now
              ? dateKeyIn(focusMs, zone)
              : undefined
          }
          views={{
            timeGridThreeDay: {
              type: 'timeGrid',
              duration: { days: 3 },
              buttonText: '3 days',
            },
          }}
          headerToolbar={{
            left: 'prev,next today',
            center: 'title',
            right: phone
              ? 'timeGridDay,timeGridThreeDay'
              : 'timeGridDay,timeGridWeek',
          }}
          buttonText={{ today: 'Today', day: 'Day', week: 'Week' }}
          validRange={{
            start: dateKeyIn(now, zone),
            end: dateKeyIn(now + (DAYS_AHEAD + 1) * DAY_MS, zone),
          }}
          now={wallClock(now, zone)}
          nowIndicator
          height="auto"
          allDaySlot={false}
          slotEventOverlap={false}
          slotMinTime={slotMin}
          slotMaxTime={slotMax}
          events={events}
          eventClick={onEventClick}
          datesSet={onDatesSet}
          eventTimeFormat={{
            hour: 'numeric',
            minute: '2-digit',
            meridiem: false,
          }}
        />
      </div>

      {range && freeShown === 0 && (
        <p className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
          No free slots
          {shownName ? ` for ${shownName}` : ''} in these days. Try the next
          days{shownName ? ' or another tutor' : ''}, or ask a tutor to open
          slots on their calendar.
        </p>
      )}
    </div>
  )
}
