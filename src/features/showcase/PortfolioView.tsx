import { useState } from 'react'
import { toast } from 'react-hot-toast'
import {
  ExternalLink,
  FolderPlus,
  Globe,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { Modal } from '../../components/ui/Modal'
import { errorText } from '../followUps/format'
import { primaryButton, secondaryButton, smallButton } from '../followUps/ui'
import {
  isLive,
  pictureUrl,
  ShowcaseNotSetUpError,
  useMyClassProjects,
  useMyProfile,
  useMyProjects,
  useProjectActions,
  type PortfolioProject,
  type ProjectDraft,
} from './api'
import { ProjectDialog } from './ProjectDialog'
import { projectState, shortDate } from './status'
import { CopyButton, StatePill } from './ui'

type Editing = {
  project: PortfolioProject | null
  prefill?: Partial<ProjectDraft>
} | null

/** The student's "My Portfolio": the things they've built. */
export default function PortfolioView({
  userId,
  onOpenProfile,
}: {
  userId: string
  onOpenProfile: () => void
}) {
  const projects = useMyProjects(userId)
  const profile = useMyProfile(userId)
  const classProjects = useMyClassProjects(userId)
  const [editing, setEditing] = useState<Editing>(null)
  const [picking, setPicking] = useState(false)

  if (projects.isPending)
    return (
      <div className="flex justify-center p-16 text-slate-400">
        <Loader2 className="animate-spin" aria-label="Loading" />
      </div>
    )
  if (projects.isError)
    return (
      <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
        {projects.error instanceof ShowcaseNotSetUpError
          ? 'Portfolios are almost ready. Check back soon.'
          : errorText(projects.error)}
      </div>
    )

  const added = new Set(projects.data.map((row) => row.submission_id))
  const fromClass = (classProjects.data ?? []).filter(
    (row) => !added.has(row.id),
  )
  const live = isLive(profile.data)
  const link = profile.data
    ? `${window.location.origin}/u/${profile.data.handle}/portfolio`
    : ''

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">
            My Portfolio
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Games, apps and websites you’ve made. Keep them private or share the
            ones you’re proud of.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {fromClass.length > 0 && (
            <button
              type="button"
              onClick={() => setPicking(true)}
              className={secondaryButton}
            >
              <FolderPlus size={16} aria-hidden /> From my class projects (
              {fromClass.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditing({ project: null })}
            className={primaryButton}
          >
            <Plus size={16} aria-hidden /> Add a project
          </button>
        </div>
      </header>

      {live ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-emerald-50 p-4 text-sm dark:bg-emerald-500/10">
          <Globe
            size={18}
            className="text-emerald-600 dark:text-emerald-300"
            aria-hidden
          />
          <span className="min-w-0 flex-1 break-all text-emerald-900 dark:text-emerald-100">
            Your public portfolio: <span className="font-bold">{link}</span>
          </span>
          <CopyButton text={link} />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-slate-100 p-4 text-sm text-slate-600 dark:bg-white/5 dark:text-slate-300">
          <Lock size={16} aria-hidden />
          <span className="min-w-0 flex-1">
            Your portfolio is private. Projects you share show publicly once
            your profile is public.
          </span>
          <button type="button" onClick={onOpenProfile} className={smallButton}>
            Set up My Profile
          </button>
        </div>
      )}

      {projects.data.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 p-10 text-center dark:border-white/10">
          <p className="font-bold text-slate-900 dark:text-white">
            Nothing here yet
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Add a game, app or website you’ve built, with a screenshot and a
            link.
          </p>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {projects.data.map((project) => (
            <ProjectCard
              key={project.id}
              userId={userId}
              project={project}
              onEdit={() => setEditing({ project })}
            />
          ))}
        </ul>
      )}

      {editing && (
        <ProjectDialog
          userId={userId}
          project={editing.project}
          prefill={editing.prefill}
          onClose={() => setEditing(null)}
        />
      )}
      {picking && (
        <Modal
          title="Add a class project"
          closeLabel="Close"
          onClose={() => setPicking(false)}
        >
          <ul className="divide-y divide-slate-100 dark:divide-white/5">
            {fromClass.map((row) => (
              <li
                key={row.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 text-sm">
                  <p className="truncate font-bold text-slate-900 dark:text-white">
                    {row.activity_title}
                  </p>
                  <p className="text-xs text-slate-500">
                    Handed in {shortDate(row.created_at)}
                  </p>
                </div>
                <button
                  type="button"
                  className={smallButton}
                  onClick={() => {
                    setPicking(false)
                    setEditing({
                      project: null,
                      prefill: {
                        title: row.activity_title.slice(0, 80),
                        description: (row.note ?? '').slice(0, 1000),
                        link: /^https?:\/\//i.test(row.project_url)
                          ? row.project_url
                          : '',
                        completedOn: row.created_at.slice(0, 10),
                        submissionId: row.id,
                      },
                    })
                  }}
                >
                  <Plus size={13} aria-hidden /> Add
                </button>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </div>
  )
}

function ProjectCard({
  userId,
  project,
  onEdit,
}: {
  userId: string
  project: PortfolioProject
  onEdit: () => void
}) {
  const { setPublic, remove } = useProjectActions(userId)
  const state = projectState(project)
  const picture = pictureUrl(project.image_path)
  const link =
    project.link && /^https?:\/\//i.test(project.link) ? project.link : null

  const toggle = () =>
    setPublic.mutate(
      { id: project.id, isPublic: !project.is_public },
      {
        onSuccess: () =>
          toast.success(
            project.is_public
              ? 'Made private'
              : 'Shared. We’ll check it before it shows publicly.',
          ),
        onError: (error) => toast.error(errorText(error)),
      },
    )
  const del = () => {
    if (!window.confirm(`Delete “${project.title}” from your portfolio?`))
      return
    remove.mutate(project, {
      onSuccess: () => toast.success('Project deleted'),
      onError: (error) => toast.error(errorText(error)),
    })
  }

  return (
    <li className="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white dark:border-white/10 dark:bg-slate-900">
      {picture ? (
        <img
          src={picture}
          alt=""
          loading="lazy"
          className="aspect-video w-full object-cover"
        />
      ) : (
        <div className="flex aspect-video w-full items-center justify-center bg-linear-to-br from-indigo-500 to-pink-500 text-4xl font-black text-white/90">
          {project.title.slice(0, 1).toUpperCase()}
        </div>
      )}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 font-black break-words text-slate-900 dark:text-white">
            {project.title}
          </h2>
          <StatePill state={state} />
        </div>
        {project.description && (
          <p className="line-clamp-3 text-sm text-slate-600 dark:text-slate-300">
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
        {state === 'pending' && project.published && (
          <p className="text-xs text-slate-500">
            The last approved version shows until your changes are checked.
          </p>
        )}
        {project.review_note && state === 'hidden' && (
          <p className="rounded-xl bg-rose-50 p-2 text-xs text-rose-800 dark:bg-rose-500/10 dark:text-rose-200">
            {project.review_note}
          </p>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2 text-xs text-slate-500">
          {project.completed_on && (
            <span>{shortDate(project.completed_on)}</span>
          )}
          {link && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-bold text-indigo-600 hover:underline dark:text-indigo-300"
            >
              Open <ExternalLink size={12} aria-hidden />
            </a>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3 dark:border-white/5">
          <button
            type="button"
            onClick={toggle}
            disabled={setPublic.isPending}
            className={smallButton}
          >
            {project.is_public ? (
              <>
                <Lock size={13} aria-hidden /> Make private
              </>
            ) : (
              <>
                <Globe size={13} aria-hidden /> Share
              </>
            )}
          </button>
          <button type="button" onClick={onEdit} className={smallButton}>
            <Pencil size={13} aria-hidden /> Edit
          </button>
          <button
            type="button"
            onClick={del}
            disabled={remove.isPending}
            className={`${smallButton} text-rose-600 dark:text-rose-300`}
          >
            <Trash2 size={13} aria-hidden /> Delete
          </button>
        </div>
      </div>
    </li>
  )
}
