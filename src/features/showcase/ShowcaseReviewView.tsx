import { useState, type FormEvent } from 'react'
import { toast } from 'react-hot-toast'
import {
  Check,
  EyeOff,
  ExternalLink,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { Avatar } from '../../components/ui/Avatar'
import { Modal } from '../../components/ui/Modal'
import { phoneDigits } from '../followUps/api'
import { errorText } from '../followUps/format'
import {
  Field,
  inputClass,
  primaryButton,
  secondaryButton,
  selectClass,
  smallButton,
} from '../followUps/ui'
import {
  consentLink,
  isLive,
  pictureUrl,
  ShowcaseNotSetUpError,
  useParentContact,
  useShowcaseAdmin,
  useShowcaseQueue,
  type PortfolioProject,
  type QueueStudent,
  type StudentProfile,
} from './api'
import { projectState, shortDate, type ShowState } from './status'
import { StatePill } from './ui'

type Filter = 'check' | 'consent' | 'public' | 'hidden' | 'all'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'check', label: 'To check' },
  { id: 'consent', label: 'Waiting for a parent' },
  { id: 'public', label: 'Public' },
  { id: 'hidden', label: 'Hidden' },
  { id: 'all', label: 'All profiles' },
]

function profileState(profile: StudentProfile): ShowState {
  if (!profile.wants_public) return 'private'
  if (profile.review_status === 'hidden') return 'hidden'
  if (isLive(profile) && profile.review_status === 'approved') return 'public'
  return 'pending'
}

function profileMatches(profile: StudentProfile, filter: Filter) {
  if (filter === 'check')
    return (
      profile.wants_public &&
      Boolean(profile.consent_at) &&
      profile.review_status === 'pending'
    )
  if (filter === 'consent') return profile.wants_public && !profile.consent_at
  if (filter === 'public') return isLive(profile)
  if (filter === 'hidden') return profile.review_status === 'hidden'
  return true
}

function projectMatches(project: PortfolioProject, filter: Filter) {
  const state = projectState(project)
  if (filter === 'check') return state === 'pending'
  if (filter === 'public') return state === 'public'
  if (filter === 'hidden') return state === 'hidden'
  return false
}

type Hiding = { kind: 'profile' | 'project'; id: string; title: string }

/** Admin: check students' profiles and portfolio projects before they go public. */
export default function ShowcaseReviewView({
  onOpenStudent,
}: {
  onOpenStudent: (studentId: string) => void
}) {
  const queue = useShowcaseQueue()
  const [filter, setFilter] = useState<Filter>('check')
  const [hiding, setHiding] = useState<Hiding | null>(null)
  const [recording, setRecording] = useState<StudentProfile | null>(null)

  if (queue.isPending)
    return (
      <div className="flex justify-center p-16 text-slate-400">
        <Loader2 className="animate-spin" aria-label="Loading" />
      </div>
    )
  if (queue.isError)
    return (
      <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
        {queue.error instanceof ShowcaseNotSetUpError
          ? queue.error.message
          : errorText(queue.error)}
      </div>
    )

  const { profiles, projects, people, handles } = queue.data
  const counts = new Map(
    FILTERS.map((item) => [
      item.id,
      profiles.filter((row) => profileMatches(row, item.id)).length +
        projects.filter((row) => projectMatches(row, item.id)).length,
    ]),
  )
  const shownProfiles = profiles.filter((row) => profileMatches(row, filter))
  const shownProjects = projects.filter((row) => projectMatches(row, filter))

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">
            Portfolios & Profiles
          </h1>
          <p className="max-w-2xl text-sm text-slate-500 dark:text-slate-400">
            A student’s profile goes public once a parent agrees and you approve
            it. Every change comes back here; until you approve it, the public
            page keeps the last approved version.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void queue.refetch()}
          className={secondaryButton}
        >
          <RefreshCw
            size={15}
            className={queue.isFetching ? 'animate-spin' : ''}
            aria-hidden
          />
          Refresh
        </button>
      </header>

      <fieldset className="flex flex-wrap gap-1.5">
        <legend className="sr-only">Show</legend>
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${
              filter === item.id
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-slate-300'
            }`}
          >
            {item.label}{' '}
            <span className="tabular-nums opacity-70">
              {counts.get(item.id) ?? 0}
            </span>
          </button>
        ))}
      </fieldset>

      {shownProfiles.length === 0 && shownProjects.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-white/10">
          Nothing here.
        </p>
      ) : null}

      {shownProfiles.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-black text-slate-900 dark:text-white">
            Profiles
          </h2>
          <ul className="space-y-3">
            {shownProfiles.map((profile) => (
              <ProfileRow
                key={profile.student_id}
                profile={profile}
                student={people.get(profile.student_id) ?? null}
                onHide={() =>
                  setHiding({
                    kind: 'profile',
                    id: profile.student_id,
                    title: profile.display_name,
                  })
                }
                onRecord={() => setRecording(profile)}
                onOpenStudent={() => onOpenStudent(profile.student_id)}
              />
            ))}
          </ul>
        </section>
      )}

      {shownProjects.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-black text-slate-900 dark:text-white">
            Portfolio projects
          </h2>
          <ul className="grid gap-3 lg:grid-cols-2">
            {shownProjects.map((project) => (
              <ProjectRow
                key={project.id}
                project={project}
                student={people.get(project.student_id) ?? null}
                handle={handles.get(project.student_id) ?? null}
                onHide={() =>
                  setHiding({
                    kind: 'project',
                    id: project.id,
                    title: project.title,
                  })
                }
              />
            ))}
          </ul>
        </section>
      )}

      {hiding && <HideDialog hiding={hiding} onClose={() => setHiding(null)} />}
      {recording && (
        <ConsentDialog profile={recording} onClose={() => setRecording(null)} />
      )}
    </div>
  )
}

function ProfileRow({
  profile,
  student,
  onHide,
  onRecord,
  onOpenStudent,
}: {
  profile: StudentProfile
  student: QueueStudent | null
  onHide: () => void
  onRecord: () => void
  onOpenStudent: () => void
}) {
  const { review } = useShowcaseAdmin()
  const [open, setOpen] = useState(false)
  const contact = useParentContact(open ? profile.student_id : null)
  const state = profileState(profile)
  const canApprove = profile.wants_public && Boolean(profile.consent_at)
  const live = isLive(profile)

  const approve = () =>
    review.mutate(
      { kind: 'profile', id: profile.student_id, action: 'approve' },
      {
        onSuccess: () => toast.success('Approved: the profile is public'),
        onError: (error) => toast.error(errorText(error)),
      },
    )
  const copyConsent = async () => {
    try {
      await navigator.clipboard.writeText(await consentLink(profile.student_id))
      toast.success('Consent link copied')
    } catch (error) {
      toast.error(errorText(error))
    }
  }
  const message = async (via: 'whatsapp' | 'email', to: string) => {
    try {
      const link = await consentLink(profile.student_id)
      const text = `Hello! ${profile.display_name} has made a profile at Tech Talk Hub to show what they’ve learned and built. Before anyone can see it, we need your permission. You can see exactly what would be shared, and agree or not, here: ${link}`
      window.open(
        via === 'whatsapp'
          ? `https://wa.me/${phoneDigits(to)}?text=${encodeURIComponent(text)}`
          : `mailto:${to}?subject=${encodeURIComponent(`Sharing ${profile.display_name}’s profile`)}&body=${encodeURIComponent(text)}`,
        '_blank',
        'noopener,noreferrer',
      )
    } catch (error) {
      toast.error(errorText(error))
    }
  }

  return (
    <li className="rounded-3xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar
          name={student?.full_name ?? profile.display_name}
          src={student?.avatar_url ?? null}
          userRole="student"
          size={44}
        />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-black text-slate-900 dark:text-white">
            {student?.full_name ?? profile.display_name}
            <StatePill state={state} />
          </p>
          <p className="text-xs text-slate-500">
            Shows as “{profile.display_name}” at /u/{profile.handle} ·{' '}
            {profile.consent_at
              ? `${profile.consent_name ?? 'Parent'}${profile.consent_relationship ? ` (${profile.consent_relationship})` : ''} agreed ${shortDate(profile.consent_at)}${profile.consent_method === 'staff' ? ', recorded by staff' : ''}`
              : 'no parent consent yet'}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            className={smallButton}
          >
            {open ? 'Less' : 'Details'}
          </button>
          {live && (
            <a
              href={`/u/${profile.handle}`}
              target="_blank"
              rel="noopener noreferrer"
              className={smallButton}
            >
              Open <ExternalLink size={12} aria-hidden />
            </a>
          )}
          {profile.review_status !== 'approved' && (
            <button
              type="button"
              onClick={approve}
              disabled={!canApprove || review.isPending}
              title={
                canApprove
                  ? undefined
                  : profile.wants_public
                    ? 'A parent has to agree first'
                    : 'The student hasn’t asked to make it public'
              }
              className={`${smallButton} border-emerald-300 text-emerald-700 dark:border-emerald-500/40 dark:text-emerald-300`}
            >
              <Check size={13} aria-hidden /> Approve
            </button>
          )}
          {profile.review_status !== 'hidden' && profile.wants_public && (
            <button
              type="button"
              onClick={onHide}
              className={`${smallButton} text-rose-600 dark:text-rose-300`}
            >
              <EyeOff size={13} aria-hidden /> Hide
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 text-sm lg:grid-cols-2 dark:border-white/5">
          <dl className="space-y-2">
            <div>
              <dt className="font-bold text-slate-500">About</dt>
              <dd className="whitespace-pre-line">{profile.bio || '—'}</dd>
            </div>
            <div>
              <dt className="font-bold text-slate-500">Interests</dt>
              <dd>{profile.interests.join(', ') || '—'}</dd>
            </div>
            <div>
              <dt className="font-bold text-slate-500">Skills</dt>
              <dd>{profile.skills.join(', ') || '—'}</dd>
            </div>
            <div>
              <dt className="font-bold text-slate-500">Profile picture</dt>
              <dd>{profile.show_avatar ? 'Shown' : 'Not shown'}</dd>
            </div>
            {profile.review_note && (
              <div>
                <dt className="font-bold text-slate-500">Note</dt>
                <dd>{profile.review_note}</dd>
              </div>
            )}
            {profile.published && profile.review_status === 'pending' && (
              <p className="rounded-xl bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                These are new changes. The public page shows the version
                approved on {shortDate(profile.published_at)} until you approve.
              </p>
            )}
          </dl>
          <div className="space-y-3">
            <p className="font-bold text-slate-500">Parent consent</p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => void copyConsent()}
                className={smallButton}
              >
                <Link2 size={13} aria-hidden /> Copy consent link
              </button>
              <button type="button" onClick={onRecord} className={smallButton}>
                <ShieldCheck size={13} aria-hidden /> Record consent
              </button>
              <button
                type="button"
                onClick={onOpenStudent}
                className={smallButton}
              >
                Student 360
              </button>
            </div>
            {contact.isPending && contact.fetchStatus !== 'idle' ? (
              <p className="text-xs text-slate-500">Finding the parent…</p>
            ) : contact.data?.length ? (
              <ul className="space-y-2">
                {contact.data.map((row) => (
                  <li
                    key={`${row.source}-${row.phone}-${row.email}`}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <span className="min-w-0 flex-1">
                      {row.name ?? 'Parent'}{' '}
                      <span className="text-xs text-slate-500">
                        ({row.source})
                      </span>
                    </span>
                    {row.phone && (
                      <button
                        type="button"
                        onClick={() =>
                          void message('whatsapp', row.phone ?? '')
                        }
                        className={smallButton}
                      >
                        <MessageCircle size={13} aria-hidden /> WhatsApp
                      </button>
                    )}
                    {row.email && (
                      <button
                        type="button"
                        onClick={() => void message('email', row.email ?? '')}
                        className={smallButton}
                      >
                        <Mail size={13} aria-hidden /> Email
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">
                No parent contact on file. Copy the link and send it yourself.
              </p>
            )}
          </div>
        </div>
      )}
    </li>
  )
}

function ProjectRow({
  project,
  student,
  handle,
  onHide,
}: {
  project: PortfolioProject
  student: QueueStudent | null
  handle: string | null
  onHide: () => void
}) {
  const { review, removeProject } = useShowcaseAdmin()
  const state = projectState(project)
  const picture = pictureUrl(project.image_path)
  const link =
    project.link && /^https?:\/\//i.test(project.link) ? project.link : null
  const approve = () =>
    review.mutate(
      { kind: 'project', id: project.id, action: 'approve' },
      {
        onSuccess: () => toast.success('Project approved'),
        onError: (error) => toast.error(errorText(error)),
      },
    )
  const remove = () => {
    if (!window.confirm(`Delete “${project.title}” for good?`)) return
    removeProject.mutate(project.id, {
      onSuccess: () => toast.success('Project deleted'),
      onError: (error) => toast.error(errorText(error)),
    })
  }
  return (
    <li className="flex gap-3 rounded-3xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-slate-900">
      {picture ? (
        <a
          href={picture}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0"
        >
          <img
            src={picture}
            alt={project.title}
            loading="lazy"
            className="h-20 w-32 rounded-xl object-cover"
          />
        </a>
      ) : (
        <div className="flex h-20 w-32 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-400 dark:bg-white/5">
          No picture
        </div>
      )}
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        <p className="flex flex-wrap items-center gap-2 font-black text-slate-900 dark:text-white">
          {project.title} <StatePill state={state} />
        </p>
        <p className="text-xs text-slate-500">
          {student?.full_name ?? 'Student'}
          {handle ? ` · /u/${handle}` : ' · no profile yet'}
        </p>
        {project.description && (
          <p className="line-clamp-3 whitespace-pre-line text-slate-600 dark:text-slate-300">
            {project.description}
          </p>
        )}
        {project.skills.length > 0 && (
          <p className="text-xs text-slate-500">{project.skills.join(', ')}</p>
        )}
        {link && (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-flex items-center gap-1 text-xs font-bold break-all text-indigo-600 hover:underline dark:text-indigo-300"
          >
            {link} <ExternalLink size={11} aria-hidden />
          </a>
        )}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {project.review_status !== 'approved' && (
            <button
              type="button"
              onClick={approve}
              disabled={review.isPending}
              className={`${smallButton} border-emerald-300 text-emerald-700 dark:border-emerald-500/40 dark:text-emerald-300`}
            >
              <Check size={13} aria-hidden /> Approve
            </button>
          )}
          {project.review_status !== 'hidden' && (
            <button
              type="button"
              onClick={onHide}
              className={`${smallButton} text-rose-600 dark:text-rose-300`}
            >
              <EyeOff size={13} aria-hidden /> Hide
            </button>
          )}
          <button
            type="button"
            onClick={remove}
            disabled={removeProject.isPending}
            className={`${smallButton} text-rose-600 dark:text-rose-300`}
          >
            <Trash2 size={13} aria-hidden /> Delete
          </button>
        </div>
      </div>
    </li>
  )
}

function HideDialog({
  hiding,
  onClose,
}: {
  hiding: Hiding
  onClose: () => void
}) {
  const { review } = useShowcaseAdmin()
  const [note, setNote] = useState('')
  const submit = (event: FormEvent) => {
    event.preventDefault()
    review.mutate(
      {
        kind: hiding.kind,
        id: hiding.id,
        action: 'hide',
        note: note.trim() || undefined,
      },
      {
        onSuccess: () => {
          toast.success('Hidden')
          onClose()
        },
        onError: (error) => toast.error(errorText(error)),
      },
    )
  }
  return (
    <Modal
      title={`Hide “${hiding.title}”`}
      closeLabel="Close"
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          It comes down from the public page straight away. The student sees
          your note and can change it; changes come back here to check.
        </p>
        <Field label="Note for the student" hint="Kind and specific helps.">
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={500}
            placeholder="E.g. please take your school's name out of the description."
            className={inputClass}
          />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={review.isPending}
            className={primaryButton}
          >
            Hide
          </button>
        </div>
      </form>
    </Modal>
  )
}

function ConsentDialog({
  profile,
  onClose,
}: {
  profile: StudentProfile
  onClose: () => void
}) {
  const { recordConsent } = useShowcaseAdmin()
  const [agree, setAgree] = useState(!profile.consent_at)
  const [name, setName] = useState(profile.consent_name ?? '')
  const [relationship, setRelationship] = useState(
    profile.consent_relationship ?? 'Parent',
  )
  const [note, setNote] = useState('')
  const submit = (event: FormEvent) => {
    event.preventDefault()
    recordConsent.mutate(
      {
        studentId: profile.student_id,
        agree,
        name: name.trim() || undefined,
        relationship,
        note: note.trim() || undefined,
      },
      {
        onSuccess: () => {
          toast.success(agree ? 'Consent recorded' : 'Consent withdrawn')
          onClose()
        },
        onError: (error) => toast.error(errorText(error)),
      },
    )
  }
  return (
    <Modal
      title={`Parent consent for ${profile.display_name}`}
      closeLabel="Close"
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          For when a parent agreed on a call, in person or in a message. The
          consent link is better: they see exactly what will be shared.
        </p>
        <Field label="The parent or guardian">
          <select
            value={agree ? 'yes' : 'no'}
            onChange={(event) => setAgree(event.target.value === 'yes')}
            className={`${selectClass} w-full`}
          >
            <option value="yes">Agreed to sharing</option>
            <option value="no">Doesn’t agree / withdrew</option>
          </select>
        </Field>
        {agree && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Their name">
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                minLength={2}
                maxLength={80}
                className={inputClass}
              />
            </Field>
            <Field label="Relationship">
              <select
                value={relationship}
                onChange={(event) => setRelationship(event.target.value)}
                className={`${selectClass} w-full`}
              >
                <option>Parent</option>
                <option>Guardian</option>
                <option>Other carer</option>
              </select>
            </Field>
          </div>
        )}
        <Field label="How they told you" hint="E.g. phone call on 9 Dec.">
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={300}
            className={inputClass}
          />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={recordConsent.isPending}
            className={primaryButton}
          >
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}
