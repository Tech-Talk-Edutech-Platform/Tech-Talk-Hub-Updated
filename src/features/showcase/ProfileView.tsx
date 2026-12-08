import { useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'react-hot-toast'
import { CheckCircle2, Circle, ExternalLink, Loader2 } from 'lucide-react'
import { errorText } from '../followUps/format'
import { Field, inputClass, primaryButton } from '../followUps/ui'
import {
  isLive,
  ShowcaseNotSetUpError,
  useMyAccount,
  useMyProfile,
  useSaveProfile,
  useShowcaseExtras,
  type StudentProfile,
} from './api'
import { ProfileCard } from './ProfileCard'
import {
  defaultDisplayName,
  handleProblem,
  shortDate,
  splitList,
  suggestHandle,
} from './status'
import type { PublicProfile, ShowcaseExtras } from './types'
import { CheckRow, CopyButton } from './ui'

const NO_EXTRAS: ShowcaseExtras = {
  level: null,
  programme: null,
  member_since: null,
  xp: 0,
  badges: [],
  certificates: [],
}

/** The student's "My Profile": who they are, and sharing it by link. */
export default function ProfileView({
  userId,
  onOpenPortfolio,
}: {
  userId: string
  onOpenPortfolio: () => void
}) {
  const profile = useMyProfile(userId)
  const account = useMyAccount(userId)
  const extras = useShowcaseExtras(userId)

  if (profile.isPending || account.isPending)
    return (
      <div className="flex justify-center p-16 text-slate-400">
        <Loader2 className="animate-spin" aria-label="Loading" />
      </div>
    )
  if (profile.isError)
    return (
      <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
        {profile.error instanceof ShowcaseNotSetUpError
          ? 'Profiles are almost ready. Check back soon.'
          : errorText(profile.error)}
      </div>
    )

  return (
    <ProfileEditor
      key={profile.data?.updated_at ?? 'new'}
      userId={userId}
      profile={profile.data}
      fullName={account.data?.full_name ?? ''}
      avatarUrl={account.data?.avatar_url ?? null}
      extras={extras.data ?? NO_EXTRAS}
      onOpenPortfolio={onOpenPortfolio}
    />
  )
}

function ProfileEditor({
  userId,
  profile,
  fullName,
  avatarUrl,
  extras,
  onOpenPortfolio,
}: {
  userId: string
  profile: StudentProfile | null
  fullName: string
  avatarUrl: string | null
  extras: ShowcaseExtras
  onOpenPortfolio: () => void
}) {
  const save = useSaveProfile(userId)
  const startName = profile?.display_name ?? defaultDisplayName(fullName)
  const [displayName, setDisplayName] = useState(startName)
  const [handle, setHandle] = useState(
    profile?.handle ?? suggestHandle(startName),
  )
  const [bio, setBio] = useState(profile?.bio ?? '')
  const [interests, setInterests] = useState(
    (profile?.interests ?? []).join(', '),
  )
  const [skills, setSkills] = useState((profile?.skills ?? []).join(', '))
  const [showAvatar, setShowAvatar] = useState(profile?.show_avatar ?? false)
  const [wantsPublic, setWantsPublic] = useState(profile?.wants_public ?? false)
  const problem = handleProblem(handle)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (problem) {
      toast.error(problem)
      return
    }
    save.mutate(
      {
        exists: Boolean(profile),
        draft: {
          handle,
          displayName,
          bio,
          interests: splitList(interests, 10),
          skills: splitList(skills, 16),
          showAvatar,
          wantsPublic,
        },
      },
      {
        onSuccess: () =>
          toast.success(
            wantsPublic
              ? 'Saved. We’ll check it before it goes public.'
              : 'Profile saved',
          ),
        onError: (error) => toast.error(errorText(error)),
      },
    )
  }

  const preview: PublicProfile = {
    ...extras,
    handle: handle.trim().toLowerCase(),
    display_name: displayName.trim() || 'Your name',
    bio: bio.trim(),
    interests: splitList(interests, 10),
    skills: splitList(skills, 16),
    avatar_url: showAvatar ? avatarUrl : null,
    projects: 0,
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">
          My Profile
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Tell people about yourself as a coder. It stays private unless you ask
          to share it, a parent agrees and Tech Talk Hub checks it.
        </p>
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <form
          onSubmit={submit}
          className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900"
        >
          <Field
            label="Name on your profile"
            hint="Your first name and the first letter of your last name is safest."
          >
            <input
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              maxLength={40}
              required
              className={inputClass}
            />
          </Field>
          <Field
            label="Your link"
            hint={
              problem ??
              `${window.location.origin}/u/${handle.trim().toLowerCase()}`
            }
          >
            <div className="flex items-center gap-1.5">
              <span className="shrink-0 text-sm font-normal text-slate-500">
                /u/
              </span>
              <input
                value={handle}
                onChange={(event) =>
                  setHandle(
                    event.target.value.toLowerCase().replace(/\s+/g, '-'),
                  )
                }
                maxLength={30}
                required
                aria-invalid={Boolean(problem)}
                className={inputClass}
              />
            </div>
          </Field>
          <Field label="About me" hint={`${bio.length} / 500`}>
            <textarea
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              maxLength={500}
              rows={4}
              placeholder="What you like to build, what you're learning, what you want to make next."
              className={inputClass}
            />
          </Field>
          <Field
            label="Interests"
            hint="Separated by commas, up to 10. E.g. games, robots, space."
          >
            <input
              value={interests}
              onChange={(event) => setInterests(event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field
            label="Skills"
            hint="Separated by commas, up to 16. E.g. Scratch, Python, loops."
          >
            <input
              value={skills}
              onChange={(event) => setSkills(event.target.value)}
              className={inputClass}
            />
          </Field>
          <CheckRow
            id="profile-show-avatar"
            checked={showAvatar}
            onChange={setShowAvatar}
            label="Show my profile picture"
            hint={
              avatarUrl
                ? 'Your initials show if you leave this off.'
                : 'You haven’t added a profile picture yet (Settings).'
            }
          />
          <CheckRow
            id="profile-public"
            checked={wantsPublic}
            onChange={setWantsPublic}
            label="Ask to make my profile public"
            hint="Anyone with your link can see it once a parent agrees and we approve it. Untick to take it down at any time."
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={save.isPending}
              className={primaryButton}
            >
              {save.isPending ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        </form>

        <div className="space-y-4">
          <SharingSteps profile={profile} onOpenPortfolio={onOpenPortfolio} />
          <div>
            <p className="mb-2 text-xs font-black tracking-wide text-slate-500 uppercase">
              Preview
            </p>
            <ProfileCard profile={preview} />
          </div>
        </div>
      </div>
    </div>
  )
}

function Step({
  done,
  title,
  children,
}: {
  done: boolean
  title: string
  children?: ReactNode
}) {
  return (
    <li className="flex gap-3">
      {done ? (
        <CheckCircle2
          size={20}
          className="mt-0.5 shrink-0 text-emerald-500"
          aria-label="Done"
        />
      ) : (
        <Circle
          size={20}
          className="mt-0.5 shrink-0 text-slate-300 dark:text-slate-600"
          aria-label="Not yet"
        />
      )}
      <div className="min-w-0 text-sm">
        <p className="font-bold text-slate-900 dark:text-white">{title}</p>
        {children && (
          <div className="text-slate-500 dark:text-slate-400">{children}</div>
        )}
      </div>
    </li>
  )
}

function SharingSteps({
  profile,
  onOpenPortfolio,
}: {
  profile: StudentProfile | null
  onOpenPortfolio: () => void
}) {
  const live = isLive(profile)
  const link = profile ? `${window.location.origin}/u/${profile.handle}` : ''
  const status = profile?.review_status
  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-slate-900">
      <h2 className="mb-3 font-black text-slate-900 dark:text-white">
        Sharing your profile
      </h2>
      <ol className="space-y-3">
        <Step done={Boolean(profile)} title="Save your profile" />
        <Step
          done={Boolean(profile?.wants_public)}
          title="Ask to make it public"
        >
          Tick “Ask to make my profile public” and save.
        </Step>
        <Step
          done={Boolean(profile?.consent_at)}
          title="A parent or guardian agrees"
        >
          {profile?.consent_at
            ? `${profile.consent_name ?? 'Your parent'} agreed on ${shortDate(profile.consent_at)}.`
            : 'Tech Talk Hub sends them a link to say yes.'}
        </Step>
        <Step
          done={Boolean(profile?.published) && status !== 'hidden'}
          title="Tech Talk Hub checks it"
        >
          {status === 'hidden'
            ? `Hidden by Tech Talk Hub${profile?.review_note ? `: ${profile.review_note}` : '.'}`
            : status === 'pending' && profile?.published
              ? 'Your latest changes are waiting for a check. The public page shows the last approved version until then.'
              : status === 'pending'
                ? 'Waiting for a check.'
                : status === 'approved'
                  ? `Approved${profile?.reviewed_at ? ` on ${shortDate(profile.reviewed_at)}` : ''}.`
                  : null}
        </Step>
      </ol>
      {live ? (
        <div className="mt-4 space-y-2 rounded-2xl bg-emerald-50 p-3 text-sm dark:bg-emerald-500/10">
          <p className="font-bold text-emerald-800 dark:text-emerald-200">
            Your profile is public.
          </p>
          <p className="break-all text-emerald-900 dark:text-emerald-100">
            {link}
          </p>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={link} />
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:text-emerald-200 dark:hover:bg-emerald-500/10"
            >
              Open <ExternalLink size={12} aria-hidden />
            </a>
          </div>
        </div>
      ) : null}
      <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
        Want to show what you’ve built?{' '}
        <button
          type="button"
          onClick={onOpenPortfolio}
          className="font-bold text-indigo-600 hover:underline dark:text-indigo-300"
        >
          Add projects to My Portfolio
        </button>
      </p>
    </section>
  )
}
