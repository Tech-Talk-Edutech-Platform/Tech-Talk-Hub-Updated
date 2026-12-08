import { useState } from 'react'
import type { FormEvent } from 'react'
import { Loader2, Plus, Save, X } from 'lucide-react'

import {
  isQuestionType,
  letteredOptions,
  OPTION_LETTERS,
  parseRubric,
  QUESTION_TYPE_LABEL,
  RUBRIC_TEMPLATES,
  QUESTION_TYPES,
  type ExamQuestion,
  type QuestionDraft,
  type QuestionType,
  type RubricCriterion,
} from '../../../../features/exams/examsApi'
import { examInputClass, examLabelClass } from './examStyles'

type QuestionFormProps = {
  examId: string
  /** The question being edited; omit to add one. */
  question?: ExamQuestion
  position: number
  pending: boolean
  onSave: (draft: QuestionDraft) => void
  onCancel: () => void
}

/** Add or edit one question: its type, wording, choices, answer and marks. */
export function QuestionForm({
  examId,
  question,
  position,
  pending,
  onSave,
  onCancel,
}: QuestionFormProps) {
  const formId = question?.id ?? 'new'
  const [type, setType] = useState<QuestionType>(
    isQuestionType(question?.type) ? question.type : 'mcq',
  )
  const [text, setText] = useState(question?.question_text ?? '')
  const [options, setOptions] = useState<Record<string, string>>(() =>
    letteredOptions(question?.options ?? null),
  )
  const [correctLetter, setCorrectLetter] = useState(() => {
    const saved = letteredOptions(question?.options ?? null)
    return (
      Object.entries(saved).find(
        ([, value]) => value === question?.correct_answer,
      )?.[0] ?? ''
    )
  })
  const [marks, setMarks] = useState(String(question?.marks ?? 1))
  const savedRubric = parseRubric(question?.rubric)
  // Points as typed, so a half-typed number doesn't jump.
  const [rubric, setRubric] = useState<{ criterion: string; points: string }[]>(
    () =>
      savedRubric.map((row) => ({
        criterion: row.criterion,
        points: String(row.points),
      })),
  )

  const filled = OPTION_LETTERS.filter(
    (letter) => (options[letter] ?? '').trim() !== '',
  )
  // Multiple choice marks itself; the others can have a rubric.
  const usesRubric = type !== 'mcq' && rubric.length > 0
  const rubricRows: RubricCriterion[] = rubric.map((row) => ({
    criterion: row.criterion.trim(),
    points: Number(row.points),
  }))
  const rubricOk = rubricRows.every(
    (row) =>
      row.criterion !== '' &&
      Number.isInteger(row.points) &&
      row.points >= 1 &&
      row.points <= 100,
  )
  const rubricTotal = rubricRows.reduce(
    (sum, row) => sum + (Number.isFinite(row.points) ? row.points : 0),
    0,
  )
  const marksNumber = usesRubric ? rubricTotal : Number(marks)
  const marksOk =
    Number.isInteger(marksNumber) &&
    marksNumber >= 0 &&
    marksNumber <= 100 &&
    (!usesRubric || rubricOk)
  const editRubric = (
    index: number,
    change: Partial<{ criterion: string; points: string }>,
  ) =>
    setRubric((current) =>
      current.map((row, i) => (i === index ? { ...row, ...change } : row)),
    )
  const mcqOk =
    type !== 'mcq' ||
    (filled.length >= 2 && filled.some((letter) => letter === correctLetter))
  const ready = text.trim() !== '' && marksOk && mcqOk

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!ready || pending) return
    const trimmed: Record<string, string> = {}
    for (const letter of OPTION_LETTERS) {
      trimmed[letter] = (options[letter] ?? '').trim()
    }
    onSave({
      id: question?.id,
      examId,
      text: text.trim(),
      type,
      options: trimmed,
      correctAnswer: type === 'mcq' ? (trimmed[correctLetter] ?? null) : null,
      marks: marksNumber,
      position,
      // Send the rubric only when there is one, or one is being removed.
      rubric: usesRubric ? rubricRows : savedRubric.length ? [] : undefined,
    })
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 dark:border-indigo-500/30 dark:bg-indigo-500/5"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_8rem]">
        <div>
          <label htmlFor={`q-type-${formId}`} className={examLabelClass}>
            Question type
          </label>
          <select
            id={`q-type-${formId}`}
            value={type}
            onChange={(event) => {
              if (isQuestionType(event.target.value))
                setType(event.target.value)
            }}
            className={examInputClass}
          >
            {QUESTION_TYPES.map((option) => (
              <option key={option} value={option}>
                {QUESTION_TYPE_LABEL[option]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`q-marks-${formId}`} className={examLabelClass}>
            Marks
          </label>
          <input
            id={`q-marks-${formId}`}
            type="number"
            min={0}
            max={100}
            value={usesRubric ? String(rubricTotal) : marks}
            onChange={(event) => setMarks(event.target.value)}
            readOnly={usesRubric}
            aria-describedby={usesRubric ? `q-rubric-${formId}` : undefined}
            aria-invalid={!marksOk}
            className={`${examInputClass} ${usesRubric ? 'bg-slate-50 dark:bg-white/5' : ''}`}
          />
        </div>
      </div>

      <div>
        <label htmlFor={`q-text-${formId}`} className={examLabelClass}>
          Question
        </label>
        <textarea
          id={`q-text-${formId}`}
          rows={type === 'debug' ? 6 : 3}
          required
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={
            type === 'debug'
              ? 'Describe the task, and paste the code to fix or finish…'
              : 'Type the question…'
          }
          className={`${examInputClass} ${type === 'debug' ? 'font-mono' : ''}`}
        />
      </div>

      {type === 'mcq' && (
        <fieldset className="space-y-2">
          <legend className={examLabelClass}>
            Choices (tick the right one)
          </legend>
          {OPTION_LETTERS.map((letter) => (
            <div key={letter} className="flex items-center gap-3">
              <input
                type="radio"
                name={`q-correct-${formId}`}
                aria-label={`Choice ${letter} is correct`}
                checked={correctLetter === letter}
                onChange={() => setCorrectLetter(letter)}
                disabled={(options[letter] ?? '').trim() === ''}
                className="h-4 w-4 accent-emerald-600"
              />
              <span className="w-5 text-sm font-black text-slate-500">
                {letter}
              </span>
              <label
                htmlFor={`q-option-${formId}-${letter}`}
                className="sr-only"
              >
                Choice {letter}
              </label>
              <input
                id={`q-option-${formId}-${letter}`}
                value={options[letter] ?? ''}
                onChange={(event) =>
                  setOptions((current) => ({
                    ...current,
                    [letter]: event.target.value,
                  }))
                }
                placeholder={letter < 'C' ? 'Required' : 'Optional'}
                className={`${examInputClass} mt-0`}
              />
            </div>
          ))}
          {!mcqOk && (
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
              Fill in at least two choices and tick the right one.
            </p>
          )}
        </fieldset>
      )}

      {type !== 'mcq' && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {type === 'file'
            ? 'Students upload a file (PDF, image, Word, text or ZIP). You mark it under Submissions.'
            : 'You mark this one by hand under Submissions.'}
        </p>
      )}

      {type !== 'mcq' && (
        <fieldset className="space-y-2">
          <legend className={examLabelClass}>
            Marking rubric{' '}
            <span className="font-normal text-slate-400">(optional)</span>
          </legend>
          <p
            id={`q-rubric-${formId}`}
            className="text-xs text-slate-500 dark:text-slate-400"
          >
            {usesRubric
              ? `The question is worth the rubric’s total: ${rubricTotal} marks. Markers give points for each line.`
              : 'List what earns marks, so every marker scores the same way.'}
          </p>
          {rubric.map((row, index) => (
            // oxlint-disable-next-line react/no-array-index-key -- rows have no id; they're edited in place and removed by position
            <div key={index} className="flex items-center gap-2">
              <label
                htmlFor={`q-rubric-${formId}-${index}`}
                className="sr-only"
              >
                Criterion {index + 1}
              </label>
              <input
                id={`q-rubric-${formId}-${index}`}
                value={row.criterion}
                onChange={(event) =>
                  editRubric(index, { criterion: event.target.value })
                }
                placeholder="e.g. Code runs without errors"
                className={`${examInputClass} mt-0 flex-1`}
              />
              <label
                htmlFor={`q-rubric-points-${formId}-${index}`}
                className="sr-only"
              >
                Points for criterion {index + 1}
              </label>
              <input
                id={`q-rubric-points-${formId}-${index}`}
                type="number"
                min={1}
                max={100}
                value={row.points}
                onChange={(event) =>
                  editRubric(index, { points: event.target.value })
                }
                className={`${examInputClass} mt-0 w-20`}
              />
              <span className="text-xs text-slate-500">pts</span>
              <button
                type="button"
                onClick={() =>
                  setRubric((current) => current.filter((_, i) => i !== index))
                }
                aria-label={`Remove criterion ${index + 1}`}
                className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-white hover:text-red-600 dark:hover:bg-white/10"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          ))}
          {usesRubric && !rubricOk && (
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
              Each line needs a description and 1–100 points.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                setRubric((current) => [
                  ...current,
                  { criterion: '', points: '1' },
                ])
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-indigo-300 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
            >
              <Plus size={13} aria-hidden="true" />
              Add criterion
            </button>
            {rubric.length === 0 && (
              <button
                type="button"
                onClick={() =>
                  setRubric(
                    RUBRIC_TEMPLATES[type].map((row) => ({
                      criterion: row.criterion,
                      points: String(row.points),
                    })),
                  )
                }
                className="rounded-xl px-3 py-1.5 text-xs font-bold text-indigo-600 hover:bg-white dark:text-indigo-400 dark:hover:bg-white/10"
              >
                Start from the {QUESTION_TYPE_LABEL[type].toLowerCase()}{' '}
                template
              </button>
            )}
          </div>
        </fieldset>
      )}

      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-white/10"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!ready || pending}
          className="flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : (
            <Save size={14} aria-hidden="true" />
          )}
          {question ? 'Save question' : 'Add question'}
        </button>
      </div>
    </form>
  )
}
