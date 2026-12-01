import { useEffect, useId, useRef, useState } from 'react'
import { Bell, BellRing, CalendarDays } from 'lucide-react'
import { Link } from 'react-router-dom'

import { useNow } from '../../hooks/useNow'
import {
  desktopAlertsSupported,
  type NotificationCenter,
} from './useNotificationCenter'

function ago(iso: string, now: number): string {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60_000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return new Date(iso).toLocaleDateString([], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}

/** The bell and its list. Opening it marks what's shown as read. */
export function NotificationBell({
  center,
  align,
  scheduleHref,
}: {
  center: NotificationCenter
  /** Which edge of the bell the list lines up with. */
  align: 'left' | 'right'
  /** "Open my schedule", for people whose notifications are about it. */
  scheduleHref?: string
}) {
  const panelId = useId()
  const now = useNow(60_000)
  const [open, setOpen] = useState(false)
  // Unread when the list opened: they keep their dot while it's open.
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set())
  const [permission, setPermission] = useState(() =>
    desktopAlertsSupported() ? Notification.permission : 'denied',
  )
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return undefined
    const onPointer = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node) || !box.current?.contains(target)) {
        setOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        button.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const toggle = () => {
    if (open) {
      setOpen(false)
      return
    }
    const unread = center.items.filter((item) => !item.read).map((i) => i.id)
    setFresh(new Set(unread))
    if (unread.length > 0) center.markRead(unread)
    setOpen(true)
  }

  const turnOnAlerts = () => {
    void Notification.requestPermission().then(setPermission)
  }

  const count = center.unread
  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={
          count > 0 ? `Notifications, ${count} unread` : 'Notifications'
        }
        className="relative grid size-11 shrink-0 place-items-center rounded-xl hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-purple-500 dark:hover:bg-white/10"
      >
        {count > 0 ? (
          <BellRing size={18} aria-hidden="true" />
        ) : (
          <Bell size={18} aria-hidden="true" />
        )}
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 grid min-w-4 place-items-center rounded-full bg-rose-600 px-1 text-[10px] leading-4 font-black text-white tabular-nums"
          >
            {count > 9 ? '9+' : count}
          </span>
        )}
      </button>

      {open && (
        <section
          id={panelId}
          aria-label="Notifications"
          className={`absolute top-12 z-50 w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xl dark:border-white/10 dark:bg-slate-900 dark:text-white ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-white/10">
            <h2 className="text-sm font-extrabold">Notifications</h2>
            {center.items.some((item) => !item.read) && (
              <button
                type="button"
                onClick={() => center.markRead(null)}
                className="rounded-lg px-2 py-1 text-xs font-bold text-purple-700 hover:bg-purple-50 dark:text-purple-300 dark:hover:bg-white/10"
              >
                Mark all read
              </button>
            )}
          </header>

          {permission === 'default' && (
            <div className="flex items-center gap-2 border-b border-slate-100 bg-purple-50/70 px-4 py-2.5 text-xs dark:border-white/10 dark:bg-purple-500/10">
              <span className="min-w-0 flex-1 font-semibold text-slate-700 dark:text-slate-200">
                Get a desktop alert when something new comes in, like a booking.
              </span>
              <button
                type="button"
                onClick={turnOnAlerts}
                className="shrink-0 rounded-lg bg-purple-600 px-2.5 py-1.5 font-extrabold text-white hover:bg-purple-700"
              >
                Turn on
              </button>
            </div>
          )}

          <div className="max-h-[min(24rem,60dvh)] overflow-y-auto overscroll-contain">
            {center.error ? (
              <p className="px-4 py-6 text-sm font-semibold text-rose-600">
                {center.error.message || 'Couldn’t load notifications.'}
              </p>
            ) : center.loading ? (
              <p className="px-4 py-6 text-sm text-slate-500">Loading…</p>
            ) : center.items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-slate-500">
                Nothing yet. New bookings and class changes show up here.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-white/10">
                {center.items.map((item) => {
                  const isNew = fresh.has(item.id) || !item.read
                  return (
                    <li key={item.id} className="flex gap-3 px-4 py-3">
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 size-2 shrink-0 rounded-full ${
                          isNew ? 'bg-rose-500' : 'bg-transparent'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm leading-5 ${
                            isNew
                              ? 'font-bold'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {isNew && <span className="sr-only">New: </span>}
                          {item.message}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {item.created_at ? ago(item.created_at, now) : ''}
                        </p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          {scheduleHref && (
            <footer className="border-t border-slate-100 px-4 py-2.5 dark:border-white/10">
              <Link
                to={scheduleHref}
                onClick={() => setOpen(false)}
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-purple-700 hover:underline dark:text-purple-300"
              >
                <CalendarDays size={14} aria-hidden="true" /> Open my schedule
              </Link>
            </footer>
          )}
        </section>
      )}
    </div>
  )
}
