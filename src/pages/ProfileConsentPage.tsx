import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CheckCircle2, Loader2, ShieldCheck } from 'lucide-react'
import {
  UUID_PATTERN,
  useConsentAnswer,
  useConsentRequest,
} from '../features/showcase/api'
import { errorText } from '../features/followUps/format'
import { usePrivatePageMeta } from '../features/showcase/pageMeta'
import { shortDate } from '../features/showcase/status'
import type { ConsentRequest } from '../features/showcase/types'

const input =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-slate-800'

/**
 * `/consent/:token`: a parent or guardian agrees (or stops agreeing) to their
 * child's profile being shared by link. Tech Talk Hub sends them this link.
 */
export default function ProfileConsentPage() {
  const token = useParams().token ?? ''
  const valid = UUID_PATTERN.test(token)
  const request = useConsentRequest(token)
  usePrivatePageMeta('Sharing a student profile')

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:py-10 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-2xl space-y-5">
        <Link
          to="/"
          className="inline-block bg-linear-to-r from-pink-500 to-purple-500 bg-clip-text text-lg font-black tracking-tight text-transparent"
        >
          Tech Talk Hub
        </Link>
        {valid && request.isPending ? (
          <div className="flex justify-center p-16 text-slate-400">
            <Loader2 className="animate-spin" aria-label="Loading" />
          </div>
        ) : valid && request.data ? (
          <ConsentForm token={token} request={request.data} />
        ) : (
          <div className="space-y-2 rounded-3xl border border-slate-200 bg-white p-8 text-center dark:border-white/10 dark:bg-slate-900">
            <p className="text-lg font-black">This link isn’t valid</p>
            <p className="text-sm text-slate-500">
              {request.isError
                ? errorText(request.error)
                : 'Ask Tech Talk Hub for a new one.'}
            </p>
          </div>
        )}
      </div>
    </main>
  )
}

function ConsentForm({
  token,
  request,
}: {
  token: string
  request: ConsentRequest
}) {
  const answer = useConsentAnswer(token)
  const [name, setName] = useState('')
  const [relationship, setRelationship] = useState('Parent')
  const [sure, setSure] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const link = `${window.location.origin}/u/${request.handle}`

  const agree = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    answer.mutate(
      { agree: true, name: name.trim(), relationship },
      { onError: (failure) => setError(errorText(failure)) },
    )
  }
  const withdraw = () => {
    if (
      !window.confirm(
        `Stop sharing ${request.display_name}’s profile? It comes down straight away.`,
      )
    )
      return
    setError(null)
    answer.mutate(
      { agree: false },
      { onError: (failure) => setError(errorText(failure)) },
    )
  }

  return (
    <article className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 dark:border-white/10 dark:bg-slate-900">
      <div className="flex items-start gap-3">
        <ShieldCheck
          size={28}
          className="shrink-0 text-indigo-600 dark:text-indigo-300"
          aria-hidden
        />
        <div>
          <h1 className="text-xl font-black">
            Can we share {request.display_name}’s profile?
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {request.display_name} made a profile at Tech Talk Hub to show what
            they’ve learned and built. With your permission, anyone with the
            link can see it. It isn’t listed on search engines, and you can stop
            sharing it at any time from this page.
          </p>
        </div>
      </div>

      <section className="space-y-3 rounded-2xl bg-slate-50 p-4 text-sm dark:bg-white/5">
        <h2 className="font-black">What would be shared</h2>
        <dl className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)]">
          <dt className="font-bold text-slate-500">Link</dt>
          <dd className="break-all">{link}</dd>
          <dt className="font-bold text-slate-500">Name shown</dt>
          <dd>{request.display_name}</dd>
          <dt className="font-bold text-slate-500">About them</dt>
          <dd className="whitespace-pre-line">{request.bio || '—'}</dd>
          <dt className="font-bold text-slate-500">Interests</dt>
          <dd>{request.interests.join(', ') || '—'}</dd>
          <dt className="font-bold text-slate-500">Skills</dt>
          <dd>{request.skills.join(', ') || '—'}</dd>
          <dt className="font-bold text-slate-500">Profile picture</dt>
          <dd>{request.show_avatar ? 'Shown' : 'Not shown (initials)'}</dd>
          <dt className="font-bold text-slate-500">Projects</dt>
          <dd>
            {request.public_projects
              ? `${request.public_projects} project${request.public_projects === 1 ? '' : 's'} they chose to share`
              : 'None yet'}
          </dd>
          <dt className="font-bold text-slate-500">Also shown</dt>
          <dd>
            Their level, badges and certificates from Tech Talk Hub, and the
            month they started.
          </dd>
        </dl>
        <p className="text-xs text-slate-500">
          We never show their email, phone number, school or where they live.
          Tech Talk Hub checks everything before it goes up, and checks again
          whenever it changes.
        </p>
      </section>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-500/10 dark:text-rose-200"
        >
          {error}
        </p>
      )}

      {request.consent_at ? (
        <div className="space-y-3">
          <p className="flex items-start gap-2 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-100">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden />
            <span>
              {request.consent_name ?? 'A parent or guardian'} agreed on{' '}
              {shortDate(request.consent_at)}.{' '}
              {request.wants_public
                ? 'The profile shows once Tech Talk Hub has checked it.'
                : `${request.display_name} has made it private for now.`}
            </span>
          </p>
          <button
            type="button"
            onClick={withdraw}
            disabled={answer.isPending}
            className="rounded-xl border border-rose-300 px-4 py-2.5 text-sm font-extrabold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-500/10"
          >
            Stop sharing
          </button>
        </div>
      ) : (
        <form onSubmit={agree} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-bold">
              Your full name
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                minLength={2}
                maxLength={80}
                required
                className={`${input} mt-1.5`}
              />
            </label>
            <label className="block text-sm font-bold">
              You are their
              <select
                value={relationship}
                onChange={(event) => setRelationship(event.target.value)}
                className={`${input} mt-1.5`}
              >
                <option>Parent</option>
                <option>Guardian</option>
                <option>Other carer</option>
              </select>
            </label>
          </div>
          <div className="flex items-start gap-2 text-sm">
            <input
              id="consent-sure"
              type="checkbox"
              checked={sure}
              onChange={(event) => setSure(event.target.checked)}
              required
              className="mt-1"
            />
            <label htmlFor="consent-sure">
              I’m {request.display_name}’s parent or guardian and I agree to
              their profile being shared by link.
            </label>
          </div>
          <button
            type="submit"
            disabled={answer.isPending || !sure}
            className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-extrabold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {answer.isPending ? 'Saving…' : 'I agree'}
          </button>
          <p className="text-xs text-slate-500">
            Don’t want it shared? You don’t need to do anything: it stays
            private.
          </p>
        </form>
      )}
    </article>
  )
}
