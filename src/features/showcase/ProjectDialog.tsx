import { useRef, useState, type FormEvent } from 'react'
import { toast } from 'react-hot-toast'
import { ImagePlus, Loader2, Trash2 } from 'lucide-react'
import { Modal } from '../../components/ui/Modal'
import { errorText } from '../followUps/format'
import {
  Field,
  inputClass,
  primaryButton,
  secondaryButton,
  smallButton,
} from '../followUps/ui'
import {
  pictureUrl,
  publishedImage,
  removePictures,
  uploadPicture,
  useProjectActions,
  type PortfolioProject,
  type ProjectDraft,
} from './api'
import { splitList } from './status'
import { CheckRow } from './ui'

/** Add or edit a portfolio project. */
export function ProjectDialog({
  userId,
  project,
  prefill,
  onClose,
}: {
  userId: string
  project: PortfolioProject | null
  /** From a class project: its title, link and note. */
  prefill?: Partial<ProjectDraft> | null
  onClose: () => void
}) {
  const { save } = useProjectActions(userId)
  const [title, setTitle] = useState(project?.title ?? prefill?.title ?? '')
  const [description, setDescription] = useState(
    project?.description ?? prefill?.description ?? '',
  )
  const [imagePath, setImagePath] = useState<string | null>(
    project?.image_path ?? null,
  )
  const [link, setLink] = useState(project?.link ?? prefill?.link ?? '')
  const [skills, setSkills] = useState((project?.skills ?? []).join(', '))
  const [completedOn, setCompletedOn] = useState(
    project?.completed_on ?? prefill?.completedOn ?? '',
  )
  const [isPublic, setIsPublic] = useState(project?.is_public ?? false)
  const [uploading, setUploading] = useState(false)
  // Pictures uploaded while the dialog was open; unused ones are deleted.
  const uploaded = useRef<string[]>([])
  const fileInput = useRef<HTMLInputElement>(null)

  const close = () => {
    void removePictures(uploaded.current)
    onClose()
  }

  const pick = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    try {
      const path = await uploadPicture(userId, file)
      uploaded.current.push(path)
      setImagePath(path)
    } catch (error) {
      toast.error(errorText(error))
    } finally {
      setUploading(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate(
      {
        id: project?.id ?? null,
        draft: {
          title,
          description,
          imagePath,
          link,
          skills: splitList(skills, 12),
          completedOn,
          isPublic,
          submissionId: prefill?.submissionId ?? null,
        },
      },
      {
        onSuccess: () => {
          // Keep the chosen picture and the one an approved copy still shows.
          const keep = new Set([imagePath, publishedImage(project?.published)])
          void removePictures(
            [...uploaded.current, project?.image_path].filter(
              (path) => path && !keep.has(path),
            ),
          )
          uploaded.current = []
          toast.success(
            isPublic && !(project?.is_public ?? false)
              ? 'Saved. We’ll check it before it shows publicly.'
              : 'Project saved',
          )
          onClose()
        },
        onError: (error) => toast.error(errorText(error)),
      },
    )
  }

  const picture = pictureUrl(imagePath)
  return (
    <Modal
      title={project ? 'Edit project' : 'Add a project'}
      closeLabel="Close"
      onClose={close}
      size="wide"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Project name">
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            required
            className={inputClass}
          />
        </Field>
        <Field
          label="What it is and how you made it"
          hint={`${description.length} / 1000`}
        >
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={1000}
            rows={4}
            className={inputClass}
          />
        </Field>

        <div>
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            Picture
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            {picture ? (
              <img
                src={picture}
                alt=""
                className="h-24 w-40 rounded-xl border border-slate-200 object-cover dark:border-white/10"
              />
            ) : (
              <div className="flex h-24 w-40 items-center justify-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400 dark:border-white/10">
                No picture
              </div>
            )}
            <div className="flex flex-col gap-2">
              <input
                ref={fileInput}
                id="project-picture"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="sr-only"
                onChange={(event) => void pick(event.target.files?.[0])}
              />
              <label
                htmlFor="project-picture"
                className={`${smallButton} cursor-pointer`}
              >
                {uploading ? (
                  <Loader2 size={13} className="animate-spin" aria-hidden />
                ) : (
                  <ImagePlus size={13} aria-hidden />
                )}
                {picture ? 'Change picture' : 'Add a screenshot'}
              </label>
              {picture && (
                <button
                  type="button"
                  onClick={() => setImagePath(null)}
                  className={smallButton}
                >
                  <Trash2 size={13} aria-hidden /> Remove
                </button>
              )}
              <p className="text-xs text-slate-500">
                PNG, JPG, WebP or GIF, up to 5 MB. No faces or names, please.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Link to the project"
            hint="Scratch, Replit, Code.org, GitHub… Starts with https://"
          >
            <input
              type="url"
              value={link}
              onChange={(event) => setLink(event.target.value)}
              maxLength={500}
              placeholder="https://"
              className={inputClass}
            />
          </Field>
          <Field label="Finished on">
            <input
              type="date"
              value={completedOn}
              onChange={(event) => setCompletedOn(event.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        <Field
          label="Skills used"
          hint="Separated by commas, up to 12. E.g. Scratch, loops, variables."
        >
          <input
            value={skills}
            onChange={(event) => setSkills(event.target.value)}
            className={inputClass}
          />
        </Field>
        <CheckRow
          id="project-public"
          checked={isPublic}
          onChange={setIsPublic}
          label="Show on my public portfolio"
          hint="Tech Talk Hub checks it first. It only shows once your profile is public."
        />
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={close} className={secondaryButton}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={save.isPending || uploading}
            className={primaryButton}
          >
            {save.isPending ? 'Saving…' : 'Save project'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
