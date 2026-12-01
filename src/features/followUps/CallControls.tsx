import { useState } from 'react'
import { MessageCircle, Phone, PhoneCall } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { Modal } from '../../components/ui/Modal'
import {
  phoneDigits,
  startPlatformCall,
  useChannelStatus,
  useFollowUpActions,
} from './api'
import {
  Field,
  inputClass,
  primaryButton,
  secondaryButton,
  smallButton,
} from './ui'
import { errorText } from './format'

const OUTCOMES = [
  { value: 'reached', label: 'Spoke to them' },
  { value: 'no_answer', label: 'No answer' },
  { value: 'busy', label: 'Busy' },
  { value: 'call_back_later', label: 'Asked to call back later' },
  { value: 'not_interested', label: 'Not interested' },
  { value: 'wrong_number', label: 'Wrong number' },
]

/**
 * Call and WhatsApp buttons for a parent. "Call" dials from the rep's own
 * phone (free) and then asks how it went, so every call is logged. With
 * click-to-call set up on the server, "Call via platform" rings the rep and
 * connects the parent instead.
 */
export function ContactButtons({
  phone,
  name,
  followUpId,
  leadId,
  whatsappText,
}: {
  phone: string | null
  name: string | null
  followUpId?: string | null
  leadId?: string | null
  whatsappText?: string
}) {
  const [logging, setLogging] = useState(false)
  const [calling, setCalling] = useState(false)
  const status = useChannelStatus()
  const digits = phoneDigits(phone)
  if (!digits)
    return <span className="text-xs text-slate-400">No phone number</span>

  const platformCall = async () => {
    setCalling(true)
    try {
      const result = await startPlatformCall(`+${digits}`, followUpId, leadId)
      toast.success(result.message, { duration: 8000 })
    } catch (error) {
      toast.error(errorText(error))
    } finally {
      setCalling(false)
    }
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      <a
        href={`tel:+${digits}`}
        onClick={() => setTimeout(() => setLogging(true), 400)}
        className={smallButton}
      >
        <Phone size={13} aria-hidden /> Call
      </a>
      {status.data?.calls.clickToCall && (
        <button
          type="button"
          disabled={calling}
          onClick={() => void platformCall()}
          className={smallButton}
        >
          <PhoneCall size={13} aria-hidden />{' '}
          {calling ? 'Ringing you…' : 'Call via platform'}
        </button>
      )}
      <a
        href={`https://wa.me/${digits}${whatsappText ? `?text=${encodeURIComponent(whatsappText)}` : ''}`}
        target="_blank"
        rel="noreferrer"
        className={smallButton}
      >
        <MessageCircle size={13} aria-hidden /> WhatsApp
      </a>
      <button
        type="button"
        onClick={() => setLogging(true)}
        className={`${smallButton} text-slate-500`}
      >
        Log a call
      </button>
      {logging && (
        <LogCallDialog
          phone={`+${digits}`}
          name={name}
          followUpId={followUpId}
          leadId={leadId}
          onClose={() => setLogging(false)}
        />
      )}
    </div>
  )
}

function LogCallDialog({
  phone,
  name,
  followUpId,
  leadId,
  onClose,
}: {
  phone: string
  name: string | null
  followUpId?: string | null
  leadId?: string | null
  onClose: () => void
}) {
  const [outcome, setOutcome] = useState('reached')
  const [notes, setNotes] = useState('')
  const actions = useFollowUpActions()
  const save = () =>
    actions.mutate(
      { kind: 'call', phone, outcome, notes, followUpId, leadId },
      {
        onSuccess: () => {
          toast.success('Call logged.')
          onClose()
        },
        onError: (error) => toast.error(errorText(error)),
      },
    )
  return (
    <Modal
      size="compact"
      closeLabel="Close"
      title={`How did the call${name ? ` with ${name}` : ''} go?`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <fieldset>
          <legend className="sr-only">Outcome</legend>
          <div className="grid grid-cols-2 gap-1.5">
            {OUTCOMES.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={outcome === option.value}
                onClick={() => setOutcome(option.value)}
                className={`rounded-xl px-3 py-2 text-left text-xs font-bold ${
                  outcome === option.value
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>
        <Field label="Notes (optional)">
          <textarea
            rows={3}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className={inputClass}
          />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Skip
          </button>
          <button
            type="button"
            disabled={actions.isPending}
            onClick={save}
            className={primaryButton}
          >
            {actions.isPending ? 'Saving…' : 'Save call'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
