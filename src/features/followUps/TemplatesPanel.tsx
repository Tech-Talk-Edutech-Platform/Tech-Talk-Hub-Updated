import { useState } from 'react'
import { toast } from 'react-hot-toast'
import { Modal } from '../../components/ui/Modal'
import { useFollowUpActions, useTemplates, type MessageTemplate } from './api'
import {
  Field,
  inputClass,
  Pill,
  primaryButton,
  secondaryButton,
  smallButton,
} from './ui'
import { errorText } from './format'

const PLACEHOLDERS = [
  '@clientName',
  '{{Child Name}}',
  '{{Trial Date}}',
  '{{Confirmed Time}}',
  '{{Tutor Name}}',
  '{{Classroom Link}}',
  '{{Invoice Number}}',
  '{{Amount Due}}',
  '{{Due Date}}',
  '{{Programme}}',
  '{{Classes}}',
  '{{Payment Instructions}}',
  '{{Invoice Link}}',
]

/** Admins: the wording of every automatic message, on/off, and its approved WhatsApp template name. */
export function TemplatesPanel() {
  const templates = useTemplates()
  const [editing, setEditing] = useState<MessageTemplate | null>(null)
  if (templates.error)
    return (
      <p
        role="alert"
        className="mt-5 rounded-2xl bg-rose-50 p-4 text-sm font-bold text-rose-700"
      >
        {templates.error.message}
      </p>
    )
  return (
    <div className="space-y-3 pt-5">
      <p className="text-sm text-slate-500">
        WhatsApp only lets a business start a conversation with a template Meta
        has approved. Submit each message below in WhatsApp Manager, then type
        its approved name here. Until then, messages go out as free text when
        the parent wrote in the last 24 hours, or wait for a rep to send them by
        hand.
      </p>
      {templates.isLoading ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {(templates.data ?? []).map((template) => (
            <li
              key={template.key}
              className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-slate-900 dark:text-white">
                  {template.name}
                </span>
                <Pill tone="bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300">
                  {template.channel}
                </Pill>
                {!template.enabled && (
                  <Pill tone="bg-rose-50 text-rose-700">Off</Pill>
                )}
                {template.channel === 'whatsapp' &&
                  (template.wa_template_name ? (
                    <Pill tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                      Meta: {template.wa_template_name}
                    </Pill>
                  ) : (
                    <Pill tone="bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                      No approved template yet
                    </Pill>
                  ))}
              </div>
              {template.description && (
                <p className="mt-1 text-xs text-slate-500">
                  {template.description}
                </p>
              )}
              <p className="mt-2 line-clamp-4 text-sm whitespace-pre-line text-slate-600 dark:text-slate-300">
                {template.body}
              </p>
              <button
                type="button"
                onClick={() => setEditing(template)}
                className={`${smallButton} mt-3`}
              >
                Edit
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <TemplateEditor template={editing} onClose={() => setEditing(null)} />
      )}
    </div>
  )
}

function TemplateEditor({
  template,
  onClose,
}: {
  template: MessageTemplate
  onClose: () => void
}) {
  const actions = useFollowUpActions()
  const [body, setBody] = useState(template.body)
  const [subject, setSubject] = useState(template.subject ?? '')
  const [enabled, setEnabled] = useState(template.enabled)
  const [waName, setWaName] = useState(template.wa_template_name ?? '')
  const save = () =>
    actions.mutate(
      {
        kind: 'template',
        key: template.key,
        body,
        subject: subject || null,
        enabled,
        waTemplateName: waName.trim() || null,
      },
      {
        onSuccess: () => {
          toast.success('Template saved. New messages use it straight away.')
          onClose()
        },
        onError: (error) => toast.error(errorText(error)),
      },
    )
  return (
    <Modal
      size="wide"
      closeLabel="Close"
      title={template.name}
      onClose={onClose}
    >
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
      >
        {template.channel === 'email' && (
          <Field label="Subject">
            <input
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              className={inputClass}
            />
          </Field>
        )}
        <Field
          label="Message"
          hint={`Placeholders: ${PLACEHOLDERS.join('  ')}`}
        >
          <textarea
            rows={10}
            required
            value={body}
            onChange={(event) => setBody(event.target.value)}
            className={`${inputClass} font-mono text-xs`}
          />
        </Field>
        {template.channel === 'whatsapp' && (
          <Field
            label="Approved WhatsApp template name (optional)"
            hint="The exact name from WhatsApp Manager, e.g. trial_reminder_24h. Its {{1}}, {{2}}… are filled in the order shown in the database (wa_params)."
          >
            <input
              value={waName}
              onChange={(event) => setWaName(event.target.value)}
              pattern="[a-z0-9_]*"
              className={inputClass}
            />
          </Field>
        )}
        <label className="flex items-center gap-2 text-sm font-bold">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
            className="size-4 accent-indigo-600"
          />
          Send this message automatically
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
            {actions.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
