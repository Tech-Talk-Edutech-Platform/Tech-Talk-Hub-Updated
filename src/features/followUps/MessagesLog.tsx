import { useMemo, useState } from 'react'
import { useNow } from '../../hooks/useNow'
import { Mail, MessageCircle, MessageSquare, Bell } from 'lucide-react'
import { toast } from 'react-hot-toast'
import {
  JOB_STATUS_TEXT,
  phoneDigits,
  useFollowUpActions,
  useNotificationJobs,
} from './api'
import { Pill, selectClass, smallButton } from './ui'
import { errorText, fullTime } from './format'

const CHANNEL_ICON: Record<string, typeof Bell | undefined> = {
  whatsapp: MessageCircle,
  email: Mail,
  sms: MessageSquare,
  in_app: Bell,
}
const STATUS_TONE: Record<string, string> = {
  pending:
    'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  sending: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
  sent: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300',
  delivered:
    'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  read: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  failed: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
  cancelled: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300',
}

const label = (value: string | null) =>
  (value ?? '').replaceAll('_', ' ').replaceAll('.', ' · ')

/**
 * Every message the engine sends or is waiting to send, with its delivery
 * status. WhatsApp messages that can't go out automatically yet (no API key,
 * or Meta needs an approved template) wait under "Needs sending by hand".
 */
export function MessagesLog() {
  const [channel, setChannel] = useState('all')
  const [status, setStatus] = useState('all')
  const [days, setDays] = useState(7)
  const [search, setSearch] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  // Rounded to the hour so the query key (and cache) stays put between renders.
  const now = useNow(60 * 60_000)
  const from = useMemo(
    () =>
      new Date(
        Math.floor(now / 3_600_000) * 3_600_000 - days * 86_400_000,
      ).toISOString(),
    [now, days],
  )
  const jobs = useNotificationJobs({ channel, status, from, search })
  const actions = useFollowUpActions()

  const act = (id: string, action: 'cancel' | 'retry' | 'send_now') =>
    actions.mutate(
      { kind: 'job', id, action },
      {
        onSuccess: () =>
          toast.success(
            action === 'cancel' ? 'Message cancelled.' : 'Sending now.',
          ),
        onError: (error) => toast.error(errorText(error)),
      },
    )
  const markSent = (messageId: string) =>
    actions.mutate(
      { kind: 'mark-sent', messageId },
      {
        onSuccess: () => toast.success('Marked as sent.'),
        onError: (error) => toast.error(errorText(error)),
      },
    )

  return (
    <div className="space-y-4 pt-5">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Channel"
          value={channel}
          onChange={(event) => setChannel(event.target.value)}
          className={selectClass}
        >
          <option value="all">All channels</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="email">Email</option>
          <option value="sms">SMS</option>
          <option value="in_app">In-app</option>
        </select>
        <select
          aria-label="Status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className={selectClass}
        >
          <option value="all">All statuses</option>
          <option value="manual">Needs sending by hand</option>
          <option value="pending">Pending</option>
          <option value="sent">Sent</option>
          <option value="delivered">Delivered</option>
          <option value="read">Read</option>
          <option value="failed">Failed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select
          aria-label="Period"
          value={days}
          onChange={(event) => setDays(Number(event.target.value))}
          className={selectClass}
        >
          <option value={1}>Last 24 hours</option>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search name, phone, text…"
          className={`${selectClass} min-w-48 flex-1`}
        />
      </div>
      <p className="text-xs text-slate-500">
        Scheduled messages (reminders before a class) show as Pending until
        their time. Pending messages are cancelled automatically if the class is
        rescheduled or cancelled.
      </p>

      {jobs.error ? (
        <p
          role="alert"
          className="rounded-2xl bg-rose-50 p-4 text-sm font-bold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {jobs.error.message}
        </p>
      ) : jobs.isLoading ? (
        <p className="p-4 text-sm text-slate-500">Loading messages…</p>
      ) : (jobs.data ?? []).length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-white/10">
          No messages for these filters.
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-3xl border border-slate-200 bg-white dark:divide-white/5 dark:border-white/10 dark:bg-slate-900">
          {(jobs.data ?? []).map((job) => {
            const Icon = CHANNEL_ICON[job.channel] ?? Bell
            const manual = job.needs_manual && job.status === 'pending'
            const digits = phoneDigits(job.recipient_phone)
            const isOpen = expanded === job.id
            return (
              <li key={job.id} className="p-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
                  <button
                    type="button"
                    onClick={() => setExpanded(isOpen ? null : job.id)}
                    className="flex min-w-0 flex-1 gap-3 text-left"
                  >
                    <Icon
                      size={18}
                      className="mt-0.5 shrink-0 text-slate-400"
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-slate-900 capitalize dark:text-white">
                          {label(job.template_key ?? job.event)}
                        </span>
                        <Pill
                          tone={STATUS_TONE[job.status] ?? STATUS_TONE.pending}
                        >
                          {JOB_STATUS_TEXT[job.status] ?? job.status}
                        </Pill>
                        {manual && (
                          <Pill tone="bg-orange-50 text-orange-700 dark:bg-orange-500/10 dark:text-orange-300">
                            Send by hand
                          </Pill>
                        )}
                        {job.category === 'marketing' && (
                          <Pill tone="bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300">
                            Marketing
                          </Pill>
                        )}
                      </span>
                      <span className="mt-0.5 block text-sm text-slate-500">
                        To {job.recipient_name ?? 'team'}{' '}
                        {job.recipient_phone ?? job.recipient_email ?? ''} ·{' '}
                        {job.sent_at
                          ? `sent ${fullTime(job.sent_at)}`
                          : `for ${fullTime(job.scheduled_for)}`}
                        {job.sent_via &&
                          ` · via ${job.sent_via.replaceAll('_', ' ')}`}
                        {job.attempts > 0 &&
                          job.status !== 'sent' &&
                          job.status !== 'delivered' &&
                          ` · ${job.attempts} attempt${job.attempts === 1 ? '' : 's'}`}
                      </span>
                      {job.last_error &&
                        job.status !== 'sent' &&
                        job.status !== 'delivered' &&
                        job.status !== 'read' && (
                          <span className="mt-0.5 block text-xs text-rose-600">
                            {job.last_error}
                          </span>
                        )}
                      {job.cancel_reason && (
                        <span className="mt-0.5 block text-xs text-slate-500">
                          Cancelled: {job.cancel_reason}
                        </span>
                      )}
                    </span>
                  </button>
                  <div className="flex flex-wrap gap-1.5">
                    {manual &&
                      job.whatsapp_message_id &&
                      digits &&
                      job.text && (
                        <>
                          <a
                            href={`https://wa.me/${digits}?text=${encodeURIComponent(job.text)}`}
                            target="_blank"
                            rel="noreferrer"
                            className={smallButton}
                          >
                            <MessageCircle size={13} aria-hidden /> Open in
                            WhatsApp
                          </a>
                          <button
                            type="button"
                            disabled={actions.isPending}
                            onClick={() =>
                              job.whatsapp_message_id &&
                              markSent(job.whatsapp_message_id)
                            }
                            className={smallButton}
                          >
                            Mark sent
                          </button>
                        </>
                      )}
                    {job.status === 'pending' && !manual && (
                      <button
                        type="button"
                        disabled={actions.isPending}
                        onClick={() => act(job.id, 'send_now')}
                        className={smallButton}
                      >
                        Send now
                      </button>
                    )}
                    {job.status === 'failed' && (
                      <button
                        type="button"
                        disabled={actions.isPending}
                        onClick={() => act(job.id, 'retry')}
                        className={smallButton}
                      >
                        Retry
                      </button>
                    )}
                    {job.status === 'pending' && (
                      <button
                        type="button"
                        disabled={actions.isPending}
                        onClick={() => act(job.id, 'cancel')}
                        className={`${smallButton} text-rose-600`}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
                {isOpen && (
                  <div className="mt-3 rounded-2xl bg-slate-50 p-3 text-sm whitespace-pre-line text-slate-700 dark:bg-white/5 dark:text-slate-200">
                    {job.subject && (
                      <p className="mb-1 font-extrabold">{job.subject}</p>
                    )}
                    {job.text ??
                      'The text is written from the template when it is sent.'}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
