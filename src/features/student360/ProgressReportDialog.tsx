import { useState, type FormEvent } from 'react'
import { toast } from 'react-hot-toast'
import { Modal } from '../../components/ui/Modal'
import { errorText } from '../followUps/format'
import {
  Field,
  inputClass,
  primaryButton,
  secondaryButton,
} from '../followUps/ui'
import { useReportActions } from './api'
import { LEVELS, type ReportDraft } from './model'
import type { ProgressReport } from './types'

const lines = (value: string) =>
  value
    .split('\n')
    .map((line) => line.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean)

const list = (value: string) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

/**
 * Write or edit a progress report: what the student can do now, in the
 * tutor's words. This is what Student 360's "Current capabilities" is built
 * from, so nobody is assumed to have learned something just by attending.
 */
export function ProgressReportDialog({
  studentId,
  studentName,
  report,
  firstReport,
  onClose,
}: {
  studentId: string
  studentName: string
  /** Editing this report; null writes a new one. */
  report: ProgressReport | null
  /** No reports yet: suggest recording the starting point. */
  firstReport: boolean
  onClose: () => void
}) {
  const { save } = useReportActions(studentId)
  const [level, setLevel] = useState<ReportDraft['level']>(
    report?.level ?? null,
  )
  const [summary, setSummary] = useState(report?.summary ?? '')
  const [canDo, setCanDo] = useState(report?.can_do.join('\n') ?? '')
  const [skills, setSkills] = useState(report?.skills.join(', ') ?? '')
  const [strengths, setStrengths] = useState(report?.strengths ?? '')
  const [improvements, setImprovements] = useState(report?.improvements ?? '')
  const [isBaseline, setIsBaseline] = useState(
    report?.is_baseline ?? firstReport,
  )
  const [shared, setShared] = useState(report?.shared_with_family ?? true)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!summary.trim()) {
      toast.error('Write a short summary first.')
      return
    }
    save.mutate(
      {
        id: report?.id ?? null,
        draft: {
          level,
          summary,
          canDo: lines(canDo),
          skills: list(skills),
          strengths,
          improvements,
          isBaseline,
          sharedWithFamily: shared,
        },
      },
      {
        onSuccess: () => {
          toast.success(report ? 'Report updated' : 'Report saved')
          onClose()
        },
        onError: (error) => toast.error(errorText(error)),
      },
    )
  }

  return (
    <Modal
      title={
        report ? 'Edit progress report' : `Progress report: ${studentName}`
      }
      closeLabel="Close the report"
      onClose={onClose}
      size="wide"
    >
      <form onSubmit={submit} className="space-y-4">
        <fieldset>
          <legend className="text-sm font-bold text-slate-700 dark:text-slate-200">
            Level now
          </legend>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
            {LEVELS.map((option) => (
              <Option
                key={option.value}
                id={`report-level-${option.value}`}
                type="radio"
                name="level"
                checked={level === option.value}
                onChange={() => setLevel(option.value)}
                label={option.label}
                hint={option.hint}
                boxed
              />
            ))}
          </div>
        </fieldset>
        <Field label="Summary">
          <textarea
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            maxLength={2000}
            rows={3}
            required
            placeholder="How the student is getting on, in a few sentences."
            className={inputClass}
          />
        </Field>
        <Field
          label="What they can do now"
          hint="One per line, things you've seen them do, e.g. “Makes a game with a score and a timer”."
        >
          <textarea
            value={canDo}
            onChange={(event) => setCanDo(event.target.value)}
            rows={4}
            className={inputClass}
          />
        </Field>
        <Field
          label="Skills and technologies"
          hint="Separated by commas, e.g. Scratch, loops, variables."
        >
          <input
            value={skills}
            onChange={(event) => setSkills(event.target.value)}
            className={inputClass}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Strengths">
            <textarea
              value={strengths}
              onChange={(event) => setStrengths(event.target.value)}
              maxLength={1000}
              rows={3}
              className={inputClass}
            />
          </Field>
          <Field label="To work on">
            <textarea
              value={improvements}
              onChange={(event) => setImprovements(event.target.value)}
              maxLength={1000}
              rows={3}
              className={inputClass}
            />
          </Field>
        </div>
        <Option
          id="report-baseline"
          type="checkbox"
          checked={isBaseline}
          onChange={setIsBaseline}
          label="This is where they started"
          hint="Used as “When they joined” in Current capabilities."
        />
        <Option
          id="report-shared"
          type="checkbox"
          checked={shared}
          onChange={setShared}
          label="Share with the student and family"
          hint="Untick for notes only staff should read."
        />
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryButton}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={save.isPending}
            className={primaryButton}
          >
            {save.isPending ? 'Saving…' : 'Save report'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function Option({
  id,
  type,
  name,
  checked,
  onChange,
  label,
  hint,
  boxed = false,
}: {
  id: string
  type: 'radio' | 'checkbox'
  name?: string
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  hint: string
  boxed?: boolean
}) {
  return (
    <div
      className={`flex items-start gap-2 text-sm ${
        boxed
          ? `rounded-xl border p-2.5 ${checked ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10' : 'border-slate-200 dark:border-white/10'}`
          : ''
      }`}
    >
      <input
        id={id}
        type={type}
        name={name}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        aria-describedby={`${id}-hint`}
        className="mt-1"
      />
      <div className="min-w-0">
        <label htmlFor={id} className="block cursor-pointer font-bold">
          {label}
        </label>
        <p id={`${id}-hint`} className="text-xs text-slate-500">
          {hint}
        </p>
      </div>
    </div>
  )
}
