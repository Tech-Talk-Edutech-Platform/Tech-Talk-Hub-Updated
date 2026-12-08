/**
 * Builds the iCalendar file for a person's class feed (RFC 5545), from what
 * public.calendar_feed_events returns.
 */

export type FeedEvent = {
  id: string
  title: string | null
  classType: string | null
  start: Date
  end: Date
  cancelled: boolean
  meetLink: string | null
  roomCode: string | null
  tutor: string | null
  students: string | null
}

export type Feed = {
  role: 'student' | 'tutor'
  name: string | null
  events: FeedEvent[]
}

const stamp = (date: Date) =>
  date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '')

/** Escapes text for an iCalendar property value. */
const text = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')

/** Lines longer than 75 octets continue on the next line after a space. */
function fold(line: string): string {
  const bytes = new TextEncoder()
  if (bytes.encode(line).length <= 75) return line
  const parts: string[] = []
  let current = ''
  for (const char of line) {
    if (bytes.encode(current + char).length > (parts.length ? 74 : 75)) {
      parts.push(current)
      current = char
    } else {
      current += char
    }
  }
  parts.push(current)
  return parts.join('\r\n ')
}

const isWebUrl = (value: string | null): value is string =>
  Boolean(value && /^https?:\/\/\S+$/i.test(value))

function summary(feed: Feed, event: FeedEvent): string {
  const title =
    event.title && event.title !== 'Free Slot' ? event.title : 'Class'
  const trial = event.classType === 'trial' ? 'Trial: ' : ''
  if (feed.role === 'tutor' && event.students) {
    return `${trial}${title} with ${event.students}`
  }
  if (feed.role === 'student' && event.tutor) {
    return `${trial}${title} with ${event.tutor}`
  }
  return `${trial}${title}`
}

export function calendarFeedFile(
  feed: Feed,
  site: string,
  now = new Date(),
): string {
  const scheduleUrl = `${site}/${feed.role}?view=schedule`
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Tech Talk Hub//Class feed//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${text('Tech Talk Hub classes')}`,
    `X-WR-CALDESC:${text(`Classes for ${feed.name ?? 'you'} from Tech Talk Hub. Changes show up on their own.`)}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ]
  for (const event of feed.events) {
    const joinUrl = event.roomCode
      ? `${site}/classroom/${encodeURIComponent(event.roomCode)}`
      : isWebUrl(event.meetLink)
        ? event.meetLink
        : scheduleUrl
    const description = [
      feed.role === 'tutor' && event.students
        ? `Student: ${event.students}`
        : null,
      feed.role === 'student' && event.tutor ? `Tutor: ${event.tutor}` : null,
      `Join: ${joinUrl}`,
      `Schedule: ${scheduleUrl}`,
    ]
      .filter(Boolean)
      .join('\n')
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.id}@techtalk-hub.com`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${stamp(event.start)}`,
      `DTEND:${stamp(event.end)}`,
      `SUMMARY:${text(summary(feed, event))}`,
      `DESCRIPTION:${text(description)}`,
      `URL:${joinUrl}`,
      `LOCATION:${text(joinUrl)}`,
      `STATUS:${event.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
      'TRANSP:OPAQUE',
    )
    if (!event.cancelled) {
      lines.push(
        'BEGIN:VALARM',
        'TRIGGER:-PT15M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${text(summary(feed, event))}`,
        'END:VALARM',
      )
    }
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR', '')
  return lines.map(fold).join('\r\n')
}

const asString = (value: unknown) =>
  typeof value === 'string' && value ? value : null

/** Reads calendar_feed_events' JSON; null when the token isn't valid. */
export function parseFeed(value: unknown): Feed | null {
  if (typeof value !== 'object' || value === null) return null
  const role = 'role' in value ? value.role : null
  if (role !== 'student' && role !== 'tutor') return null
  const rawEvents = 'events' in value ? value.events : null
  const events: FeedEvent[] = []
  if (Array.isArray(rawEvents)) {
    for (const item of rawEvents) {
      if (typeof item !== 'object' || item === null) continue
      const read = (key: string): unknown =>
        Object.entries(item).find(([name]) => name === key)?.[1]
      const id = asString(read('id'))
      const start = new Date(String(read('start')))
      const end = new Date(String(read('end')))
      if (!id || Number.isNaN(start.getTime())) continue
      events.push({
        id,
        title: asString(read('title')),
        classType: asString(read('class_type')),
        start,
        // No usable end time: an hour, like most classes.
        end: end > start ? end : new Date(start.getTime() + 60 * 60 * 1000),
        cancelled: read('cancelled') === true,
        meetLink: asString(read('meet_link')),
        roomCode: asString(read('room_code')),
        tutor: asString(read('tutor')),
        students: asString(read('students')),
      })
    }
  }
  return {
    role,
    name: 'name' in value ? asString(value.name) : null,
    events,
  }
}
