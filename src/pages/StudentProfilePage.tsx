import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ExternalLink, FolderOpen, Loader2 } from 'lucide-react'
import {
  pictureUrl,
  usePublicPortfolio,
  usePublicProfile,
} from '../features/showcase/api'
import { usePrivatePageMeta } from '../features/showcase/pageMeta'
import { ProfileCard } from '../features/showcase/ProfileCard'
import { shortDate } from '../features/showcase/status'
import { Avatar } from '../components/ui/Avatar'

/** Shell for a student's public pages: the brand, then the content. */
function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-900 sm:py-10 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-4xl space-y-5">
        <Link
          to="/"
          className="inline-block bg-linear-to-r from-pink-500 to-purple-500 bg-clip-text text-lg font-black tracking-tight text-transparent"
        >
          Tech Talk Hub
        </Link>
        {children}
        <p className="pt-4 text-center text-xs text-slate-500">
          Shared by a Tech Talk Hub student with their parent’s permission.{' '}
          <Link to="/" className="font-bold hover:underline">
            Coding classes for kids
          </Link>
        </p>
      </div>
    </main>
  )
}

function Waiting() {
  return (
    <div className="flex justify-center p-16 text-slate-400">
      <Loader2 className="animate-spin" aria-label="Loading" />
    </div>
  )
}

function Unavailable({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-8 text-center dark:border-white/10 dark:bg-slate-900">
      <p className="text-lg font-black">This page isn’t available</p>
      <p className="text-sm text-slate-500">
        The link may be wrong, or the profile is private.
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold dark:border-white/10"
        >
          Try again
        </button>
      )}
    </div>
  )
}

/** `/u/:handle`: a student's shared profile. */
export function StudentProfilePage() {
  const handle = (useParams().handle ?? '').toLowerCase()
  const profile = usePublicProfile(handle)
  usePrivatePageMeta(profile.data?.display_name ?? '')
  return (
    <Shell>
      {profile.isPending ? (
        <Waiting />
      ) : profile.isError ? (
        <Unavailable onRetry={() => void profile.refetch()} />
      ) : !profile.data ? (
        <Unavailable />
      ) : (
        <ProfileCard
          profile={profile.data}
          footer={
            profile.data.projects > 0 ? (
              <Link
                to={`/u/${profile.data.handle}/portfolio`}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-extrabold text-white hover:bg-indigo-700"
              >
                <FolderOpen size={16} aria-hidden /> View portfolio (
                {profile.data.projects} project
                {profile.data.projects === 1 ? '' : 's'})
              </Link>
            ) : null
          }
        />
      )}
    </Shell>
  )
}

/** `/u/:handle/portfolio`: the projects a student shared. */
export function StudentPortfolioPage() {
  const handle = (useParams().handle ?? '').toLowerCase()
  const portfolio = usePublicPortfolio(handle)
  usePrivatePageMeta(
    portfolio.data ? `${portfolio.data.display_name}’s portfolio` : '',
  )
  if (portfolio.isPending)
    return (
      <Shell>
        <Waiting />
      </Shell>
    )
  if (portfolio.isError || !portfolio.data)
    return (
      <Shell>
        <Unavailable
          onRetry={
            portfolio.isError ? () => void portfolio.refetch() : undefined
          }
        />
      </Shell>
    )
  const data = portfolio.data
  return (
    <Shell>
      <header className="flex flex-wrap items-center gap-4">
        <Avatar
          name={data.display_name}
          src={data.avatar_url}
          userRole="student"
          size={56}
        />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-black break-words">
            {data.display_name}’s portfolio
          </h1>
          <Link
            to={`/u/${data.handle}`}
            className="inline-flex items-center gap-1 text-sm font-bold text-indigo-600 hover:underline dark:text-indigo-300"
          >
            <ArrowLeft size={14} aria-hidden /> Profile
          </Link>
        </div>
      </header>
      {data.projects.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-white/10">
          No projects shared yet.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {data.projects.map((project) => {
            const picture = pictureUrl(project.image_path)
            const link =
              project.link && /^https?:\/\//i.test(project.link)
                ? project.link
                : null
            return (
              <li
                key={project.id}
                className="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900"
              >
                {picture ? (
                  <img
                    src={picture}
                    alt={`Screenshot of ${project.title}`}
                    loading="lazy"
                    className="aspect-video w-full object-cover"
                  />
                ) : (
                  <div className="flex aspect-video w-full items-center justify-center bg-linear-to-br from-indigo-500 to-pink-500 text-5xl font-black text-white/90">
                    {project.title.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="flex flex-1 flex-col gap-2 p-5">
                  <h2 className="text-lg font-black break-words">
                    {project.title}
                  </h2>
                  {project.description && (
                    <p className="text-sm whitespace-pre-line text-slate-600 dark:text-slate-300">
                      {project.description}
                    </p>
                  )}
                  {project.skills.length > 0 && (
                    <ul className="flex flex-wrap gap-1">
                      {project.skills.map((skill) => (
                        <li
                          key={skill}
                          className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300"
                        >
                          {skill}
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-slate-500">
                    <span>{shortDate(project.completed_on)}</span>
                    {link && (
                      <a
                        href={link}
                        target="_blank"
                        rel="noopener noreferrer nofollow ugc"
                        className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-indigo-700"
                      >
                        Open project <ExternalLink size={12} aria-hidden />
                      </a>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Shell>
  )
}
