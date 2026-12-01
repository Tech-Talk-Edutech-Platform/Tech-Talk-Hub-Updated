import { useState } from 'react'
import { CheckCircle2, CircleDashed } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { useChannelStatus, useFollowUpActions, useMyPhone } from './api'
import { Field, inputClass, primaryButton, secondaryButton } from './ui'
import { errorText } from './format'

function Row({
  ok,
  title,
  onText,
  offText,
}: {
  ok: boolean | undefined
  title: string
  onText: string
  offText: string
}) {
  return (
    <li className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
      {ok ? (
        <CheckCircle2
          size={20}
          className="shrink-0 text-emerald-500"
          aria-hidden
        />
      ) : (
        <CircleDashed
          size={20}
          className="shrink-0 text-amber-500"
          aria-hidden
        />
      )}
      <div>
        <p className="font-extrabold text-slate-900 dark:text-white">
          {title}{' '}
          <span className="sr-only">{ok ? 'connected' : 'not connected'}</span>
        </p>
        <p className="mt-0.5 text-sm text-slate-500">{ok ? onText : offText}</p>
      </div>
    </li>
  )
}

/** Which channels are connected (no keys are shown), the rep's own phone, and opt-outs. */
export function ChannelSetup({ userId }: { userId: string }) {
  const status = useChannelStatus()
  const myPhone = useMyPhone(userId)
  const actions = useFollowUpActions()
  const [phone, setPhone] = useState<string | null>(null)
  const [optPhone, setOptPhone] = useState('')
  const data = status.data

  const savePhone = () =>
    actions.mutate(
      { kind: 'my-phone', phone: phone ?? '' },
      {
        onSuccess: () =>
          toast.success('Saved. Platform calls will ring this number.'),
        onError: (error) => toast.error(errorText(error)),
      },
    )
  const setOptOut = (optOut: boolean) =>
    actions.mutate(
      {
        kind: 'opt-out',
        phone: optPhone,
        optOut,
        note: 'Set from Reminders & Follow-ups',
      },
      {
        onSuccess: () => {
          toast.success(
            optOut
              ? 'Opted out of marketing messages. Class reminders still go out.'
              : 'Opted back in.',
          )
          setOptPhone('')
        },
        onError: (error) => toast.error(errorText(error)),
      },
    )

  return (
    <div className="grid gap-6 pt-5 xl:grid-cols-2">
      <section className="space-y-3">
        <h2 className="text-lg font-black">Channels</h2>
        {status.error ? (
          <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
            Could not reach the server to check: {status.error.message}
          </p>
        ) : (
          <ul className="space-y-2">
            <Row
              ok={Boolean(data?.email.providers.length)}
              title="Email"
              onText={`Sending through ${data?.email.providers.join(', then ') ?? ''}.`}
              offText="No email provider is set on the server."
            />
            <Row
              ok={data?.whatsapp.api}
              title="WhatsApp (Cloud API)"
              onText={
                data?.whatsapp.webhook
                  ? 'Sending automatically; delivery ticks and replies come back.'
                  : 'Sending automatically. Add the webhook to see delivery ticks and replies.'
              }
              offText="Not connected yet: WhatsApp messages wait under Messages › Needs sending by hand, one tap each."
            />
            <Row
              ok={data?.sms}
              title="SMS (Africa's Talking)"
              onText="Connected."
              offText="Not connected. SMS is optional."
            />
            <Row
              ok={data?.calls.clickToCall}
              title="Click-to-call"
              onText="Call via platform rings your phone, then connects the parent. Calls are logged."
              offText="Calls use your own phone (free) and you log the result. Add Africa's Talking voice keys to call through the platform."
            />
            <Row
              ok={data?.scheduler.cronSecret}
              title="Scheduler"
              onText="Reminders run every minute."
              offText="CRON_SECRET is missing on the server, so the minute-by-minute run can't call it."
            />
          </ul>
        )}
      </section>

      <section className="space-y-6">
        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
          <h2 className="text-lg font-black">My phone for calls</h2>
          <p className="text-sm text-slate-500">
            With click-to-call, the platform rings this number first, then
            connects the parent.
          </p>
          <Field label="Phone number">
            <input
              type="tel"
              value={phone ?? myPhone.data ?? ''}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="+2547…"
              className={inputClass}
            />
          </Field>
          <button
            type="button"
            disabled={actions.isPending || phone === null}
            onClick={savePhone}
            className={primaryButton}
          >
            Save
          </button>
        </div>

        <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
          <h2 className="text-lg font-black">Marketing opt-out</h2>
          <p className="text-sm text-slate-500">
            Parents who reply STOP on WhatsApp are opted out automatically.
            Opted-out parents still get class and booking reminders, never
            follow-up or marketing messages.
          </p>
          <Field label="Parent phone">
            <input
              type="tel"
              value={optPhone}
              onChange={(event) => setOptPhone(event.target.value)}
              placeholder="07… or +254…"
              className={inputClass}
            />
          </Field>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!optPhone.trim() || actions.isPending}
              onClick={() => setOptOut(true)}
              className={primaryButton}
            >
              Opt out
            </button>
            <button
              type="button"
              disabled={!optPhone.trim() || actions.isPending}
              onClick={() => setOptOut(false)}
              className={secondaryButton}
            >
              Opt back in
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
