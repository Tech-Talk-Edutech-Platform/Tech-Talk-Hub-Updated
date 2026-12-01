import { useState } from 'react'
import { useNow } from '../../hooks/useNow'
import { CalendarClock, Check, Star, X } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { Modal } from '../../components/ui/Modal'
import {
  FOLLOW_UP_TYPES,
  STATUS_TEXT,
  STATUS_TONE,
  shownStatus,
  typeLabel,
  useFollowUpActions,
  useFollowUpEvents,
  type FollowUp,
  type StaffMember,
} from './api'
import { ContactButtons } from './CallControls'
import {
  Field,
  inputClass,
  Pill,
  primaryButton,
  secondaryButton,
  selectClass,
} from './ui'
import { errorText, fullTime, localInputValue } from './format'

const EVENT_TEXT: Record<string, string> = {
  created: 'Created',
  edited: 'Edited',
  rescheduled: 'Rescheduled',
  completed: 'Completed',
  cancelled: 'Cancelled',
  reopened: 'Reopened',
  note: 'Note',
  message: 'Message',
  call: 'Call',
  reminder: 'Reminder sent',
  escalated: 'Escalated to admins',
}

/** Quick picks for "when": in an hour, this evening, tomorrow 10:00, next week. */
function quickTimes(now = new Date()) {
  const inHour = new Date(now.getTime() + 60 * 60_000)
  const evening = new Date(now)
  evening.setHours(17, 0, 0, 0)
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  tomorrow.setHours(10, 0, 0, 0)
  const nextWeek = new Date(tomorrow)
  nextWeek.setDate(nextWeek.getDate() + 6)
  return [
    { label: 'In 1 hour', at: inHour },
    ...(evening > now ? [{ label: 'Today 5 PM', at: evening }] : []),
    { label: 'Tomorrow 10 AM', at: tomorrow },
    { label: 'In a week', at: nextWeek },
  ]
}

function WhenPicker({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="space-y-2">
      <input
        type="datetime-local"
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      />
      <div className="flex flex-wrap gap-1.5">
        {quickTimes().map((option) => (
          <button
            key={option.label}
            type="button"
            onClick={() => onChange(localInputValue(option.at))}
            className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300"
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** "New follow-up": a parent, what to do, when, and (admins) who does it. */
export function NewFollowUpDialog({
  staff,
  isAdmin,
  preset,
  onClose,
}: {
  staff: StaffMember[]
  isAdmin: boolean
  preset?: Partial<{
    parent_name: string
    parent_phone: string
    student_name: string
    lead_id: string
    trial_booking_id: string
  }>
  onClose: () => void
}) {
  const actions = useFollowUpActions()
  const [form, setForm] = useState({
    title: '',
    type: 'callback',
    due: localInputValue(quickTimes()[0].at),
    parent_name: preset?.parent_name ?? '',
    parent_phone: preset?.parent_phone ?? '',
    parent_email: '',
    student_name: preset?.student_name ?? '',
    marketer_id: '',
    important: false,
    note: '',
  })
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((old) => ({ ...old, [key]: value }))
  const reps = staff.filter((member) => member.role === 'marketer')

  const save = () => {
    const due = new Date(form.due)
    if (Number.isNaN(due.getTime())) {
      toast.error('Pick when to follow up.')
      return
    }
    actions.mutate(
      {
        kind: 'save',
        id: null,
        fields: {
          title: form.title,
          type: form.type,
          due_at: due.toISOString(),
          parent_name: form.parent_name,
          parent_phone: form.parent_phone,
          parent_email: form.parent_email,
          student_name: form.student_name,
          important: form.important,
          note: form.note,
          ...(isAdmin && form.marketer_id
            ? { marketer_id: form.marketer_id }
            : {}),
          ...(preset?.lead_id ? { lead_id: preset.lead_id } : {}),
          ...(preset?.trial_booking_id
            ? { trial_booking_id: preset.trial_booking_id }
            : {}),
        },
      },
      {
        onSuccess: () => {
          toast.success(
            'Follow-up added. You will get a reminder when it is due.',
          )
          onClose()
        },
        onError: (error) => toast.error(errorText(error)),
      },
    )
  }

  return (
    <Modal
      size="wide"
      closeLabel="Close"
      title="New follow-up"
      onClose={onClose}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
      >
        <Field label="What needs doing?">
          <input
            required
            maxLength={160}
            value={form.title}
            onChange={(event) => set('title', event.target.value)}
            placeholder="e.g. Call about enrolling after the trial"
            className={inputClass}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type">
            <select
              value={form.type}
              onChange={(event) => set('type', event.target.value)}
              className={`${selectClass} w-full`}
            >
              {FOLLOW_UP_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </Field>
          {isAdmin && (
            <Field label="Sales rep">
              <select
                value={form.marketer_id}
                onChange={(event) => set('marketer_id', event.target.value)}
                className={`${selectClass} w-full`}
              >
                <option value="">The parent's rep (or unassigned)</option>
                {reps.map((rep) => (
                  <option key={rep.id} value={rep.id}>
                    {rep.full_name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <Field label="When">
          <WhenPicker
            value={form.due}
            onChange={(value) => set('due', value)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Parent name">
            <input
              value={form.parent_name}
              onChange={(event) => set('parent_name', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Parent phone">
            <input
              type="tel"
              value={form.parent_phone}
              onChange={(event) => set('parent_phone', event.target.value)}
              placeholder="07… or +254…"
              className={inputClass}
            />
          </Field>
          <Field label="Parent email (optional)">
            <input
              type="email"
              value={form.parent_email}
              onChange={(event) => set('parent_email', event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Child's name (optional)">
            <input
              value={form.student_name}
              onChange={(event) => set('student_name', event.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        <Field label="Note (optional)">
          <textarea
            rows={2}
            value={form.note}
            onChange={(event) => set('note', event.target.value)}
            className={inputClass}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-200">
          <input
            type="checkbox"
            checked={form.important}
            onChange={(event) => set('important', event.target.checked)}
            className="size-4 accent-amber-500"
          />
          Important — admins are alerted if it is still open 2 hours after it's
          due
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={actions.isPending}
            className={primaryButton}
          >
            {actions.isPending ? 'Saving…' : 'Add follow-up'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** One follow-up: contact buttons, reschedule, complete/cancel, notes and history. */
export function FollowUpDetails({
  followUp,
  staffName,
  onClose,
}: {
  followUp: FollowUp
  staffName: (id: string | null) => string
  onClose: () => void
}) {
  const actions = useFollowUpActions()
  const history = useFollowUpEvents(followUp.id)
  const [mode, setMode] = useState<
    'none' | 'reschedule' | 'complete' | 'cancel'
  >('none')
  const [due, setDue] = useState(localInputValue(quickTimes()[2].at))
  const [text, setText] = useState('')
  const [note, setNote] = useState('')
  const now = useNow(60_000)
  const status = shownStatus(followUp, now)
  const open =
    followUp.status === 'upcoming' || followUp.status === 'rescheduled'

  const done = (message: string) => ({
    onSuccess: () => {
      toast.success(message)
      setMode('none')
      setText('')
    },
    onError: (error: unknown) => toast.error(errorText(error)),
  })

  const submit = () => {
    if (mode === 'reschedule') {
      const at = new Date(due)
      if (Number.isNaN(at.getTime())) {
        toast.error('Pick the new time.')
        return
      }
      actions.mutate(
        {
          kind: 'reschedule',
          id: followUp.id,
          dueAt: at.toISOString(),
          note: text,
        },
        done('Rescheduled.'),
      )
    } else if (mode === 'complete') {
      actions.mutate(
        { kind: 'status', id: followUp.id, status: 'completed', outcome: text },
        done('Marked done.'),
      )
    } else if (mode === 'cancel') {
      actions.mutate(
        { kind: 'status', id: followUp.id, status: 'cancelled', note: text },
        done('Follow-up cancelled.'),
      )
    }
  }

  return (
    <Modal
      size="wide"
      closeLabel="Close"
      title={followUp.title}
      onClose={onClose}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Pill tone={STATUS_TONE[status]}>{STATUS_TEXT[status]}</Pill>
          <Pill tone="bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200">
            {typeLabel(followUp.type)}
          </Pill>
          {followUp.important && (
            <Pill tone="bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
              <Star size={11} aria-hidden /> Important
            </Pill>
          )}
          {followUp.source === 'auto' && (
            <Pill tone="bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
              Automatic
            </Pill>
          )}
        </div>

        <dl className="grid gap-3 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-2 dark:bg-white/5">
          <div>
            <dt className="text-xs font-bold text-slate-500">Due</dt>
            <dd className="font-bold">{fullTime(followUp.due_at)}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold text-slate-500">Sales rep</dt>
            <dd className="font-bold">{staffName(followUp.marketer_id)}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold text-slate-500">Parent</dt>
            <dd className="font-bold">
              {followUp.parent_name ?? '—'}
              {followUp.parent_phone && (
                <span className="block font-normal text-slate-500">
                  {followUp.parent_phone}
                </span>
              )}
              {followUp.parent_email && (
                <span className="block font-normal text-slate-500">
                  {followUp.parent_email}
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-bold text-slate-500">Child</dt>
            <dd className="font-bold">{followUp.student_name ?? '—'}</dd>
          </div>
          {followUp.outcome && (
            <div className="sm:col-span-2">
              <dt className="text-xs font-bold text-slate-500">Outcome</dt>
              <dd>{followUp.outcome}</dd>
            </div>
          )}
        </dl>

        <ContactButtons
          phone={followUp.parent_phone}
          name={followUp.parent_name}
          followUpId={followUp.id}
          leadId={followUp.lead_id}
        />

        {open && mode === 'none' && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMode('complete')}
              className={primaryButton}
            >
              <Check size={15} aria-hidden /> Mark done
            </button>
            <button
              type="button"
              onClick={() => setMode('reschedule')}
              className={secondaryButton}
            >
              <CalendarClock size={15} aria-hidden /> Reschedule
            </button>
            <button
              type="button"
              onClick={() => setMode('cancel')}
              className={secondaryButton}
            >
              <X size={15} aria-hidden /> Cancel
            </button>
          </div>
        )}
        {!open && (
          <button
            type="button"
            disabled={actions.isPending}
            onClick={() =>
              actions.mutate(
                { kind: 'status', id: followUp.id, status: 'upcoming' },
                done('Reopened.'),
              )
            }
            className={secondaryButton}
          >
            Reopen
          </button>
        )}

        {mode !== 'none' && (
          <form
            className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-white/10"
            onSubmit={(event) => {
              event.preventDefault()
              submit()
            }}
          >
            {mode === 'reschedule' && (
              <Field label="New time">
                <WhenPicker value={due} onChange={setDue} />
              </Field>
            )}
            <Field
              label={
                mode === 'complete'
                  ? 'What happened? (optional)'
                  : mode === 'cancel'
                    ? 'Why? (optional)'
                    : 'Reason (optional)'
              }
            >
              <textarea
                rows={2}
                value={text}
                onChange={(event) => setText(event.target.value)}
                className={inputClass}
              />
            </Field>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMode('none')}
                className={secondaryButton}
              >
                Back
              </button>
              <button
                type="submit"
                disabled={actions.isPending}
                className={primaryButton}
              >
                {actions.isPending
                  ? 'Saving…'
                  : mode === 'complete'
                    ? 'Mark done'
                    : mode === 'cancel'
                      ? 'Cancel follow-up'
                      : 'Reschedule'}
              </button>
            </div>
          </form>
        )}

        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            if (!note.trim()) return
            actions.mutate(
              {
                kind: 'note',
                id: followUp.id,
                note: note.trim(),
                noteKind: 'note',
              },
              {
                onSuccess: () => setNote(''),
                onError: (error) => toast.error(errorText(error)),
              },
            )
          }}
        >
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Add a note…"
            className={inputClass}
          />
          <button
            type="submit"
            disabled={!note.trim() || actions.isPending}
            className={secondaryButton}
          >
            Add
          </button>
        </form>

        <section>
          <h3 className="mb-2 text-sm font-extrabold">History</h3>
          {history.isLoading ? (
            <p className="text-sm text-slate-500">Loading…</p>
          ) : (
            <ol className="space-y-2 text-sm">
              {[
                ...(history.data?.events ?? []).map((event) => ({
                  id: event.id,
                  at: event.created_at,
                  label: EVENT_TEXT[event.kind] ?? event.kind,
                  who: event.actor_id,
                  text: [
                    event.note,
                    event.to_due ? `→ ${fullTime(event.to_due)}` : null,
                  ]
                    .filter(Boolean)
                    .join(' '),
                })),
                ...(history.data?.calls ?? []).map((call) => ({
                  id: call.id,
                  at: call.created_at,
                  label: `Call (${call.method === 'click_to_call' ? 'via platform' : 'own phone'})`,
                  who: call.caller_id,
                  text: [call.outcome?.replaceAll('_', ' '), call.notes]
                    .filter(Boolean)
                    .join(' — '),
                })),
              ]
                .toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at))
                .map((item) => (
                  <li
                    key={item.id}
                    className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-white/5"
                  >
                    <p className="text-xs text-slate-500">
                      <span className="font-extrabold text-slate-700 dark:text-slate-200">
                        {item.label}
                      </span>{' '}
                      · {fullTime(item.at)}
                      {item.who && ` · ${staffName(item.who)}`}
                    </p>
                    {item.text && <p className="mt-0.5">{item.text}</p>}
                  </li>
                ))}
            </ol>
          )}
        </section>
      </div>
    </Modal>
  )
}
