import { useState, type FormEvent } from 'react'
import { Modal } from '../ui/Modal'

/** What a student hands in from the room. */
export type MyProjectDraft = { activity: string; link: string; note: string }

const isUrl = (value: string) => {
  try {
    const url = new URL(value.trim())
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

type MyProjectModalProps = {
  open: boolean
  onClose: () => void
  /** Return a promise to keep the button busy until it settles. */
  onSubmit: (project: MyProjectDraft) => Promise<void>
}

const field =
  'w-full rounded-[8px] border px-2.5 text-[15px] text-ink outline-none placeholder:text-faint focus:border-brand'

/** A student (or trial guest) hands in the link to what they built. */
export function MyProjectModal({
  open,
  onClose,
  onSubmit,
}: MyProjectModalProps) {
  const [activity, setActivity] = useState('')
  const [link, setLink] = useState('')
  const [note, setNote] = useState('')
  const [touched, setTouched] = useState(false)
  const [pending, setPending] = useState(false)

  const activityError =
    touched && !activity.trim() ? 'Say what you built.' : null
  const linkError =
    touched && !isUrl(link)
      ? 'Paste the link to your project, starting with https://'
      : null

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setTouched(true)
    if (!activity.trim() || !isUrl(link) || pending) return
    setPending(true)
    try {
      await onSubmit({
        activity: activity.trim(),
        link: new URL(link.trim()).href,
        note: note.trim(),
      })
    } finally {
      setPending(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      width={480}
      labelledBy="my-project-title"
    >
      <h2
        id="my-project-title"
        className="pr-10 text-[20px] leading-[30px] font-semibold text-ink"
      >
        Submit your project
      </h2>
      <p className="mt-1 text-[14px] text-ink-soft">
        Your tutor sees it straight away, and it’s saved with this class.
      </p>
      <form
        onSubmit={(event) => void submit(event)}
        noValidate
        className="mt-6"
      >
        <label
          htmlFor="my-project-activity"
          className="mb-2 block text-[15px] font-medium text-ink"
        >
          What did you build?
        </label>
        <input
          id="my-project-activity"
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- the modal exists only to take this
          autoFocus
          maxLength={160}
          value={activity}
          onChange={(event) => setActivity(event.target.value)}
          placeholder="e.g. Maze game in Scratch"
          aria-invalid={!!activityError}
          aria-describedby={
            activityError ? 'my-project-activity-error' : undefined
          }
          className={`h-10 ${field} ${activityError ? 'border-danger' : 'border-line-strong'}`}
        />
        {activityError && (
          <p
            id="my-project-activity-error"
            className="mt-1.5 text-[13px] text-danger-ink"
          >
            {activityError}
          </p>
        )}

        <label
          htmlFor="my-project-link"
          className="mt-5 mb-2 block text-[15px] font-medium text-ink"
        >
          Project link
        </label>
        <input
          id="my-project-link"
          type="url"
          inputMode="url"
          value={link}
          onChange={(event) => setLink(event.target.value)}
          onBlur={() => setTouched(true)}
          placeholder="https://scratch.mit.edu/projects/…"
          aria-invalid={!!linkError}
          aria-describedby={linkError ? 'my-project-link-error' : undefined}
          className={`h-10 ${field} ${linkError ? 'border-danger' : 'border-line-strong'}`}
        />
        {linkError && (
          <p
            id="my-project-link-error"
            className="mt-1.5 text-[13px] text-danger-ink"
          >
            {linkError}
          </p>
        )}

        <label
          htmlFor="my-project-note"
          className="mt-5 mb-2 block text-[15px] font-medium text-ink"
        >
          Note for your tutor{' '}
          <span className="font-normal text-muted">(optional)</span>
        </label>
        <textarea
          id="my-project-note"
          rows={3}
          maxLength={1000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="What you’re proud of, or where you got stuck"
          className={`resize-none py-2 leading-[22px] ${field} border-line-strong`}
        />

        <div className="mt-8 flex justify-end">
          <button
            type="submit"
            disabled={pending}
            aria-busy={pending || undefined}
            className="press h-10 w-[147px] rounded-[8px] bg-brand text-[15px] font-medium text-white hover:bg-brand-strong disabled:opacity-70"
          >
            {pending ? 'Submitting…' : 'Submit'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
