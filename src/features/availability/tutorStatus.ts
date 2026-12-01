import type { Tables } from '../../types/database'
import {
  addDaysToKey,
  clockIn,
  dateKeyIn,
  dateTimeIn,
  zonedTimeToMs,
} from '../../lib/timeZones'

/**
 * A tutor's "unavailable" status, like Slack's: a period they said they can't
 * teach (supabase/migrations/20261201120000_tutor_availability_status.sql).
 * Nobody can book them then, and their open slots are paused.
 */
export type UnavailablePeriod = {
  id: string
  tutorId: string
  startsAt: string
  /** Null: until they turn it back on. */
  endsAt: string | null
  note: string | null
}

export const toPeriod = (
  row: Pick<
    Tables<'tutor_unavailability'>,
    'id' | 'tutor_id' | 'starts_at' | 'ends_at' | 'note'
  >,
): UnavailablePeriod => ({
  id: row.id,
  tutorId: row.tutor_id,
  startsAt: row.starts_at,
  endsAt: row.ends_at,
  note: row.note?.trim() || null,
})

const msOf = (iso: string) => new Date(iso).getTime()

const endMs = (period: UnavailablePeriod) =>
  period.endsAt === null ? Number.POSITIVE_INFINITY : msOf(period.endsAt)

/**
 * The tutor's period covering any moment of [startMs, endMs): the one that
 * runs longest, so "until" reads right. Null when they're available.
 */
export function periodCovering(
  periods: readonly UnavailablePeriod[],
  tutorId: string,
  startMs: number,
  untilMs: number,
): UnavailablePeriod | null {
  let found: UnavailablePeriod | null = null
  for (const period of periods) {
    if (
      period.tutorId === tutorId &&
      msOf(period.startsAt) < untilMs &&
      endMs(period) > startMs &&
      (!found || endMs(period) > endMs(found))
    ) {
      found = period
    }
  }
  return found
}

/** Their status right now. */
export const currentPeriod = (
  periods: readonly UnavailablePeriod[],
  tutorId: string,
  now: number,
) => periodCovering(periods, tutorId, now, now + 1)

/** Periods still to come or still running, soonest first. */
export const upcomingPeriods = (
  periods: readonly UnavailablePeriod[],
  tutorId: string,
  now: number,
) =>
  periods
    .filter((period) => period.tutorId === tutorId && endMs(period) > now)
    .toSorted((a, b) => msOf(a.startsAt) - msOf(b.startsAt))

/** "until 6:00 PM", "until Sat 28 Nov, 10:00 AM", "until you turn it back on". */
export function untilText(
  endsAt: string | null,
  zone: string,
  now: number,
  who: 'you' | 'they' = 'you',
): string {
  if (endsAt === null) {
    return who === 'you'
      ? 'until you turn it back on'
      : 'until they turn it back on'
  }
  const end = msOf(endsAt)
  return dateKeyIn(end, zone) === dateKeyIn(now, zone)
    ? `until ${clockIn(end, zone)}`
    : `until ${dateTimeIn(end, zone)}`
}

/** "Sat 28 Nov, 9:00 AM – 10:00 AM", "Sat 28 Nov, 9:00 AM – Mon 30 Nov, 8:00 AM". */
export function periodText(period: UnavailablePeriod, zone: string): string {
  const start = msOf(period.startsAt)
  if (period.endsAt === null) return `From ${dateTimeIn(start, zone)}, no end`
  const end = msOf(period.endsAt)
  return dateKeyIn(start, zone) === dateKeyIn(end, zone)
    ? `${dateTimeIn(start, zone)} – ${clockIn(end, zone)}`
    : `${dateTimeIn(start, zone)} – ${dateTimeIn(end, zone)}`
}

/** Midnight at the start of the day `days` after today, in `zone`. */
function dayStartAfter(now: number, zone: string, days: number): number {
  return zonedTimeToMs(addDaysToKey(dateKeyIn(now, zone), days), '00:00', zone)
}

export type PresetId = '30m' | '1h' | '4h' | 'today' | 'week' | 'open'

/** Slack's "clear after" choices, as how long they're unavailable. */
export const PRESETS: readonly {
  id: PresetId
  label: string
  /** When it ends; null: until they turn it back on. */
  endsAt: (now: number, zone: string) => number | null
}[] = [
  { id: '30m', label: '30 minutes', endsAt: (now) => now + 30 * 60_000 },
  { id: '1h', label: '1 hour', endsAt: (now) => now + 60 * 60_000 },
  { id: '4h', label: '4 hours', endsAt: (now) => now + 4 * 60 * 60_000 },
  {
    id: 'today',
    label: 'Rest of today',
    endsAt: (now, zone) => dayStartAfter(now, zone, 1),
  },
  {
    id: 'week',
    label: 'Rest of this week',
    endsAt: (now, zone) => {
      // Monday 00:00 next week. getUTCDay of the zoned date: 0 is Sunday.
      const weekday = new Date(`${dateKeyIn(now, zone)}T00:00:00Z`).getUTCDay()
      return dayStartAfter(now, zone, weekday === 0 ? 1 : 8 - weekday)
    },
  },
  {
    id: 'open',
    label: 'Until I turn it back on',
    endsAt: () => null,
  },
]

/** `<input type="datetime-local">` value for `ms`, in the browser's zone. */
export function localInputValue(ms: number): string {
  const date = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000)
  return date.toISOString().slice(0, 16)
}
