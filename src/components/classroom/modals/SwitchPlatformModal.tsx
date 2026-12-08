import { useState, type FormEvent } from 'react'
import { Check, ChevronLeft } from 'lucide-react'
import { PLATFORMS } from '../../../data/classroom'
import type { MovedClass, VideoPlatform } from '../../../types/classroom'
import { Modal } from '../ui/Modal'

type SwitchPlatformModalProps = {
  open: boolean
  onClose: () => void
  /** Where the class is now: null while it runs in this room. */
  current: MovedClass | null
  /** null: back to this room. */
  onSwitch: (moved: MovedClass | null) => void
}

const isMeetingLink = (value: string) => {
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

/**
 * "Switch Video Platform" (docs/breakdown/10-switch-platform.md). Moving to
 * Zoom, Meet or Pencil takes the meeting link, which everyone in the room
 * then gets as a "Join on …" button.
 */
export function SwitchPlatformModal({
  open,
  onClose,
  current,
  onSwitch,
}: SwitchPlatformModalProps) {
  const [picked, setPicked] = useState<VideoPlatform | null>(null)
  const [link, setLink] = useState('')
  const [touched, setTouched] = useState(false)
  const currentId = current?.platformId ?? 'classroom'

  const close = () => {
    setPicked(null)
    setTouched(false)
    onClose()
  }

  const choose = (platform: VideoPlatform) => {
    if (platform.id === currentId) return close()
    if (platform.builtIn) {
      onSwitch(null)
      return close()
    }
    setPicked(platform)
    setLink(current?.platformId === platform.id ? current.url : '')
    setTouched(false)
  }

  const linkError =
    touched && !isMeetingLink(link)
      ? `Paste the ${picked?.label ?? 'meeting'} link, starting with https://`
      : null

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTouched(true)
    if (!picked || !isMeetingLink(link)) return
    onSwitch({ platformId: picked.id, url: new URL(link.trim()).href })
    close()
  }

  return (
    <Modal open={open} onClose={close} width={448} labelledBy="platform-title">
      <h2
        id="platform-title"
        className="mb-5 text-center text-[17px] font-semibold text-ink"
      >
        {picked ? `Move the class to ${picked.label}` : 'Switch Video Platform'}
      </h2>
      {picked ? (
        <form onSubmit={submit} noValidate className="pb-5">
          <label
            htmlFor="platform-link"
            className="mb-2 block text-[15px] font-medium text-ink"
          >
            {picked.label} meeting link
          </label>
          <input
            id="platform-link"
            type="url"
            inputMode="url"
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- this step exists only to take the link
            autoFocus
            value={link}
            onChange={(event) => setLink(event.target.value)}
            onBlur={() => setTouched(true)}
            placeholder={picked.linkHint ?? 'https://'}
            aria-invalid={!!linkError}
            aria-describedby={
              linkError ? 'platform-link-error' : 'platform-link-hint'
            }
            className={`h-10 w-full rounded-[8px] border px-2.5 text-[15px] text-ink outline-none placeholder:text-faint focus:border-brand ${
              linkError ? 'border-danger' : 'border-line-strong'
            }`}
          />
          {linkError ? (
            <p
              id="platform-link-error"
              className="mt-1.5 text-[13px] text-danger-ink"
            >
              {linkError}
            </p>
          ) : (
            <p
              id="platform-link-hint"
              className="mt-1.5 text-[13px] text-muted"
            >
              Everyone in this room gets a button to join you there.
            </p>
          )}
          <div className="mt-8 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setPicked(null)}
              className="press -ml-2 flex h-10 items-center gap-1 rounded-[8px] px-2 text-[15px] font-medium text-ink-soft hover:text-ink"
            >
              <ChevronLeft size={18} aria-hidden="true" /> Back
            </button>
            <button
              type="submit"
              className="press h-10 rounded-[8px] bg-brand px-4 text-[15px] font-medium text-white hover:bg-brand-strong"
            >
              Move class
            </button>
          </div>
        </form>
      ) : (
        <ul
          className="space-y-[9px] pb-5"
          role="radiogroup"
          aria-labelledby="platform-title"
        >
          {PLATFORMS.map((platform) => {
            const isCurrent = platform.id === currentId
            return (
              <li key={platform.id}>
                <button
                  type="button"
                  // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- rows act as radios, but picking the current one closes the modal, which a native radio can't do
                  role="radio"
                  aria-checked={isCurrent}
                  onClick={() => choose(platform)}
                  className={`press flex h-[46px] w-full items-center rounded-[8px] border px-3 text-left text-[15px] text-ink ${
                    isCurrent
                      ? 'border-brand'
                      : 'border-line hover:border-line-strong hover:bg-surface-2/60'
                  }`}
                >
                  <span className="flex-1">
                    {platform.label}
                    {isCurrent && (
                      <span className="ml-1.5 text-[12.5px] text-brand">
                        (Current)
                      </span>
                    )}
                  </span>
                  {isCurrent && (
                    <Check
                      size={17}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="text-brand"
                    />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
