import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'react-hot-toast'
import {
  CalendarPlus,
  ChevronDown,
  ExternalLink,
  Loader2,
  RotateCcw,
} from 'lucide-react'
import { supabase } from '../../supabase'
import { errorText } from '../followUps/format'
import { smallButton } from '../followUps/ui'
import { CopyButton } from '../showcase/ui'
import { absolute, feedLinks, googleEventUrl } from './links'

const MISSING = new Set(['PGRST202', '42883'])

async function fetchFeed(reset: boolean) {
  const { data, error } = await supabase.rpc('my_calendar_feed', {
    p_reset: reset,
  })
  if (error) {
    if (error.code && MISSING.has(error.code))
      throw new Error('Calendar sync is almost ready. Check back soon.')
    throw new Error(error.message)
  }
  return data
}

const linkButton =
  'inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-extrabold'

/**
 * "Sync to my calendar": every class, kept up to date in Google Calendar,
 * Apple Calendar or Outlook, through a private link. No Google sign-in needed.
 */
export function CalendarSyncCard() {
  const [open, setOpen] = useState(false)
  const client = useQueryClient()
  const feed = useQuery({
    queryKey: ['my-calendar-feed'],
    queryFn: () => fetchFeed(false),
    enabled: open,
    staleTime: Infinity,
    retry: false,
  })
  const reset = useMutation({
    mutationFn: () => fetchFeed(true),
    onSuccess: (token) => {
      client.setQueryData(['my-calendar-feed'], token)
      toast.success(
        'New link made. Calendars using the old link stop updating; add the new one.',
      )
    },
    onError: (error) => toast.error(errorText(error)),
  })
  const links = feed.data ? feedLinks(feed.data) : null

  return (
    <section className="rounded-3xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 p-4 text-left"
      >
        <CalendarPlus
          size={20}
          className="shrink-0 text-indigo-600 dark:text-indigo-300"
          aria-hidden
        />
        <span className="min-w-0 flex-1">
          <span className="block font-black text-slate-900 dark:text-white">
            Sync to my calendar
          </span>
          <span className="block text-sm text-slate-500 dark:text-slate-400">
            See every class in Google Calendar, Apple Calendar or Outlook. New,
            moved and cancelled classes update on their own.
          </span>
        </span>
        <ChevronDown
          size={18}
          className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden
        />
      </button>
      {open && (
        <div className="space-y-3 border-t border-slate-100 p-4 text-sm dark:border-white/5">
          {feed.isPending ? (
            <p className="flex items-center gap-2 text-slate-500">
              <Loader2 size={14} className="animate-spin" aria-hidden /> Making
              your private link…
            </p>
          ) : feed.isError ? (
            <p className="text-rose-600 dark:text-rose-300">
              {errorText(feed.error)}
            </p>
          ) : links ? (
            <>
              <div className="flex flex-wrap gap-2">
                <a
                  href={links.google}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${linkButton} bg-indigo-600 text-white hover:bg-indigo-700`}
                >
                  Add to Google Calendar <ExternalLink size={13} aria-hidden />
                </a>
                <a
                  href={links.webcal}
                  className={`${linkButton} border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5`}
                >
                  Apple Calendar
                </a>
                <a
                  href={links.outlook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${linkButton} border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5`}
                >
                  Outlook <ExternalLink size={13} aria-hidden />
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg bg-slate-100 px-2 py-1.5 text-xs text-slate-600 dark:bg-white/5 dark:text-slate-300">
                  {links.https}
                </code>
                <CopyButton text={links.https} />
                <button
                  type="button"
                  disabled={reset.isPending}
                  onClick={() => {
                    if (
                      window.confirm(
                        'Make a new link? Calendars using the current one stop updating.',
                      )
                    )
                      reset.mutate()
                  }}
                  className={smallButton}
                >
                  <RotateCcw size={13} aria-hidden /> New link
                </button>
              </div>
              <ul className="list-disc space-y-1 pl-5 text-xs text-slate-500 dark:text-slate-400">
                <li>
                  Google: click the button, then “Add”. On a phone, do it once
                  on a computer and it shows in the Google Calendar app.
                </li>
                <li>
                  Google checks for changes every few hours, so a class moved in
                  the last hour may take a while to show. This page is always up
                  to date.
                </li>
                <li>
                  Keep this link private: anyone who has it can see your class
                  times. If it was shared by mistake, make a new link.
                </li>
              </ul>
            </>
          ) : null}
        </div>
      )}
    </section>
  )
}

/** One class, added to Google Calendar by hand (no sign-in, no sync). */
export function AddClassToGoogle({
  title,
  start,
  end,
  joinLink,
  people,
}: {
  title: string
  start: string
  end: string
  joinLink: string | null
  people?: string
}) {
  const join = joinLink ? absolute(joinLink) : null
  const url = googleEventUrl({
    title,
    start,
    end,
    location: join ?? 'Online',
    details: [
      'Tech Talk Hub class',
      people,
      join
        ? `Join: ${join}`
        : 'The join link is on your Tech Talk Hub schedule.',
    ]
      .filter(Boolean)
      .join('\n'),
  })
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={smallButton}
    >
      <CalendarPlus size={13} aria-hidden /> Add to Google Calendar
    </a>
  )
}
