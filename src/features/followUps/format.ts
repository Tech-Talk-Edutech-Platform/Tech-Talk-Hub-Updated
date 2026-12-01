/** Time and error text for the follow-up and invoice screens. */

const pad = (value: number) => String(value).padStart(2, '0')

/** "in 20 min", "today 4:00 PM", "3 days ago"… */
export function relativeTime(iso: string, now: number): string {
  const at = Date.parse(iso)
  const diff = at - now
  const minutes = Math.round(Math.abs(diff) / 60_000)
  const sameDay = new Date(at).toDateString() === new Date(now).toDateString()
  const clock = new Date(at).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  })
  if (minutes < 1) return 'now'
  if (minutes < 60) return diff > 0 ? `in ${minutes} min` : `${minutes} min ago`
  if (sameDay) return `today ${clock}`
  const days = Math.round(Math.abs(diff) / 86_400_000)
  if (days <= 1) return `${diff > 0 ? 'tomorrow' : 'yesterday'} ${clock}`
  if (days < 7) return diff > 0 ? `in ${days} days` : `${days} days ago`
  return new Date(at).toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export const fullTime = (iso: string) =>
  new Date(iso).toLocaleString([], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })

/** A datetime-local value ("2026-12-03T16:00") for a Date, in this browser's time. */
export function localInputValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** "2026-12-03" for a Date, in this browser's time. */
export function localDayValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Try again.'
