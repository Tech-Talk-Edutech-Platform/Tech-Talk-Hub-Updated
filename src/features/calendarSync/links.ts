import { apiUrl } from '../../lib/apiUrl'

/**
 * Calendar links that need no Google sign-in or API keys:
 * - one class: Google's "add event" page with the class filled in;
 * - every class: a private feed (server/routes/calendarFeed.ts) that Google,
 *   Apple and Outlook subscribe to and refresh on their own.
 */

/** "2026-12-09T14:00:00.000Z" → "20261209T140000Z". */
const stamp = (iso: string) =>
  new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, '')

export function googleEventUrl(event: {
  title: string
  start: string
  end: string
  details?: string
  location?: string
}) {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${stamp(event.start)}/${stamp(event.end)}`,
  })
  if (event.details) params.set('details', event.details)
  if (event.location) params.set('location', event.location)
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

/** A site path ("/classroom/abc") or a full URL, as a full URL. */
export function absolute(link: string) {
  if (typeof window === 'undefined') return link
  return new URL(link, window.location.origin).href
}

export type FeedLinks = {
  /** For "copy link" and calendars that want https. */
  https: string
  /** webcal:// opens the calendar app (Apple Calendar, Outlook desktop). */
  webcal: string
  google: string
  outlook: string
}

export function feedLinks(token: string): FeedLinks {
  const https = absolute(apiUrl(`/api/calendar/feed/${token}.ics`))
  const webcal = https.replace(/^https?:/, 'webcal:')
  return {
    https,
    webcal,
    google: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`,
    outlook: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(https)}&name=${encodeURIComponent('Tech Talk Hub classes')}`,
  }
}
