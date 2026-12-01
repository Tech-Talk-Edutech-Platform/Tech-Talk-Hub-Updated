import { useEffect } from 'react'
import { serverFetch, ServerApiError } from '../../lib/serverApi'

const EVERY_MS = 2 * 60_000

/**
 * While an admin or sales dashboard is open and visible, asks the server to
 * send due messages every 2 minutes. It's a backup for the minute-by-minute
 * scheduler (pg_cron → /api/cron/reminders); the server ignores calls closer
 * than 20 seconds apart, so many open tabs cost nothing extra. Stops quietly
 * if the server doesn't have the route yet.
 */
export function useEngineHeartbeat(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return undefined
    let stopped = false
    const beat = () => {
      if (stopped || document.visibilityState !== 'visible') return
      serverFetch('/api/notifications/run', { method: 'POST' }).catch(
        (error: unknown) => {
          if (
            error instanceof ServerApiError &&
            (error.status === 404 ||
              error.status === 401 ||
              error.status === 403)
          ) {
            stopped = true
          }
        },
      )
    }
    const first = window.setTimeout(beat, 15_000)
    const timer = window.setInterval(beat, EVERY_MS)
    return () => {
      stopped = true
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [enabled])
}
