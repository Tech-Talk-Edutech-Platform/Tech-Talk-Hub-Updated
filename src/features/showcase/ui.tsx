import { useState } from 'react'
import { toast } from 'react-hot-toast'
import { Check, Copy } from 'lucide-react'
import { smallButton } from '../followUps/ui'
import { STATE_TEXT, STATE_TONE, type ShowState } from './status'

/** Small shared pieces for the portfolio and profile screens. */

export function StatePill({ state }: { state: ShowState }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-extrabold ${STATE_TONE[state]}`}
    >
      {STATE_TEXT[state]}
    </span>
  )
}

/** A checkbox with a bold label and a quieter line under it. */
export function CheckRow({
  id,
  checked,
  onChange,
  label,
  hint,
  disabled = false,
}: {
  id: string
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  hint?: string
  disabled?: boolean
}) {
  return (
    <div className="flex items-start gap-2 text-sm">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="mt-1"
      />
      <div className="min-w-0">
        <label
          htmlFor={id}
          className="block cursor-pointer font-bold text-slate-800 dark:text-slate-100"
        >
          {label}
        </label>
        {hint && (
          <p id={`${id}-hint`} className="text-xs text-slate-500">
            {hint}
          </p>
        )}
      </div>
    </div>
  )
}

export function CopyButton({
  text,
  label = 'Copy link',
}: {
  text: string
  label?: string
}) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      toast.success('Copied')
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Couldn’t copy. Select the link and copy it instead.')
    }
  }
  return (
    <button type="button" onClick={() => void copy()} className={smallButton}>
      {copied ? (
        <Check size={13} aria-hidden />
      ) : (
        <Copy size={13} aria-hidden />
      )}
      {copied ? 'Copied' : label}
    </button>
  )
}
